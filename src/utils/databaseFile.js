'use strict';

/**
 * Prism — which file of the data directory holds the data.
 *
 * `prism.db` is the name of 1.x. Prism 2 neither converts it nor writes in it, whether a 1.x runs
 * on it or not: it has a file of its own, and starts from scratch next to the old one. The first
 * betas of 2.0 also used `prism.db`, so a database of theirs is opened where it is.
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

/**
 * The `user_version` of the first beta of 2.0, which tells its databases from those of 1.x: they have
 * none. It never changes, whatever SCHEMA_VERSION (services/store.js) comes to be.
 */
const FIRST_VERSION = 5;

/** Whether the first bytes of a database say that Prism 2 made it. */
function isOfPrism2(file) {
  // From the header, at byte 60: SQLite leaves side files next to even a closed database it only reads.
  const header = Buffer.alloc(100);
  const fd = fs.openSync(file, 'r');
  let size;
  try {
    size = fs.readSync(fd, header, 0, header.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  // It could be a broken one of ours: better not to start than to look empty.
  if (size > 0 && header.toString('latin1', 0, 16) !== 'SQLite format 3\0') throw new Error(`${file} is not a database, or is broken`);
  if (header.readInt32BE(60) >= FIRST_VERSION) return true;

  // A server that was killed, or that is running, may have it only in the log. Reading it leaves the
  // database and the log as they were: SQLite only touches the -shm, its index of the log.
  const log = fs.statSync(`${file}-wal`, { throwIfNoEntry: false });
  if (!log?.size) return false;
  const db = new Database(file, { readonly: true });
  try {
    return db.pragma('user_version', { simple: true }) >= FIRST_VERSION;
  } finally {
    db.close();
  }
}

/**
 * @param {string} dataDir
 * @returns {{ file: string, oldFile: string|null }} The database, which may not exist yet, and the
 *   one of 1.x that a new one leaves behind.
 */
function locateDatabase(dataDir) {
  const file = path.join(dataDir, 'prism-2.db');
  const oldFile = path.join(dataDir, 'prism.db');
  if (fs.existsSync(file) || !fs.existsSync(oldFile)) return { file, oldFile: null };
  return isOfPrism2(oldFile) ? { file: oldFile, oldFile: null } : { file, oldFile };
}

/** What whoever comes from 1.x has to read, in a line. */
const startsFromScratch = (oldFile) => `Prism 2 starts from scratch: it does not open the data of 1.x, which stays as it was in ${oldFile}`;

module.exports = { locateDatabase, startsFromScratch };
