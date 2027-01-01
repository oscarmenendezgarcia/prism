/**
 * Prism — artifacts: documents that live in a space, such as a design an agent published.
 *
 * An artifact never changes. Its bytes are kept in the database (services/artifactBytes.js), and
 * the same bytes uploaded again are the same artifact. An upload that says which one it replaces is
 * the next version of that document; one that only has the name of another is a new document, and
 * whoever uploads it is told. A task may come from an artifact (its source) and an artifact may
 * be what a task produced (its result). The tasks of a document are those of all its versions.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { IN_ROW_MAX_BYTES, PIECES_SQL, createArtifactBytes } = require('./artifactBytes');
const { PICTURES_SQL, createArtifactPictures, pictureColumns, pictureOf } = require('./artifactPictures');
const { WAVES_SQL, createArtifactWaves, waveColumns, waveOf } = require('./artifactWaves');
const { audioType } = require('../utils/audioType');
const { findArtifacts, wordsOf } = require('../utils/findArtifacts');
const { videoType } = require('../utils/videoType');
const { waitOf, WAIT_COLUMNS, WAIT_JOIN } = require('./waits');

const MB = 1024 * 1024;
const NAME_MAX_LEN = 200;
/** Ten videos of the largest. */
const DEFAULT_SPACE_QUOTA_MB = 2000;
const DEFAULT_SPACE_COUNT = 2000;
/** What uploads leave free on the disk: on a full one, nobody could even move a card. */
const DISK_RESERVE_BYTES = 64 * MB;
/** How many a list returns at most: the newest, which is what anyone is looking for. */
const LIST_LIMIT = 1000;
/** How many issues a refusal names: enough to know which they are, and short enough to read. */
const KEYS_SAID = 10;

/**
 * A video is a screen recording or a short clip: 200 MB are 90 seconds of 1080p as an iPhone
 * records it, or two minutes at the 12 Mb/s of one made to be published.
 * Of sound, they are three hours and a half of MP3 at 128 kb/s, or 18 minutes of WAV.
 */
const MEDIA_MAX_BYTES = 200 * MB;
/** The same file with another label, and phones mix up their names: it is served as what it is. */
const MP4_OR_MOV = ['video/mp4', 'video/quicktime'];

/**
 * What may be uploaded, by the end of its name: the type it is served as, and how the viewer
 * shows it. The name decides, never what the client says the type is. `maxBytes`, when it is not
 * what fits in a row; `holds`, for what is looked into, by its view: the types its bytes may turn
 * out to be.
 */
const TYPES = {
  html:     { mime: 'text/html',        view: 'html' },
  htm:      { mime: 'text/html',        view: 'html' },
  md:       { mime: 'text/markdown',    view: 'markdown' },
  markdown: { mime: 'text/markdown',    view: 'markdown' },
  txt:      { mime: 'text/plain',       view: 'text' },
  json:     { mime: 'application/json', view: 'text' },
  csv:      { mime: 'text/csv',         view: 'text' },
  svg:      { mime: 'image/svg+xml',    view: 'image' },
  png:      { mime: 'image/png',        view: 'image' },
  jpg:      { mime: 'image/jpeg',       view: 'image' },
  jpeg:     { mime: 'image/jpeg',       view: 'image' },
  gif:      { mime: 'image/gif',        view: 'image' },
  webp:     { mime: 'image/webp',       view: 'image' },
  pdf:      { mime: 'application/pdf',  view: 'download' },
  mp4:      { mime: 'video/mp4',        view: 'video', maxBytes: MEDIA_MAX_BYTES, holds: MP4_OR_MOV },
  mov:      { mime: 'video/quicktime',  view: 'video', maxBytes: MEDIA_MAX_BYTES, holds: MP4_OR_MOV },
  webm:     { mime: 'video/webm',       view: 'video', maxBytes: MEDIA_MAX_BYTES, holds: ['video/webm'] },
  mp3:      { mime: 'audio/mpeg',       view: 'audio', maxBytes: MEDIA_MAX_BYTES, holds: ['audio/mpeg'] },
  m4a:      { mime: 'audio/mp4',        view: 'audio', maxBytes: MEDIA_MAX_BYTES, holds: ['audio/mp4'] },
  wav:      { mime: 'audio/wav',        view: 'audio', maxBytes: MEDIA_MAX_BYTES, holds: ['audio/wav'] },
};

/** How the bytes of a view are looked into, and what is said of those that are not what they say. */
const LOOKS = {
  video: { typeOf: videoType, refusal: 'is not a whole video of the kind its name says. Prism keeps .mp4, .mov and .webm.' },
  audio: { typeOf: audioType, refusal: 'is not an audio of the kind its name says. Prism keeps .mp3, .m4a and .wav.' },
};

const EXTENSIONS = Object.keys(TYPES);
const NOT_A_KIND = `Only these kinds of file can be artifacts: ${EXTENSIONS.map((e) => `.${e}`).join(', ')}.`;

const maxBytesOf = ({ maxBytes = IN_ROW_MAX_BYTES }) => maxBytes;
const tooLarge = (type) => `This kind of file can be ${maxBytesOf(type) / MB} MB at most.`;

/** @returns {{ mime: string, view: string, maxBytes?: number, holds?: string[] }|null} */
function typeOfName(name) {
  const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase();
  return (ext && TYPES[ext]) || null;
}

/** A name to show and to download as: no folders, no control characters, no bidi overrides
 *  (a name is shown next to its own extension, and U+202E would let it pretend otherwise). */
function cleanName(name) {
  if (typeof name !== 'string') return '';
  const base = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f\u200e-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(-NAME_MAX_LEN);
}

function spaceQuotaBytes() {
  const mb = Number(process.env.PRISM_ARTIFACTS_SPACE_MB);
  return (Number.isFinite(mb) && mb > 0 ? mb : DEFAULT_SPACE_QUOTA_MB) * MB;
}

/**
 * How many artifacts a space may hold. The byte quota alone is not a bound: a thousand
 * one-byte documents weigh nothing and make every list of the space enormous.
 */
function spaceCountLimit() {
  const n = Number(process.env.PRISM_ARTIFACTS_SPACE_COUNT);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_SPACE_COUNT;
}

const ARTIFACTS_SQL = `
CREATE TABLE IF NOT EXISTS artifacts (
  id         TEXT PRIMARY KEY,
  space_id   TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  mime       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  sha256     TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  task_id    TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  bytes      BLOB NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_artifacts_sha  ON artifacts(space_id, sha256);
CREATE INDEX IF NOT EXISTS idx_artifacts_space_time  ON artifacts(space_id, created_at);
CREATE INDEX IF NOT EXISTS idx_artifacts_task        ON artifacts(task_id);
`;

/**
 * The table, the document and the version each artifact is, and the column of a task that says
 * which artifact it came from. Safe on every start.
 */
function addArtifactSchema(db) {
  db.exec(ARTIFACTS_SQL);
  db.exec(PIECES_SQL);
  db.exec(PICTURES_SQL);
  db.exec(WAVES_SQL);
  const has = (table, column) => db.pragma(`table_info(${table})`).some((c) => c.name === column);
  if (!has('tasks', 'source_artifact_id')) db.exec('ALTER TABLE tasks ADD COLUMN source_artifact_id TEXT REFERENCES artifacts(id) ON DELETE SET NULL');
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_source ON tasks(source_artifact_id) WHERE source_artifact_id IS NOT NULL');
  if (!has('artifacts', 'doc_id')) db.exec('ALTER TABLE artifacts ADD COLUMN doc_id TEXT');
  if (!has('artifacts', 'version')) db.exec('ALTER TABLE artifacts ADD COLUMN version INTEGER NOT NULL DEFAULT 1');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_artifacts_doc ON artifacts(doc_id, version)');
  // Those from before versions, or added meanwhile by a Prism that did not have them: each a document.
  db.exec('UPDATE artifacts SET doc_id = id WHERE doc_id IS NULL');
}

/** Joins as `newest` the last version of the document of `artifact`, when that is not itself. */
const joinNewest = (newest, artifact) => `LEFT JOIN artifacts ${newest} ON ${newest}.doc_id = ${artifact}.doc_id AND ${newest}.version > ${artifact}.version
  AND ${newest}.version = (SELECT MAX(version) FROM artifacts WHERE doc_id = ${artifact}.doc_id)`;

/** An artifact without its bytes, and the version that replaced it, each with what is said of its picture and its wave. */
const SELECT_META = `SELECT a.id, a.space_id, a.name, a.mime, a.size, a.sha256, a.created_by, a.created_at, a.task_id, a.doc_id, a.version,
  n.id AS n_id, n.name AS n_name, n.mime AS n_mime, n.size AS n_size, n.version AS n_version, n.created_by AS n_created_by, n.created_at AS n_created_at,
  ${pictureColumns('ap')}, ${pictureColumns('np')}, ${waveColumns('aw')}
  FROM artifacts a ${joinNewest('n', 'a')}
  LEFT JOIN artifact_pictures ap ON ap.artifact_id = a.id LEFT JOIN artifact_pictures np ON np.artifact_id = n.id
  LEFT JOIN artifact_waves aw ON aw.artifact_id = a.id`;

/** Of what a task produced, only the last version it made of each document. */
const LAST_OF_ITS_TASK = 'NOT EXISTS (SELECT 1 FROM artifacts later WHERE later.doc_id = a.doc_id AND later.task_id = a.task_id AND later.version > a.version)';

function rowToArtifact(row) {
  if (!row) return null;
  return {
    id: row.id, spaceId: row.space_id, name: row.name, mime: row.mime, size: row.size, sha256: row.sha256,
    view: typeOfName(row.name)?.view ?? 'download', createdBy: row.created_by, createdAt: row.created_at,
    resultOf: row.task_id ?? null, documentId: row.doc_id, version: row.version, picture: pictureOf(row, 'ap'), wave: waveOf(row, 'aw'),
    replacedBy: row.n_id == null ? null : {
      id: row.n_id, name: row.n_name, mime: row.n_mime, size: row.n_size, version: row.n_version,
      createdBy: row.n_created_by, createdAt: row.n_created_at, picture: pictureOf(row, 'np'),
    },
  };
}

/** A task as an artifact tells of it: which, where it is, and who has it when that was asked. */
function taskOfRow(row) {
  let assigned;
  if ('assigned' in row) {
    try { assigned = row.assigned == null ? null : JSON.parse(row.assigned); } catch { assigned = null; }
  }
  return {
    id: row.id, key: row.space_key && row.number != null ? `${row.space_key}-${row.number}` : null,
    title: row.title, category: row.category, statusId: row.status_id ?? row.category,
    ...(assigned !== undefined && { assigned: typeof assigned === 'string' && assigned ? assigned : null }),
  };
}

/** The task that produced an artifact, of a row of the artifact with it. */
const producerOfRow = (row) => (row.task_id ? taskOfRow({ ...row, id: row.task_id }) : null);

const fail = (code, message, extra) => ({ error: { code, message, ...extra } });
const DISK_FULL = fail('QUOTA_EXCEEDED', 'The disk of this Prism has no room for it.');
const NO_ROOM = fail('QUOTA_EXCEEDED', 'This space has no room for more artifacts. Delete the ones nothing uses.');

/**
 * @param {object} deps
 * @param {import('better-sqlite3').Database} deps.db
 * @param {(spaceId: string, taskId: string) => object|null} deps.getTask
 * @param {Function} deps.recordHistory
 */
function createArtifacts({ db, getTask, recordHistory }) {
  const stmts = {
    insert: db.prepare(`INSERT INTO artifacts (id, space_id, name, mime, size, sha256, created_by, created_at, task_id, doc_id, version, bytes)
      VALUES (@id, @spaceId, @name, @mime, @size, @sha256, @createdBy, @createdAt, @taskId, @docId, @version, @bytes)`),
    get: db.prepare(`${SELECT_META} WHERE a.space_id = ? AND a.id = ?`),
    bySha: db.prepare(`${SELECT_META} WHERE a.space_id = ? AND a.sha256 = ?`),
    // Other documents whose last version has this name.
    sameName: db.prepare(`${SELECT_META} WHERE a.space_id = ? AND a.name = ? AND a.doc_id != ? AND n.id IS NULL ORDER BY a.created_at DESC`),
    versions: db.prepare(`SELECT a.id, a.name, a.version, a.created_by, a.created_at, a.task_id, t.number, t.title, t.column AS category, t.status_id, s.key AS space_key
      FROM artifacts a LEFT JOIN tasks t ON t.id = a.task_id LEFT JOIN spaces s ON s.id = t.space_id WHERE a.doc_id = ? ORDER BY a.version DESC`),
    makeVersion: db.prepare('UPDATE artifacts SET doc_id = ?, version = ? WHERE id = ?'),
    // The last version of each document.
    list: db.prepare(`${SELECT_META} WHERE a.space_id = ? AND n.id IS NULL ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?`),
    listOfTask: db.prepare(`${SELECT_META} WHERE a.space_id = ? AND a.task_id = ? AND ${LAST_OF_ITS_TASK} ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?`),
    // What a search looks at: the last version of each document of some spaces, by the index that has both, as in uploadedByOthers.
    searchable: db.prepare(`SELECT a.id, a.space_id, a.name, a.created_by, a.created_at, a.task_id, t.number, t.title, t.column AS category, t.status_id, s.key AS space_key
      FROM artifacts a INDEXED BY idx_artifacts_doc LEFT JOIN tasks t ON t.id = a.task_id LEFT JOIN spaces s ON s.id = t.space_id
      WHERE a.space_id IN (SELECT value FROM json_each(?)) AND a.version = (SELECT MAX(version) FROM artifacts WHERE doc_id = a.doc_id)
      ORDER BY a.created_at DESC, a.rowid DESC`),
    used: db.prepare('SELECT COALESCE(SUM(size), 0) AS used FROM artifacts WHERE space_id = ?'),
    count: db.prepare('SELECT COUNT(*) AS n FROM artifacts WHERE space_id = ?'),
    countDocuments: db.prepare('SELECT COUNT(DISTINCT doc_id) AS n FROM artifacts WHERE space_id = ?'),
    countOfTask: db.prepare('SELECT COUNT(DISTINCT doc_id) AS n FROM artifacts WHERE space_id = ? AND task_id = ?'),
    setResultOf: db.prepare('UPDATE artifacts SET task_id = ? WHERE id = ? AND task_id IS NULL'),
    setSource: db.prepare('UPDATE tasks SET source_artifact_id = ?, updated_at = ? WHERE space_id = ? AND id = ?'),
    cardsFrom: db.prepare(`SELECT t.id, t.number, t.title, t.column AS category, t.status_id, t.assigned, s.key AS space_key
      FROM tasks t JOIN spaces s ON s.id = t.space_id JOIN artifacts sa ON sa.id = t.source_artifact_id
      WHERE sa.doc_id = ? ORDER BY t.number`),
    // What the tasks that came from an artifact produced, in one query for all of them.
    resultsOfCardsFrom: db.prepare(`SELECT a.id, a.name, a.task_id FROM artifacts a JOIN tasks t ON t.id = a.task_id
      JOIN artifacts sa ON sa.id = t.source_artifact_id WHERE sa.doc_id = ? AND ${LAST_OF_ITS_TASK} ORDER BY a.created_at, a.rowid`),
    task: db.prepare(`SELECT t.id, t.number, t.title, t.column AS category, t.status_id, t.assigned, t.source_artifact_id, s.key AS space_key, ${WAIT_COLUMNS}
      FROM tasks t JOIN spaces s ON s.id = t.space_id ${WAIT_JOIN} WHERE t.space_id = ? AND t.id = ?`),
    resultsOfTask: db.prepare(`SELECT a.id, a.name FROM artifacts a WHERE a.space_id = ? AND a.task_id = ? AND ${LAST_OF_ITS_TASK} ORDER BY a.created_at, a.rowid`),
    doneOfCardsFrom: db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(t.column = 'done'), 0) AS done
      FROM tasks t JOIN artifacts sa ON sa.id = t.source_artifact_id WHERE sa.doc_id = ?`),
    // For a list of the space: how the tasks of each document are going, and which task made each result.
    statusesOfSources: db.prepare(`SELECT sa.doc_id, t.status_id, t.column AS category, COUNT(*) AS n
      FROM tasks t JOIN artifacts sa ON sa.id = t.source_artifact_id WHERE t.space_id = ? GROUP BY sa.doc_id, t.status_id, t.column`),
    producers: db.prepare(`SELECT a.id AS artifact_id, t.id, t.number, t.title, t.column AS category, t.status_id, s.key AS space_key
      FROM artifacts a JOIN tasks t ON t.id = a.task_id JOIN spaces s ON s.id = t.space_id WHERE a.space_id = ?`),
    keysOfCardsFrom: db.prepare(`SELECT COALESCE(s.key || '-' || t.number, t.title) FROM tasks t JOIN spaces s ON s.id = t.space_id
      WHERE t.source_artifact_id = ? ORDER BY t.number`).pluck(),
    // By that index, which has the document: in the row it comes after the bytes, and SQLite would go through them all.
    uploadedByOthers: db.prepare('SELECT DISTINCT doc_id FROM artifacts INDEXED BY idx_artifacts_doc WHERE space_id = ? AND created_by != ?').pluck(),
    remove: db.prepare('DELETE FROM artifacts WHERE space_id = ? AND id = ?'),
  };

  const bytes = createArtifactBytes(db);
  const pictures = createArtifactPictures(db);
  const waves = createArtifactWaves(db);
  /** The uploads on their way: what they weigh is taken already, so that several at once fit too. */
  const arriving = new Set();

  // One document's words, kept between the pages of reading it. An artifact is immutable, so
  // they never go stale; one at a time, because each is at most a few megabytes.
  let remembered = null;

  const get = (spaceId, id) => rowToArtifact(stmts.get.get(spaceId, id));

  /** What a space has taken, with what is on its way to it. */
  function takenIn(spaceId) {
    const onItsWay = [...arriving].filter((upload) => upload.spaceId === spaceId);
    return onItsWay.reduce((sum, upload) => sum + Math.max(upload.announced, upload.size), stmts.used.get(spaceId).used);
  }

  /** Whether the disk can take so much more, after what is on its way to every space. */
  function diskTakes(more) {
    const { bavail, bsize } = fs.statfsSync(path.dirname(db.name));
    const toCome = [...arriving].reduce((sum, upload) => sum + Math.max(upload.announced - upload.size, 0), 0);
    return bavail * bsize - toCome - more > DISK_RESERVE_BYTES;
  }

  /**
   * Begin an upload, refused at once if its name or its size say it cannot be kept. Its bytes go
   * in with `write`, `add` makes an artifact of it, and `discard` is always the end: it leaves
   * nothing of one that did not become an artifact.
   *
   * @param {{ spaceId: string, name: string, announced?: number }} input - announced: how much is said to come.
   * @returns {object|{ error: object }}
   */
  function receive({ spaceId, name, announced = 0 }) {
    const clean = cleanName(name);
    if (!clean) return fail('VALIDATION_ERROR', 'The artifact needs a name, such as plan.html.');
    const type = typeOfName(clean);
    if (!type) return fail('UNSUPPORTED_TYPE', NOT_A_KIND);
    /** Why it cannot weigh `size`, which is `more` than the space counts of it, or null if it can. */
    const refuse = (size, more) => {
      if (size > maxBytesOf(type)) return fail('PAYLOAD_TOO_LARGE', tooLarge(type));
      if (more <= 0) return null;
      if (takenIn(spaceId) + more > spaceQuotaBytes()) return NO_ROOM;
      return diskTakes(more) ? null : DISK_FULL;
    };
    const refused = refuse(announced, announced);
    if (refused) return refused;

    const incoming = bytes.receive();
    const upload = {
      spaceId, name: clean, type, announced, incoming,
      get size() { return incoming.size; },
      /** @returns {{ error: object }|null} */
      write(chunk) {
        const size = incoming.size + chunk.length;
        const tooMuch = refuse(size, size - Math.max(announced, incoming.size));
        if (!tooMuch) incoming.write(chunk);
        return tooMuch;
      },
      discard() {
        arriving.delete(upload);
        incoming.discard();
      },
    };
    arriving.add(upload);
    return upload;
  }

  /**
   * Keep what was uploaded. The same bytes in the same space are the artifact already there.
   *
   * @param {object} upload - From `receive`, with all its bytes.
   * @param {object} input
   * @param {string} input.createdBy - Who uploads it, as the history signs it.
   * @param {string} [input.taskId]
   * @param {'source'|'result'} [input.as] - With taskId: the task comes from it, or it is what the task produced.
   * @param {string} [input.replaces] - The artifact this is the next version of. Said of bytes the
   *   space already has, it makes that artifact the next version.
   * @param {object} [input.actorMeta]
   * @returns {{ artifact: object, created: boolean, sameName: Array<{ id: string, createdAt: string }> } | { error: object }}
   */
  function add(upload, { createdBy, taskId, as, replaces, actorMeta }) {
    const { spaceId, name, type, size, incoming } = upload;
    if (size === 0) return fail('VALIDATION_ERROR', 'The file is empty.');
    const look = LOOKS[type.view];
    const mime = look ? look.typeOf(incoming.readAt, size) : type.mime;
    if (look && !type.holds.includes(mime)) return fail('UNSUPPORTED_TYPE', `'${name}' ${look.refusal}`);
    if (taskId && !['source', 'result'].includes(as)) return fail('VALIDATION_ERROR', "With a task, say how it relates to it: as 'source' or 'result'.");
    if (as && !taskId) return fail('VALIDATION_ERROR', `To link it as ${as}, say which task.`);

    return db.transaction(() => {
      const task = taskId ? getTask(spaceId, taskId) : null;
      if (taskId && !task) return fail('TASK_NOT_FOUND', `Task '${taskId}' not found in this space.`);

      const sha256 = incoming.sha256();
      let row = stmts.bySha.get(spaceId, sha256);
      const created = !row;
      const previous = replaces ? stmts.get.get(spaceId, replaces) : null;
      if (replaces && !previous) return fail('ARTIFACT_NOT_FOUND', `Artifact '${replaces}', the one to replace, is not one of this space. It may have been deleted.`);
      // Sent twice, it already is the version it asks to be.
      const isNext = previous && row?.doc_id === previous.doc_id && row.version > previous.version;
      if (previous && !isNext) {
        const refused = whyNotNext(row, previous);
        if (refused) return refused;
      }
      // The same bytes are the same artifact, and one artifact is the result of one task: when
      // another card already produced them, saying so beats pretending this upload made them ours.
      let alreadyResultOf = null;
      if (created) {
        if (takenIn(spaceId) > spaceQuotaBytes()) return NO_ROOM;
        if (stmts.count.get(spaceId).n >= spaceCountLimit()) {
          return fail('QUOTA_EXCEEDED', `A space holds ${spaceCountLimit()} artifacts at most. Delete the ones nothing uses.`);
        }
        const { id } = incoming;
        stmts.insert.run({
          id, spaceId, name, mime, size, sha256, createdBy,
          createdAt: new Date().toISOString(), taskId: as === 'result' ? task.id : null,
          docId: previous?.doc_id ?? id, version: previous ? previous.version + 1 : 1, bytes: incoming.forRow(),
        });
        row = stmts.get.get(spaceId, id);
        if (as === 'result') recordHistory(task.id, createdBy, 'artifact', null, name, actorMeta);
      } else if (previous && !isNext) {
        stmts.makeVersion.run(previous.doc_id, previous.version + 1, row.id);
        row = stmts.get.get(spaceId, row.id);
      }
      if (!created && as === 'result') {
        if (row.task_id == null) {
          stmts.setResultOf.run(task.id, row.id);
          row = stmts.get.get(spaceId, row.id);
          recordHistory(task.id, createdBy, 'artifact', null, row.name, actorMeta);
        } else if (row.task_id !== task.id) {
          alreadyResultOf = { id: row.task_id };
        }
      }
      if (as === 'source' && task.sourceArtifactId !== row.id) {
        setSource(spaceId, task, row.id, { actor: createdBy, actorMeta });
      }
      const sameName = created ? stmts.sameName.all(spaceId, name, row.doc_id).map((r) => ({ id: r.id, createdAt: r.created_at })) : [];
      return { artifact: rowToArtifact(row), created, sameName, ...(alreadyResultOf && { alreadyResultOf }) };
    })();
  }

  /**
   * Why an upload cannot be the version after `previous`, or null if it can. A document has one
   * line of versions: two that replaced the same one would leave nobody knowing which holds.
   *
   * @param {object|undefined} row - The artifact of those bytes, if the space has it.
   * @param {object} previous
   */
  function whyNotNext(row, previous) {
    if (row?.doc_id === previous.doc_id) {
      return fail('VERSION_CONFLICT', `These bytes are already version ${row.version} of that document. A new version has to be different from the earlier ones.`);
    }
    if (previous.n_id != null) {
      return fail('VERSION_CONFLICT', `Artifact '${previous.id}' was already replaced. The last version is '${previous.n_id}' (version ${previous.n_version}): read it, and replace that one.`);
    }
    if (row && stmts.versions.all(row.doc_id).length > 1) {
      return fail('VERSION_CONFLICT', `These bytes are already version ${row.version} of another document.`);
    }
    return null;
  }

  /**
   * Say which artifact a task comes from, or none, and keep it in its history. Within a transaction.
   * The caller checked the artifact belongs to the space; it is checked again here, so that the
   * rule lives with the write and not only in whichever handler happens to call it.
   *
   * @returns {{ error: object }|null} null when the link was made.
   */
  function setSource(spaceId, task, artifactId, { actor, actorMeta } = {}) {
    const after = artifactId ? stmts.get.get(spaceId, artifactId)?.name ?? null : null;
    if (artifactId && after === null) {
      return fail('ARTIFACT_NOT_FOUND', `Artifact '${artifactId}' is not one of this space.`);
    }
    const before = task.sourceArtifactId ? stmts.get.get(spaceId, task.sourceArtifactId)?.name ?? null : null;
    stmts.setSource.run(artifactId ?? null, new Date().toISOString(), spaceId, task.id);
    recordHistory(task.id, actor, 'sourceArtifactId', before, after, actorMeta);
    return null;
  }

  /**
   * The words of a document, as an agent or the viewer wants them. Remembered for the one last
   * asked for: reading a 5 MB HTML goes page by page, ~155 requests, and an artifact never
   * changes, so the same conversion would run 155 times on the request path.
   *
   * @param {object} artifact - Its metadata, from get(): spaceId, id, sha256, view.
   * @param {{ raw?: boolean }} [opts] - raw: its bytes as they are, tags included.
   */
  function documentText(artifact, { raw = false } = {}) {
    const wantRaw = raw || artifact.view !== 'html';
    if (!wantRaw && remembered?.sha256 === artifact.sha256) return remembered.text;
    const written = bytes.whole(artifact.id).toString('utf8');
    const text = wantRaw ? written : htmlToText(written);
    if (!wantRaw) remembered = { sha256: artifact.sha256, text };
    return text;
  }

  /**
   * The tasks that came from any version of a document, by number, with how many are done: who
   * has each, and the names of what each produced.
   */
  function cardsFrom({ documentId }) {
    const results = new Map();
    for (const row of stmts.resultsOfCardsFrom.all(documentId)) {
      if (!results.has(row.task_id)) results.set(row.task_id, []);
      results.get(row.task_id).push({ id: row.id, name: row.name });
    }
    const tasks = stmts.cardsFrom.all(documentId).map((row) => ({
      ...taskOfRow(row), results: results.get(row.id) ?? [],
    }));
    return { tasks, done: tasks.filter((t) => t.category === 'done').length, total: tasks.length };
  }

  /** What a task produced: the last version it made of each document. */
  const resultsOf = (spaceId, taskId) => stmts.resultsOfTask.all(spaceId, taskId);

  /**
   * The task that produced an artifact, if one did, with whom it waits for, what else it produced
   * and the last version of the document it came from, with how its tasks are going.
   */
  function producerOf(spaceId, artifact) {
    if (!artifact.resultOf) return null;
    const row = stmts.task.get(spaceId, artifact.resultOf);
    if (!row) return null;
    const cameFrom = row.source_artifact_id ? get(spaceId, row.source_artifact_id) : null;
    const source = cameFrom?.replacedBy ?? cameFrom;
    const progress = cameFrom ? stmts.doneOfCardsFrom.get(cameFrom.documentId) : null;
    return {
      ...taskOfRow(row),
      waitingFor: waitOf(row),
      results: resultsOf(spaceId, row.id),
      source: source ? { id: source.id, name: source.name, mime: source.mime, size: source.size, done: progress.done, total: progress.total } : null,
    };
  }

  /**
   * Every artifact of a list with how it is linked, in two queries whatever its length: for a
   * source, how many of its tasks are in each status; for a result, the task that made it.
   */
  function withLinks(spaceId, list) {
    const statuses = new Map();
    for (const row of stmts.statusesOfSources.all(spaceId)) {
      if (!statuses.has(row.doc_id)) statuses.set(row.doc_id, []);
      statuses.get(row.doc_id).push({ statusId: row.status_id ?? row.category, category: row.category, n: row.n });
    }
    const producers = new Map(stmts.producers.all(spaceId).map((row) => [row.artifact_id, row]));
    return list.map((artifact) => {
      const counts = statuses.get(artifact.documentId) ?? [];
      const producer = producers.get(artifact.id);
      return {
        ...artifact,
        cards: {
          done: counts.filter((c) => c.category === 'done').reduce((sum, c) => sum + c.n, 0),
          total: counts.reduce((sum, c) => sum + c.n, 0),
          statuses: counts,
        },
        producer: producer ? taskOfRow(producer) : null,
      };
    });
  }

  /**
   * The documents of some spaces that have every word, newest first: those that have them in
   * their name, and then the rest.
   *
   * @param {string} query
   * @param {{ limit: number, spaceIds: string[] }} opts
   * @returns {Array<{ id: string, spaceId: string, name: string, createdBy: string, createdAt: string, producer: object|null }>}
   */
  function search(query, { limit, spaceIds }) {
    const words = wordsOf(query);
    // Only accents, with no letter: everything would have them.
    if (words.length === 0) return [];
    const artifacts = stmts.searchable.all(JSON.stringify(spaceIds)).map((row) => ({
      id: row.id, spaceId: row.space_id, name: row.name, createdBy: row.created_by, createdAt: row.created_at, producer: producerOfRow(row),
    }));
    return findArtifacts(artifacts, words).slice(0, limit);
  }

  /**
   * Delete an artifact that no task comes from, or its whole document. Each task that produced
   * some of what goes keeps in its history that it was deleted, also when it made other versions.
   *
   * @param {string} spaceId
   * @param {string} id - With allVersions, the last version of the document: whoever deletes it
   *   has seen what there is, and a version added meanwhile does not go unseen.
   * @param {{ allVersions?: boolean, onlyBy: string|null, actor?: string, actorMeta?: object }} opts - onlyBy: who has to
   *   have uploaded all that goes. Null, anyone.
   * @returns {{ deleted: object, versions: number } | { error: object }}
   */
  function remove(spaceId, id, { allVersions = false, onlyBy, actor, actorMeta }) {
    return db.transaction(() => {
      const row = stmts.get.get(spaceId, id);
      if (!row) return fail('ARTIFACT_NOT_FOUND', `Artifact '${id}' not found.`);
      const going = allVersions ? stmts.versions.all(row.doc_id) : [row];
      const others = onlyBy === null ? [] : going.filter((version) => version.created_by !== onlyBy);
      if (others.length > 0) {
        return fail('FORBIDDEN', others.length < going.length
          ? 'Someone else uploaded some of its versions, so only an admin can delete it.'
          : 'Only whoever uploaded an artifact or an admin can delete it.');
      }
      if (allVersions && row.n_id != null) {
        return fail('VERSION_CONFLICT', `This document has a newer version, ${row.n_version}. Look at it before deleting them all.`);
      }
      const keys = going.flatMap((version) => stmts.keysOfCardsFrom.all(version.id));
      if (keys.length > 0) {
        const more = keys.length > KEYS_SAID ? ` and ${keys.length - KEYS_SAID} more` : '';
        return fail('ARTIFACT_IN_USE', `It cannot be deleted while issues come from it: ${keys.slice(0, KEYS_SAID).join(', ')}${more}. Unlink them first.`);
      }
      // A task shows one result for each document: the last version it made.
      const results = new Map([...going].reverse().filter((version) => version.task_id).map((version) => [version.task_id, version.name]));
      for (const [taskId, name] of results) recordHistory(taskId, actor, 'artifact', name, null, actorMeta);
      for (const version of going) stmts.remove.run(spaceId, version.id);
      return { deleted: rowToArtifact(row), versions: going.length };
    })();
  }

  /** Keep the picture of a video that has none, if the disk has room for it. */
  const keepPicture = (artifact, input) => (diskTakes(input.bytes.length) ? pictures.keep(artifact, input) : DISK_FULL);

  /** Keep the wave of a sound or a video that has none, if the disk has room for it. */
  const keepWave = (artifact, input) => (diskTakes(input.bytes.length) ? waves.keep(artifact, input) : DISK_FULL);

  /** The documents of a space that someone else than `name` uploaded, or added a version to. */
  const uploadedByOthers = (spaceId, name) => new Set(stmts.uploadedByOthers.all(spaceId, name));

  return {
    receive,
    add,
    get,
    setSource,
    documentText,
    /** Every version of the document of an artifact, the last one first, with the task that produced each. */
    versionsOf: ({ documentId }) => stmts.versions.all(documentId).map((row) => ({
      id: row.id, name: row.name, version: row.version, createdBy: row.created_by, createdAt: row.created_at,
      producer: producerOfRow(row),
    })),
    cardsFrom,
    producerOf,
    resultsOf,
    withLinks,
    search,
    uploadedByOthers,
    remove,
    list: (spaceId, { taskId } = {}) => (taskId ? stmts.listOfTask.all(spaceId, taskId, LIST_LIMIT) : stmts.list.all(spaceId, LIST_LIMIT)).map(rowToArtifact),
    /** How many documents a list would hold without its limit. */
    count: (spaceId, { taskId } = {}) => (taskId ? stmts.countOfTask.get(spaceId, taskId) : stmts.countDocuments.get(spaceId)).n,
    read: (artifact, from, to) => bytes.read(artifact.id, from, to),
    dropUnfinished: bytes.dropUnfinished,
    keepPicture,
    readPicture: pictures.read,
    keepWave,
    readWave: waves.read,
    usage: (spaceId) => ({ used: stmts.used.get(spaceId).used, quota: spaceQuotaBytes() }),
  };
}

/**
 * The words of an HTML document, for an agent to read: no scripts, styles or tags, a line
 * per block. Not a renderer, and it need not be one: what comes out goes in as text.
 * Every pattern also ends at the end of the text, so that an unclosed tag or comment is
 * matched once instead of scanned again from each place: linear, whatever the input.
 */
function htmlToText(html) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', mdash: '—', ndash: '–', hellip: '…', laquo: '«', raquo: '»' };
  return String(html)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<(script|style|template|noscript|svg)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
    .replace(/<(br|hr)\b[^>]*(?:>|$)/gi, '\n')
    .replace(/<li\b[^>]*(?:>|$)/gi, '\n- ')
    .replace(/<\/?(p|div|section|article|header|footer|main|aside|nav|h[1-6]|ul|ol|table|tr|blockquote|pre|figure|figcaption|details|summary)\b[^>]*(?:>|$)/gi, '\n')
    .replace(/<\/(td|th)\s*(?:>|$)/gi, '\t')
    .replace(/<[^>]*(?:>|$)/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
      if (code[0] === '#') {
        const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
      }
      return entities[code.toLowerCase()] ?? whole;
    })
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

module.exports = { DISK_FULL, LIST_LIMIT, NOT_A_KIND, TYPES, addArtifactSchema, cleanName, createArtifacts, htmlToText, joinNewest, maxBytesOf, tooLarge, typeOfName };
