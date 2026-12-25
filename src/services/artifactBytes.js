/**
 * Prism — where the bytes of the artifacts are: in the database, as everything else.
 *
 * Those of up to 5 MB go in the row of the artifact. Larger ones, which only a video can be, go
 * in pieces in a table of their own: SQLite hands over a whole BLOB to give any part of it, and
 * one of 200 MB takes down a server with 512 MB of memory. In pieces, an upload or a reading
 * holds one of them at a time, however large the artifact is and however many there are.
 */

'use strict';

const crypto = require('crypto');
const { setImmediate: nextTurn } = require('timers/promises');

const IN_ROW_MAX_BYTES = 5 * 1024 * 1024;
const PIECE_BYTES = 256 * 1024;

// Each piece says where it starts, so nothing depends on how long they are. They come before
// their artifact, which is only one once it has all arrived: a trigger, and not a foreign key,
// takes them away with it.
const PIECES_SQL = `
CREATE TABLE IF NOT EXISTS artifact_pieces (
  artifact_id TEXT NOT NULL,
  start       INTEGER NOT NULL,
  bytes       BLOB NOT NULL,
  PRIMARY KEY (artifact_id, start)
);
CREATE TRIGGER IF NOT EXISTS artifact_pieces_go AFTER DELETE ON artifacts BEGIN
  DELETE FROM artifact_pieces WHERE artifact_id = OLD.id;
END;
`;

/** @param {import('better-sqlite3').Database} db */
function createArtifactBytes(db) {
  const stmts = {
    inRow: db.prepare('SELECT bytes FROM artifacts WHERE id = ?'),
    addPiece: db.prepare('INSERT INTO artifact_pieces (artifact_id, start, bytes) VALUES (?, ?, ?)'),
    pieceAt: db.prepare('SELECT start, bytes FROM artifact_pieces WHERE artifact_id = ? AND start <= ? ORDER BY start DESC LIMIT 1'),
    dropPieces: db.prepare('DELETE FROM artifact_pieces WHERE artifact_id = ? AND NOT EXISTS (SELECT 1 FROM artifacts WHERE id = artifact_id)'),
    dropUnfinished: db.prepare('DELETE FROM artifact_pieces WHERE artifact_id NOT IN (SELECT id FROM artifacts)'),
  };

  const whole = (id) => stmts.inRow.get(id)?.bytes ?? Buffer.alloc(0);

  /** What is kept in pieces, from one byte to another, both included: as many parts as pieces it is in. */
  function* parts(id, from, to) {
    for (let at = from; at <= to;) {
      const piece = stmts.pieceAt.get(id, at);
      const part = piece?.bytes.subarray(at - piece.start, to + 1 - piece.start);
      if (!part?.length) throw new Error(`Artifact '${id}' has no byte ${at}: it was deleted while it was being read.`);
      yield part;
      at += part.length;
    }
  }

  return {
    /** An artifact of up to IN_ROW_MAX_BYTES, whole. */
    whole,

    /** The bytes of an artifact from one to another, both included, letting other requests in between pieces. */
    async* read(id, from, to) {
      const inRow = whole(id);
      if (inRow.length > 0) {
        yield inRow.subarray(from, to + 1);
        return;
      }
      for (const part of parts(id, from, to)) {
        yield part;
        await nextTurn();
      }
    },

    /** The bytes of an artifact to be, as they arrive. Until it is one, `discard` leaves nothing of them. */
    receive() {
      const id = crypto.randomUUID();
      const hash = crypto.createHash('sha256');
      let held = [];
      let heldBytes = 0;
      let size = 0;

      const putAway = () => {
        if (heldBytes === 0) return;
        stmts.addPiece.run(id, size - heldBytes, Buffer.concat(held));
        held = [];
        heldBytes = 0;
      };

      return {
        id,
        get size() { return size; },
        write(chunk) {
          hash.update(chunk);
          held.push(chunk);
          heldBytes += chunk.length;
          size += chunk.length;
          if (heldBytes >= PIECE_BYTES) putAway();
        },
        sha256: () => hash.digest('hex'),
        /** Some of what has arrived: less than `length` at its end. */
        readAt(from, length) {
          putAway();
          return Buffer.concat([...parts(id, from, Math.min(from + length, size) - 1)]);
        },
        /** What the row of the artifact holds of it: all, or nothing when it stays in pieces. */
        forRow() {
          putAway();
          if (size > IN_ROW_MAX_BYTES) return Buffer.alloc(0);
          const bytes = Buffer.concat([...parts(id, 0, size - 1)]);
          stmts.dropPieces.run(id);
          return bytes;
        },
        discard: () => { stmts.dropPieces.run(id); },
      };
    },

    /** Forget the uploads a server that stopped had halfway. Not while one may be receiving them. */
    dropUnfinished: () => { stmts.dropUnfinished.run(); },
  };
}

module.exports = { IN_ROW_MAX_BYTES, PIECES_SQL, createArtifactBytes };
