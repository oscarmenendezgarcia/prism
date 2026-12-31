/**
 * Prism — what waits for someone, told on their iPhone while Prism is closed.
 *
 * It does not follow what happens to the issues: every few seconds it reads the bell of each person
 * (waits.js) and tells them what they have not seen. So a phone never says what the bell does not, and
 * what is answered before the next look is never told.
 *
 * A phone belongs to the session it was turned on from, and goes with it.
 *
 * The message is a declarative one (webkit.org/blog/16535), which the iPhone shows without a service
 * worker. Apple carries it, encrypted for that phone, and only Apple is called.
 *
 * The key a phone trusts is in a file of its own. A copy of the database comes without it, so a second
 * Prism opened from one tells nobody.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { callable, post } = require('../utils/webhookAddress');
const { areKeys, encrypt, newServerKey, publicKeyOf, signatureFor } = require('../utils/webPush');
const { short, sideName } = require('./waits');

const KEY_FILE = 'push-key';
const LOOK_EVERY_MS = 15_000;
const TIMEOUT_MS = 10_000;
/** For how long Apple keeps a message for a phone that is off. */
const KEPT_FOR_S = 24 * 60 * 60;
/** What Apple answers of a phone that is not there, or no longer. */
const GONE = new Set([400, 404, 410]);

function addPushSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS push_phones (
      session_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
      endpoint     TEXT NOT NULL UNIQUE,
      p256dh       TEXT NOT NULL,
      auth         TEXT NOT NULL,
      prism_url    TEXT NOT NULL,
      seen         TEXT NOT NULL
    );
  `);
}

/** @returns {string|null} Why this is not a phone to write to, as its browser gives it. */
function phoneProblem({ endpoint, keys }) {
  const { p256dh, auth } = keys ?? {};
  if (![endpoint, p256dh, auth].every((value) => typeof value === 'string')) return 'endpoint and keys are required, as the browser gives them.';
  if (!callable(endpoint).url?.host.endsWith('.push.apple.com')) return 'endpoint must be an address of Apple.';
  return areKeys({ p256dh, auth }) ? null : 'keys must be those the browser gives: p256dh and auth.';
}

/** Who, and what, as the bell says them. */
function wordsOf({ kind, title, text, from, member }) {
  if (kind === 'question') return { title: sideName(from), body: short(text) };
  if (kind === 'review') return { title: sideName(from), body: `To review: ${title}` };
  return { title: member.agent ? `${member.agent.name} has not picked it up` : sideName(from), body: title };
}

const waitKey = ({ id, questionId, since }) => `${questionId ?? id} ${since}`;
const keysOf = (waiting) => JSON.stringify(waiting.map(waitKey));

/**
 * @param {object} deps
 * @param {import('better-sqlite3').Database} deps.db
 * @param {string} deps.dataDir
 * @param {(person: { id: string, name: string }) => object[]} deps.bellOf - All that waits for them.
 */
function createPush({ db, dataDir, bellOf }) {
  const stmts = {
    // One phone for each session, and one session for each phone: the one before goes.
    put:     db.prepare('INSERT OR REPLACE INTO push_phones (session_hash, endpoint, p256dh, auth, prism_url, seen) VALUES (@sessionHash, @endpoint, @p256dh, @auth, @prismUrl, @seen)'),
    list:    db.prepare(`SELECT p.*, u.id, u.name FROM push_phones p JOIN sessions s ON s.token_hash = p.session_hash JOIN users u ON u.id = s.user_id
      WHERE s.expires_at > ?`),
    seen:    db.prepare('UPDATE push_phones SET seen = @seen WHERE session_hash = @session_hash AND endpoint = @endpoint'),
    drop:    db.prepare('DELETE FROM push_phones WHERE endpoint = ?'),
    dropAll: db.prepare('DELETE FROM push_phones'),
  };
  const stopping = new AbortController();
  let key;
  let timer;
  let failure;

  const send = ({ prism_url: prismUrl, endpoint, p256dh, auth }, issue) => post(endpoint, {
    headers: { Authorization: signatureFor(endpoint, key), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: KEPT_FOR_S, Urgency: 'high' },
    body: encrypt(JSON.stringify({ web_push: 8030, notification: { ...wordsOf(issue), navigate: `${prismUrl}/?issue=${issue.key}` } }), { p256dh, auth }),
    signal: AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), stopping.signal]),
  });

  /** One at a time, each kept as seen once Apple has it: what fails is told at the next look. */
  async function tell(phone) {
    const waiting = bellOf(phone);
    const before = new Set(JSON.parse(phone.seen));
    const isSeen = (issue) => before.has(waitKey(issue));
    const seen = waiting.filter(isSeen);
    for (const issue of waiting.filter((one) => !isSeen(one))) {
      const status = await send(phone, issue);
      if (GONE.has(status)) return stmts.drop.run(phone.endpoint);
      if (status !== 201) throw new Error(`Apple answered ${status}.`);
      seen.push(issue);
      // Signed out meanwhile, or of someone else by now.
      if (!stmts.seen.run({ ...phone, seen: keysOf(seen) }).changes) return;
    }
  }

  /** Tell each phone what is new in its bell. Fails with the first that could not be told, once all were tried. */
  async function look() {
    const told = await Promise.allSettled(stmts.list.all(new Date().toISOString()).map(tell));
    const failed = told.find(({ status }) => status === 'rejected');
    if (failed) throw failed.reason;
  }

  async function run() {
    try {
      await look();
      failure = null;
    } catch (err) {
      if (stopping.signal.aborted) return;
      // Said once, and not at every look while it lasts. By its code: the message may name an address, and Apple has many.
      const reason = err.code ?? err.message;
      if (reason !== failure) console.error('[push] A phone could not be told:', err);
      failure = reason;
    }
    if (!stopping.signal.aborted) timer = setTimeout(run, LOOK_EVERY_MS).unref();
  }

  return {
    /** What a browser subscribes with. */
    publicKey: () => publicKeyOf(key),
    /** The phone of a session. What waits by now is in the bell: it is told what comes later. */
    put({ sessionHash, person, prismUrl, endpoint, keys }) {
      stmts.put.run({ sessionHash, prismUrl, endpoint, p256dh: keys.p256dh, auth: keys.auth, seen: keysOf(bellOf(person)) });
    },
    look,
    start() {
      const file = path.join(dataDir, KEY_FILE);
      if (!fs.existsSync(file)) {
        // The phones there are, if any, trust the key of another server.
        stmts.dropAll.run();
        // Renamed once it is whole: half a key would be of no use, and never made again.
        fs.writeFileSync(`${file}.tmp`, newServerKey(), { mode: 0o600 });
        fs.renameSync(`${file}.tmp`, file);
      }
      key = fs.readFileSync(file, 'utf8');
      void run();
    },
    stop() { clearTimeout(timer); stopping.abort(); },
  };
}

module.exports = { addPushSchema, createPush, phoneProblem };
