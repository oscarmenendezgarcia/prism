/**
 * Prism — the wave of a sound, or of a video that has it: how loud it is all along, and how long.
 *
 * The server cannot open a sound, so a browser listens to it, as one takes the picture of a video
 * (services/artifactPictures.js): the one that uploads it, or the first that opens it when an agent
 * did. It is given once, and goes away with its artifact.
 */

'use strict';

/** What a browser gives: one level for each part of the sound, from 0 to 255. */
const WAVE_LEVELS = 1000;
/** Those of a list or a card, where it is small. */
const SMALL_LEVELS = 64;
const WITH_WAVE = ['audio', 'video'];
/** It is given once and stays: one that says it lasts a century would too. */
const SECONDS_MAX = 24 * 60 * 60;

const WAVES_SQL = `
CREATE TABLE IF NOT EXISTS artifact_waves (
  artifact_id TEXT PRIMARY KEY REFERENCES artifacts(id) ON DELETE CASCADE,
  seconds     REAL NOT NULL,
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  small       BLOB NOT NULL,
  levels      BLOB NOT NULL
);
`;

/** What a list says of the wave `table`, for a query that joins it. */
const waveColumns = (table) => `${table}.seconds AS ${table}_seconds, ${table}.small AS ${table}_small`;

/** @returns {{ seconds: number, levels: string }|null} levels: in base64, a byte each. */
function waveOf(row, table) {
  if (row[`${table}_small`] == null) return null;
  return { seconds: row[`${table}_seconds`], levels: row[`${table}_small`].toString('base64') };
}

/** The wave a card has on top: of the sounds its task made, the newest, as it is now. */
const CARD_WAVE_COLUMNS = `card_wave.artifact_id AS card_wave_id, ${waveColumns('card_wave')}`;
const CARD_WAVE_JOIN = `LEFT JOIN artifact_waves card_wave ON card_wave.artifact_id = (
  SELECT w.artifact_id FROM artifacts made
    JOIN artifacts last ON last.doc_id = made.doc_id AND last.version = (SELECT MAX(version) FROM artifacts WHERE doc_id = made.doc_id)
    JOIN artifact_waves w ON w.artifact_id = last.id
  WHERE made.task_id = t.id AND last.mime LIKE 'audio/%' ORDER BY made.created_at DESC, made.rowid DESC LIMIT 1)`;

/** @returns {{ artifactId: string, seconds: number, levels: string }|null} */
const cardWaveOf = (row) => (row.card_wave_id == null ? null : { artifactId: row.card_wave_id, ...waveOf(row, 'card_wave') });

/** Fewer levels, each as strong as those it stands for. */
function fewer(levels, count) {
  return Buffer.from(Array.from({ length: count }, (_, i) => {
    const under = levels.subarray(Math.floor((i / count) * levels.length), Math.floor(((i + 1) / count) * levels.length));
    return Math.round(Math.sqrt(under.reduce((sum, level) => sum + level * level, 0) / under.length));
  }));
}

const fail = (code, message) => ({ error: { code, message } });

/** @param {import('better-sqlite3').Database} db */
function createArtifactWaves(db) {
  const stmts = {
    keep: db.prepare(`INSERT OR IGNORE INTO artifact_waves (artifact_id, seconds, created_by, created_at, small, levels)
      VALUES (@id, @seconds, @createdBy, @createdAt, @small, @levels)`),
    read: db.prepare('SELECT seconds, levels FROM artifact_waves WHERE artifact_id = ?'),
  };
  return {
    /**
     * Keep the wave of an artifact that has none.
     *
     * @param {{ id: string, view: string }} artifact
     * @param {{ bytes: Buffer, seconds: number|null, createdBy: string }} input
     * @returns {{ created: boolean }|{ error: object }} created: false when it had one, which stays.
     */
    keep({ id, view }, { bytes, seconds, createdBy }) {
      if (!WITH_WAVE.includes(view)) return fail('VALIDATION_ERROR', 'Only a sound or a video has a wave.');
      if (bytes.length !== WAVE_LEVELS) return fail('VALIDATION_ERROR', `A wave has ${WAVE_LEVELS} levels, a byte each.`);
      if (!(seconds > 0 && seconds <= SECONDS_MAX)) return fail('VALIDATION_ERROR', 'Say how long it lasts: a number of seconds, a day at most.');
      const { changes } = stmts.keep.run({ id, seconds, createdBy, createdAt: new Date().toISOString(), small: fewer(bytes, SMALL_LEVELS), levels: bytes });
      return { created: changes > 0 };
    },
    /** All its levels, for the page of the artifact. */
    read({ id }) {
      const row = stmts.read.get(id);
      return row ? { seconds: row.seconds, levels: row.levels.toString('base64') } : null;
    },
  };
}

module.exports = { CARD_WAVE_COLUMNS, CARD_WAVE_JOIN, WAVES_SQL, WAVE_LEVELS, cardWaveOf, createArtifactWaves, waveColumns, waveOf };
