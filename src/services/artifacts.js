/**
 * Prism — artifacts: documents that live in a space, such as a design an agent published.
 *
 * An artifact never changes. Its bytes are kept in the database, up to 5 MB, and the same
 * bytes uploaded again are the same artifact. An upload that says which one it replaces is the
 * next version of that document; one that only has the name of another is a new document, and
 * whoever uploads it is told. A task may come from an artifact (its source) and an artifact may
 * be what a task produced (its result). The tasks of a document are those of all its versions.
 */

'use strict';

const crypto = require('crypto');

const MAX_BYTES = 5 * 1024 * 1024;
const NAME_MAX_LEN = 200;
const DEFAULT_SPACE_QUOTA_MB = 200;
const DEFAULT_SPACE_COUNT = 2000;
/** How many a list returns at most: the newest, which is what anyone is looking for. */
const LIST_LIMIT = 1000;

/**
 * What may be uploaded, by the end of its name: the type it is served as, and how the viewer
 * shows it. The name decides, never what the client says the type is.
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
};

const EXTENSIONS = Object.keys(TYPES);

/** @returns {{ mime: string, view: string }|null} */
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
  return (Number.isFinite(mb) && mb > 0 ? mb : DEFAULT_SPACE_QUOTA_MB) * 1024 * 1024;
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

/** An artifact without its bytes, and the version that replaced it. */
const SELECT_META = `SELECT a.id, a.space_id, a.name, a.mime, a.size, a.sha256, a.created_by, a.created_at, a.task_id, a.doc_id, a.version,
  n.id AS n_id, n.name AS n_name, n.mime AS n_mime, n.size AS n_size, n.version AS n_version, n.created_by AS n_created_by, n.created_at AS n_created_at
  FROM artifacts a ${joinNewest('n', 'a')}`;

/** Of what a task produced, only the last version it made of each document. */
const LAST_OF_ITS_TASK = 'NOT EXISTS (SELECT 1 FROM artifacts later WHERE later.doc_id = a.doc_id AND later.task_id = a.task_id AND later.version > a.version)';

function rowToArtifact(row) {
  if (!row) return null;
  return {
    id: row.id, spaceId: row.space_id, name: row.name, mime: row.mime, size: row.size, sha256: row.sha256,
    view: typeOfName(row.name)?.view ?? 'download', createdBy: row.created_by, createdAt: row.created_at,
    resultOf: row.task_id ?? null, documentId: row.doc_id, version: row.version,
    replacedBy: row.n_id == null ? null : {
      id: row.n_id, name: row.n_name, mime: row.n_mime, size: row.n_size, version: row.n_version,
      createdBy: row.n_created_by, createdAt: row.n_created_at,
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

const fail = (code, message, extra) => ({ error: { code, message, ...extra } });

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
    versions: db.prepare('SELECT id, name, version, created_by, created_at FROM artifacts WHERE doc_id = ? ORDER BY version DESC'),
    makeVersion: db.prepare('UPDATE artifacts SET doc_id = ?, version = ? WHERE id = ?'),
    // The last version of each document.
    list: db.prepare(`${SELECT_META} WHERE a.space_id = ? AND n.id IS NULL ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?`),
    listOfTask: db.prepare(`${SELECT_META} WHERE a.space_id = ? AND a.task_id = ? AND ${LAST_OF_ITS_TASK} ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?`),
    bytes: db.prepare('SELECT bytes FROM artifacts WHERE space_id = ? AND id = ?'),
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
    task: db.prepare(`SELECT t.id, t.number, t.title, t.column AS category, t.status_id, t.assigned, t.source_artifact_id, s.key AS space_key
      FROM tasks t JOIN spaces s ON s.id = t.space_id WHERE t.space_id = ? AND t.id = ?`),
    resultsOfTask: db.prepare(`SELECT a.id, a.name FROM artifacts a WHERE a.space_id = ? AND a.task_id = ? AND ${LAST_OF_ITS_TASK} ORDER BY a.created_at, a.rowid`),
    doneOfCardsFrom: db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(t.column = 'done'), 0) AS done
      FROM tasks t JOIN artifacts sa ON sa.id = t.source_artifact_id WHERE sa.doc_id = ?`),
    // For a list of the space: how the tasks of each document are going, and which task made each result.
    statusesOfSources: db.prepare(`SELECT sa.doc_id, t.status_id, t.column AS category, COUNT(*) AS n
      FROM tasks t JOIN artifacts sa ON sa.id = t.source_artifact_id WHERE t.space_id = ? GROUP BY sa.doc_id, t.status_id, t.column`),
    producers: db.prepare(`SELECT a.id AS artifact_id, t.id, t.number, t.title, t.column AS category, t.status_id, s.key AS space_key
      FROM artifacts a JOIN tasks t ON t.id = a.task_id JOIN spaces s ON s.id = t.space_id WHERE a.space_id = ?`),
    countCardsFrom: db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE space_id = ? AND source_artifact_id = ?'),
    remove: db.prepare('DELETE FROM artifacts WHERE space_id = ? AND id = ?'),
  };

  // One document's words, kept between the pages of reading it. An artifact is immutable, so
  // they never go stale; one at a time, because each is at most a few megabytes.
  let remembered = null;

  const get = (spaceId, id) => rowToArtifact(stmts.get.get(spaceId, id));

  /**
   * Keep a document. The same bytes in the same space are the artifact already there.
   *
   * @param {object} input
   * @param {string} input.spaceId
   * @param {string} input.name
   * @param {Buffer} input.bytes
   * @param {string} input.createdBy - Who uploads it, as the history signs it.
   * @param {string} [input.taskId]
   * @param {'source'|'result'} [input.as] - With taskId: the task comes from it, or it is what the task produced.
   * @param {string} [input.replaces] - The artifact this is the next version of. Said of bytes the
   *   space already has, it makes that artifact the next version.
   * @param {object} [input.actorMeta]
   * @returns {{ artifact: object, created: boolean, sameName: Array<{ id: string, createdAt: string }> } | { error: object }}
   */
  function add({ spaceId, name, bytes, createdBy, taskId, as, replaces, actorMeta }) {
    const clean = cleanName(name);
    if (!clean) return fail('VALIDATION_ERROR', 'The artifact needs a name, such as plan.html.');
    const type = typeOfName(clean);
    if (!type) return fail('UNSUPPORTED_TYPE', `Only these kinds of file can be artifacts: ${EXTENSIONS.map((e) => `.${e}`).join(', ')}.`);
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) return fail('VALIDATION_ERROR', 'The artifact is empty.');
    if (bytes.length > MAX_BYTES) return fail('PAYLOAD_TOO_LARGE', 'An artifact can be 5 MB at most.');
    if (taskId && !['source', 'result'].includes(as)) return fail('VALIDATION_ERROR', "With a task, say how it relates to it: as 'source' or 'result'.");
    if (as && !taskId) return fail('VALIDATION_ERROR', `To link it as ${as}, say which task.`);

    return db.transaction(() => {
      const task = taskId ? getTask(spaceId, taskId) : null;
      if (taskId && !task) return fail('TASK_NOT_FOUND', `Task '${taskId}' not found in this space.`);

      const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
      let row = stmts.bySha.get(spaceId, sha256);
      const created = !row;
      const previous = replaces ? stmts.get.get(spaceId, replaces) : null;
      if (replaces && !previous) return fail('ARTIFACT_NOT_FOUND', `Artifact '${replaces}', the one to replace, is not one of this space.`);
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
        if (stmts.used.get(spaceId).used + bytes.length > spaceQuotaBytes()) {
          return fail('QUOTA_EXCEEDED', 'This space has no room for more artifacts. Delete the ones nothing uses.');
        }
        if (stmts.count.get(spaceId).n >= spaceCountLimit()) {
          return fail('QUOTA_EXCEEDED', `A space holds ${spaceCountLimit()} artifacts at most. Delete the ones nothing uses.`);
        }
        const id = crypto.randomUUID();
        stmts.insert.run({
          id, spaceId, name: clean, mime: type.mime, size: bytes.length, sha256, createdBy,
          createdAt: new Date().toISOString(), taskId: as === 'result' ? task.id : null,
          docId: previous?.doc_id ?? id, version: previous ? previous.version + 1 : 1, bytes,
        });
        row = stmts.get.get(spaceId, id);
        if (as === 'result') recordHistory(task.id, createdBy, 'artifact', null, clean, actorMeta);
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
      const sameName = created ? stmts.sameName.all(spaceId, clean, row.doc_id).map((r) => ({ id: r.id, createdAt: r.created_at })) : [];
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
    const text = wantRaw
      ? (stmts.bytes.get(artifact.spaceId, artifact.id)?.bytes?.toString('utf8') ?? '')
      : htmlToText(stmts.bytes.get(artifact.spaceId, artifact.id)?.bytes?.toString('utf8') ?? '');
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
  const resultsOf = (spaceId, taskId) => stmts.resultsOfTask.all(spaceId, taskId).map(({ id, name }) => ({ id, name }));

  /**
   * The task that produced an artifact, if one did, with what else it produced and the last
   * version of the document it came from, with how its tasks are going.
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

  /** Delete an artifact that nothing comes from. Results go with it. */
  function remove(spaceId, id) {
    return db.transaction(() => {
      const row = stmts.get.get(spaceId, id);
      if (!row) return fail('ARTIFACT_NOT_FOUND', `Artifact '${id}' not found.`);
      const n = stmts.countCardsFrom.get(spaceId, id).n;
      if (n > 0) return fail('ARTIFACT_IN_USE', `${n} task${n === 1 ? '' : 's'} came from this artifact. Unlink them first.`);
      stmts.remove.run(spaceId, id);
      return { deleted: rowToArtifact(row) };
    })();
  }

  return {
    add,
    get,
    setSource,
    documentText,
    /** Every version of the document of an artifact, the last one first. */
    versionsOf: ({ documentId }) => stmts.versions.all(documentId).map((row) => ({
      id: row.id, name: row.name, version: row.version, createdBy: row.created_by, createdAt: row.created_at,
    })),
    cardsFrom,
    producerOf,
    resultsOf,
    withLinks,
    remove,
    list: (spaceId, { taskId } = {}) => (taskId ? stmts.listOfTask.all(spaceId, taskId, LIST_LIMIT) : stmts.list.all(spaceId, LIST_LIMIT)).map(rowToArtifact),
    /** How many documents a list would hold without its limit. */
    count: (spaceId, { taskId } = {}) => (taskId ? stmts.countOfTask.get(spaceId, taskId) : stmts.countDocuments.get(spaceId)).n,
    bytes: (spaceId, id) => stmts.bytes.get(spaceId, id)?.bytes ?? null,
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

module.exports = { MAX_BYTES, LIST_LIMIT, TYPES, EXTENSIONS, addArtifactSchema, cleanName, createArtifacts, htmlToText, joinNewest, typeOfName };
