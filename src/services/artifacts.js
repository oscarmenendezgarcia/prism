/**
 * Prism — artifacts: documents that live in a space, such as a design an agent published.
 *
 * An artifact never changes. Its bytes are kept in the database, up to 5 MB, and the same
 * bytes uploaded again are the same artifact. A new upload with the name of another one is a
 * new artifact: whoever uploads it is told. A task may come from one (its source) and an
 * artifact may be what a task produced (its result).
 */

'use strict';

const crypto = require('crypto');

const MAX_BYTES = 5 * 1024 * 1024;
const NAME_MAX_LEN = 200;
const DEFAULT_SPACE_QUOTA_MB = 200;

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

/** A name to show and to download as: no folders, no control characters. */
function cleanName(name) {
  if (typeof name !== 'string') return '';
  const base = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(-NAME_MAX_LEN);
}

function spaceQuotaBytes() {
  const mb = Number(process.env.PRISM_ARTIFACTS_SPACE_MB);
  return (Number.isFinite(mb) && mb > 0 ? mb : DEFAULT_SPACE_QUOTA_MB) * 1024 * 1024;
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

/** The table, and the column of a task that says which artifact it came from. Safe on every start. */
function addArtifactSchema(db) {
  db.exec(ARTIFACTS_SQL);
  const has = db.pragma('table_info(tasks)').some((c) => c.name === 'source_artifact_id');
  if (!has) db.exec('ALTER TABLE tasks ADD COLUMN source_artifact_id TEXT REFERENCES artifacts(id) ON DELETE SET NULL');
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_source ON tasks(source_artifact_id) WHERE source_artifact_id IS NOT NULL');
}

const META = 'id, space_id, name, mime, size, sha256, created_by, created_at, task_id';

function rowToArtifact(row) {
  if (!row) return null;
  return {
    id: row.id, spaceId: row.space_id, name: row.name, mime: row.mime, size: row.size, sha256: row.sha256,
    view: typeOfName(row.name)?.view ?? 'download', createdBy: row.created_by, createdAt: row.created_at,
    resultOf: row.task_id ?? null,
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
    insert: db.prepare(`INSERT INTO artifacts (id, space_id, name, mime, size, sha256, created_by, created_at, task_id, bytes)
      VALUES (@id, @spaceId, @name, @mime, @size, @sha256, @createdBy, @createdAt, @taskId, @bytes)`),
    get: db.prepare(`SELECT ${META} FROM artifacts WHERE space_id = ? AND id = ?`),
    bySha: db.prepare(`SELECT ${META} FROM artifacts WHERE space_id = ? AND sha256 = ?`),
    sameName: db.prepare(`SELECT id, created_at FROM artifacts WHERE space_id = ? AND name = ? AND id != ? ORDER BY created_at DESC`),
    list: db.prepare(`SELECT ${META} FROM artifacts WHERE space_id = ? ORDER BY created_at DESC, rowid DESC`),
    listOfTask: db.prepare(`SELECT ${META} FROM artifacts WHERE space_id = ? AND task_id = ? ORDER BY created_at DESC, rowid DESC`),
    bytes: db.prepare('SELECT bytes FROM artifacts WHERE space_id = ? AND id = ?'),
    used: db.prepare('SELECT COALESCE(SUM(size), 0) AS used FROM artifacts WHERE space_id = ?'),
    setResultOf: db.prepare('UPDATE artifacts SET task_id = ? WHERE id = ? AND task_id IS NULL'),
    setSource: db.prepare('UPDATE tasks SET source_artifact_id = ?, updated_at = ? WHERE space_id = ? AND id = ?'),
    cardsFrom: db.prepare(`SELECT t.id, t.number, t.title, t.column AS category, t.status_id, s.key AS space_key
      FROM tasks t JOIN spaces s ON s.id = t.space_id WHERE t.space_id = ? AND t.source_artifact_id = ? ORDER BY t.number`),
    countCardsFrom: db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE space_id = ? AND source_artifact_id = ?'),
    remove: db.prepare('DELETE FROM artifacts WHERE space_id = ? AND id = ?'),
  };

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
   * @param {object} [input.actorMeta]
   * @returns {{ artifact: object, created: boolean, sameName: Array<{ id: string, createdAt: string }> } | { error: object }}
   */
  function add({ spaceId, name, bytes, createdBy, taskId, as, actorMeta }) {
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
      if (created) {
        if (stmts.used.get(spaceId).used + bytes.length > spaceQuotaBytes()) {
          return fail('QUOTA_EXCEEDED', 'This space has no room for more artifacts. Delete the ones nothing uses.');
        }
        const id = crypto.randomUUID();
        stmts.insert.run({
          id, spaceId, name: clean, mime: type.mime, size: bytes.length, sha256, createdBy,
          createdAt: new Date().toISOString(), taskId: as === 'result' ? task.id : null, bytes,
        });
        row = stmts.get.get(spaceId, id);
        if (as === 'result') recordHistory(task.id, createdBy, 'artifact', null, clean, actorMeta);
      } else if (as === 'result' && row.task_id == null) {
        stmts.setResultOf.run(task.id, row.id);
        row = stmts.get.get(spaceId, row.id);
        recordHistory(task.id, createdBy, 'artifact', null, row.name, actorMeta);
      }
      if (as === 'source' && task.sourceArtifactId !== row.id) {
        setSource(spaceId, task, row.id, { actor: createdBy, actorMeta });
      }
      const sameName = created ? stmts.sameName.all(spaceId, clean, row.id).map((r) => ({ id: r.id, createdAt: r.created_at })) : [];
      return { artifact: rowToArtifact(row), created, sameName };
    })();
  }

  /** Say which artifact a task comes from, or none, and keep it in its history. Within a transaction. */
  function setSource(spaceId, task, artifactId, { actor, actorMeta } = {}) {
    const before = task.sourceArtifactId ? stmts.get.get(spaceId, task.sourceArtifactId)?.name ?? null : null;
    const after = artifactId ? stmts.get.get(spaceId, artifactId)?.name ?? null : null;
    stmts.setSource.run(artifactId ?? null, new Date().toISOString(), spaceId, task.id);
    recordHistory(task.id, actor, 'sourceArtifactId', before, after, actorMeta);
  }

  /** The tasks that came from an artifact, with how many are done. */
  function cardsFrom(spaceId, id) {
    const tasks = stmts.cardsFrom.all(spaceId, id).map((row) => ({
      id: row.id, key: row.space_key && row.number != null ? `${row.space_key}-${row.number}` : null,
      title: row.title, category: row.category, statusId: row.status_id,
    }));
    return { tasks, done: tasks.filter((t) => t.category === 'done').length, total: tasks.length };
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
    cardsFrom,
    remove,
    list: (spaceId, { taskId } = {}) => (taskId ? stmts.listOfTask.all(spaceId, taskId) : stmts.list.all(spaceId)).map(rowToArtifact),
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
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/?(p|div|section|article|header|footer|main|aside|nav|h[1-6]|ul|ol|table|tr|blockquote|pre|figure|figcaption|details|summary)\b[^>]*>/gi, '\n')
    .replace(/<\/(td|th)\s*>/gi, '\t')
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

module.exports = { MAX_BYTES, TYPES, addArtifactSchema, cleanName, createArtifacts, htmlToText, typeOfName };
