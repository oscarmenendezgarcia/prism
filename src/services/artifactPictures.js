/**
 * Prism — the picture a video is known by in a list or on a card: a frame of it, with how long it
 * lasts.
 *
 * The server cannot open a video, so a browser takes the frame: the one that uploads it, or the
 * first that has it open when an agent did. A video has one picture and keeps it, as it keeps its
 * bytes: nobody can put another in its place, and a new version has its own. It goes away with it.
 */

'use strict';

const { jpegSize } = require('../utils/jpegSize');

const KB = 1024;
/** The browser makes them of 640 pixels at most, which are some 60 KB. */
const PICTURE_MAX_BYTES = 200 * KB;
const PICTURE_MAX_SIDE = 1280;
const PICTURE_MIME = 'image/jpeg';

const PICTURES_SQL = `
CREATE TABLE IF NOT EXISTS artifact_pictures (
  artifact_id TEXT PRIMARY KEY REFERENCES artifacts(id) ON DELETE CASCADE,
  width       INTEGER NOT NULL,
  height      INTEGER NOT NULL,
  seconds     REAL,
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  bytes       BLOB NOT NULL
);
`;

/** What is said of the picture `table`, for a query that joins it. */
const pictureColumns = (table) => `${table}.width AS ${table}_width, ${table}.height AS ${table}_height, ${table}.seconds AS ${table}_seconds`;

/** @returns {{ width: number, height: number, seconds: number|null }|null} */
function pictureOf(row, table) {
  if (row[`${table}_width`] == null) return null;
  return { width: row[`${table}_width`], height: row[`${table}_height`], seconds: row[`${table}_seconds`] };
}

/**
 * The picture a card has on top: of the videos its task made, each as it is now, a wide one if there
 * is any, which fits without a cut, and then the newest.
 */
const COVER_COLUMNS = `cover.artifact_id AS cover_id, ${pictureColumns('cover')}`;
const COVER_JOIN = `LEFT JOIN artifact_pictures cover ON cover.artifact_id = (
  SELECT p.artifact_id FROM artifacts made
    JOIN artifacts last ON last.doc_id = made.doc_id AND last.version = (SELECT MAX(version) FROM artifacts WHERE doc_id = made.doc_id)
    JOIN artifact_pictures p ON p.artifact_id = last.id
  WHERE made.task_id = t.id ORDER BY p.width > p.height DESC, made.created_at DESC, made.rowid DESC LIMIT 1)`;

/** @returns {{ artifactId: string, width: number, height: number, seconds: number|null }|null} */
const coverOf = (row) => (row.cover_id == null ? null : { artifactId: row.cover_id, ...pictureOf(row, 'cover') });

const fail = (code, message) => ({ error: { code, message } });

/** @param {import('better-sqlite3').Database} db */
function createArtifactPictures(db) {
  const stmts = {
    keep: db.prepare(`INSERT OR IGNORE INTO artifact_pictures (artifact_id, width, height, seconds, created_by, created_at, bytes)
      VALUES (@id, @width, @height, @seconds, @createdBy, @createdAt, @bytes)`),
    bytes: db.prepare('SELECT bytes FROM artifact_pictures WHERE artifact_id = ?').pluck(),
  };
  return {
    /**
     * Keep the picture of a video that has none.
     *
     * @param {{ id: string, view: string }} artifact
     * @param {{ bytes: Buffer, seconds: number|null, createdBy: string }} input - seconds: how long the video is, when it says so.
     * @returns {{ created: boolean }|{ error: object }} created: false when it had one, which stays.
     */
    keep({ id, view }, { bytes, seconds, createdBy }) {
      if (view !== 'video') return fail('VALIDATION_ERROR', 'Only a video has a picture apart.');
      const size = jpegSize(bytes);
      if (!size) return fail('UNSUPPORTED_TYPE', 'The picture of a video has to be a JPEG.');
      const { width, height } = size;
      if (Math.min(width, height) < 1 || Math.max(width, height) > PICTURE_MAX_SIDE) {
        return fail('VALIDATION_ERROR', `The picture of a video can be ${PICTURE_MAX_SIDE} pixels wide and tall at most.`);
      }
      if (seconds !== null && !(Number.isFinite(seconds) && seconds > 0)) return fail('VALIDATION_ERROR', 'How long the video lasts has to be a number of seconds.');
      const { changes } = stmts.keep.run({ id, width, height, seconds, createdBy, createdAt: new Date().toISOString(), bytes });
      return { created: changes > 0 };
    },
    /** @returns {Buffer|undefined} */
    read: ({ id }) => stmts.bytes.get(id),
  };
}

module.exports = { COVER_COLUMNS, COVER_JOIN, PICTURES_SQL, PICTURE_MAX_BYTES, PICTURE_MIME, coverOf, createArtifactPictures, pictureColumns, pictureOf };
