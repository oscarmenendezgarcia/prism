/**
 * Prism — tells an agent that someone answered it: a question of its has its answer, or its work was
 * approved or sent back. Its member gives the address to call, one for each agent, and the key
 * whoever listens there asks for.
 *
 * The call only says what happened and where to look. What was written stays in Prism, where the
 * agent reads it with its own token (GET /waiting): the call may cross services of others.
 *
 * It never holds back an answer. The answer leaves a row in webhook_deliveries, in the same
 * transaction, and the call is made afterwards. When there is no good answer it is tried again, a
 * few times (RETRY_AFTER_MS), and then left: what it was about still waits in Prism, and its member
 * is told when the agent is late (waits.js). It is not made if by then the agent already picked it
 * up. Each has an id, the same in every try, for whoever listens to tell a repeated one.
 *
 * An agent is its member, its harness and its name (accounts.js), so its webhook outlives the key
 * it was set with, and goes with the last one. The key of the webhook is kept as it is, since it has to be sent, and
 * no route gives it back.
 */

'use strict';

const crypto = require('node:crypto');
const http = require('node:http');
const https = require('node:https');
const { callable } = require('../utils/webhookAddress');
const { keysOfAgent } = require('./accounts');

const TIMEOUT_MS = 10_000;
const RETRY_AFTER_MS = [30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000];
/** Calls at once, to all agents. */
const MAX_CALLS = 16;
/** Answers that ask to try later. Any other of 3xx or 4xx would be the same again. */
const TRY_LATER = new Set([408, 425, 429]);

function addWebhooksSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_webhooks (
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      harness    TEXT NOT NULL,
      label      TEXT NOT NULL,
      url        TEXT NOT NULL,
      key        TEXT NOT NULL,
      prism_url  TEXT NOT NULL,
      failed_at  TEXT,
      failure    TEXT,
      PRIMARY KEY (user_id, harness, label)
    );
    CREATE TABLE IF NOT EXISTS webhook_deliveries (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL,
      harness    TEXT NOT NULL,
      label      TEXT NOT NULL,
      task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL,
      by_name    TEXT NOT NULL,
      created_at TEXT NOT NULL,
      tries      INTEGER NOT NULL DEFAULT 0,
      next_at    TEXT NOT NULL,
      FOREIGN KEY (user_id, harness, label) REFERENCES agent_webhooks(user_id, harness, label) ON DELETE CASCADE
    );
  `);
}

/** What the agent reads of each kind, after who did it and the key of the issue. */
const TEXT = {
  answered: (by, key) => `${by} answered what you asked in ${key}. Read it in Prism (kanban_waiting_for_me) and go on.`,
  returned: (by, key) => `${by} sent back your work on ${key}. Read why in Prism (kanban_waiting_for_me), claim it and fix it.`,
  approved: (by, key) => `${by} approved your work on ${key}: it is done.`,
};

/** The key of a signature: as it is, or in base64 after «whsec_», as Standard Webhooks writes them. */
const signingKey = (key) => (key.startsWith('whsec_') ? Buffer.from(key.slice('whsec_'.length), 'base64') : key);

/**
 * The key goes as it is, for whoever only compares it, and as a signature (standardwebhooks.com),
 * for whoever checks that. The id, under the two names it is looked for.
 */
function headersOf({ id, key }, body) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto.createHmac('sha256', signingKey(key)).update(`${id}.${timestamp}.${body}`).digest('base64');
  return {
    'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'User-Agent': 'Prism',
    Authorization: `Bearer ${key}`, 'Idempotency-Key': id,
    'webhook-id': id, 'webhook-timestamp': timestamp, 'webhook-signature': `v1,${signature}`,
  };
}

/**
 * Make a call. Only the status of the answer is read, and a redirect is not followed.
 *
 * @param {AbortSignal} stop - When the server stops.
 * @returns {Promise<{ failure?: string, again?: boolean }>} Why it did not go well, and whether to try again.
 */
function call(delivery, body, timeoutMs, stop) {
  const { url, lookup, problem } = callable(delivery.url);
  if (problem) return Promise.resolve({ failure: problem });
  return new Promise((resolve) => {
    const { request } = url.protocol === 'https:' ? https : http;
    const req = request(url, { method: 'POST', headers: headersOf(delivery, body), lookup, agent: false, signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), stop]) }, (res) => {
      res.destroy();
      const { statusCode } = res;
      if (statusCode >= 200 && statusCode < 300) resolve({});
      else resolve({ failure: `It answered ${statusCode}.`, again: statusCode >= 500 || TRY_LATER.has(statusCode) });
    });
    req.on('error', (err) => {
      if (err.code === 'ADDRESS_REFUSED') resolve({ failure: err.message });
      else resolve({ failure: err.name === 'TimeoutError' || err.name === 'AbortError' ? `No answer in ${timeoutMs / 1000} seconds.` : `It could not be reached (${err.code ?? err.message}).`, again: true });
    });
    req.end(body);
  });
}

/**
 * @param {object} deps
 * @param {import('better-sqlite3').Database} deps.db
 * @param {number[]} [deps.retryAfterMs] - For tests.
 * @param {number} [deps.timeoutMs]
 */
function createWebhooks({ db, retryAfterMs = RETRY_AFTER_MS, timeoutMs = TIMEOUT_MS }) {
  const OF_AGENT = 'user_id = @userId AND harness = @harness AND label = @label';
  const KEYS = keysOfAgent({ member: 'd.user_id', harness: 'd.harness', label: "NULLIF(d.label, '')", space: 't.space_id' });
  const stmts = {
    get:    db.prepare(`SELECT url, failed_at, failure FROM agent_webhooks WHERE ${OF_AGENT}`),
    set:    db.prepare(`INSERT INTO agent_webhooks (user_id, harness, label, url, key, prism_url) VALUES (@userId, @harness, @label, @url, @key, @prismUrl)
      ON CONFLICT DO UPDATE SET url = excluded.url, key = excluded.key, prism_url = excluded.prism_url, failed_at = NULL, failure = NULL`),
    drop:   db.prepare(`DELETE FROM agent_webhooks WHERE ${OF_AGENT}`),
    dropKeyless: db.prepare(`DELETE FROM agent_webhooks AS w WHERE NOT EXISTS (SELECT 1 FROM api_tokens k
      WHERE k.kind = 'agent' AND k.user_id = w.user_id AND k.harness = w.harness AND k.label IS NULLIF(w.label, ''))`),
    result: db.prepare(`UPDATE agent_webhooks SET failed_at = @failedAt, failure = @failure WHERE ${OF_AGENT} AND url = @url`),
    add:    db.prepare(`INSERT INTO webhook_deliveries (id, user_id, harness, label, task_id, kind, by_name, created_at, next_at)
      SELECT @id, user_id, harness, label, @taskId, @kind, @by, @at, @at FROM agent_webhooks WHERE ${OF_AGENT}`),
    // Out of date: the agent picked it up, or can no longer see the issue.
    dropStale: db.prepare(`DELETE FROM webhook_deliveries WHERE id IN (
      SELECT d.id FROM webhook_deliveries d JOIN tasks t ON t.id = d.task_id
      WHERE NOT EXISTS (${KEYS}) OR CASE d.kind WHEN 'approved' THEN t.column != 'done'
        ELSE NOT EXISTS (SELECT 1 FROM task_waits tw WHERE tw.task_id = d.task_id AND tw.kind = d.kind AND tw.created_at = d.created_at) END)`),
    due:    db.prepare(`SELECT d.*, w.url, w.key, w.prism_url, t.number, t.space_id, s.name AS space_name, s.key AS space_key
      FROM webhook_deliveries d JOIN agent_webhooks w USING (user_id, harness, label) JOIN tasks t ON t.id = d.task_id JOIN spaces s ON s.id = t.space_id
      WHERE d.next_at <= ? ORDER BY d.next_at, d.rowid`),
    next:   db.prepare('SELECT MIN(next_at) AS at FROM webhook_deliveries WHERE next_at > ?'),
    tried:  db.prepare('UPDATE webhook_deliveries SET tries = tries + 1, next_at = ? WHERE id = ?'),
    wait:   db.prepare('UPDATE webhook_deliveries SET next_at = ? WHERE id = ?'),
    done:   db.prepare('DELETE FROM webhook_deliveries WHERE id = ?'),
  };
  /** The agents being called now: one call at a time to each, so a slow one only delays its own. */
  const calling = new Set();
  let timer = null;
  let closed = false;
  const stopping = new AbortController();

  const agentKey = (userId, { harness, label }) => ({ userId, harness, label: label ?? '' });

  function bodyOf({ kind, by_name: by, created_at: at, space_id: spaceId, space_name: spaceName, prism_url: prismUrl, task_id: id, ...delivery }) {
    const key = `${delivery.space_key}-${delivery.number}`;
    return JSON.stringify({
      source: 'prism', type: `issue.${kind}`, timestamp: at, text: TEXT[kind](by, key),
      url: `${prismUrl}/?issue=${key}`, issue: { id, key }, space: { id: spaceId, name: spaceName },
    });
  }

  async function send(delivery) {
    const { id, tries } = delivery;
    const wait = retryAfterMs[tries];
    const inMs = (ms) => new Date(Date.now() + ms).toISOString();
    // Before the call: if the server stops in the middle, this try counts and the next one waits.
    stmts.tried.run(inMs((wait ?? 0) + timeoutMs), id);
    const { failure = null, again = false } = await call(delivery, bodyOf(delivery), timeoutMs, stopping.signal);
    if (closed) return;
    const failedAt = failure && new Date().toISOString();
    stmts.result.run({ ...agentKey(delivery.user_id, delivery), url: delivery.url, failure, failedAt });
    if (again && wait !== undefined) stmts.wait.run(inMs(wait), id);
    else stmts.done.run(id);
  }

  /** Make the calls that are due, and come back for the next ones. */
  function work() {
    if (closed) return;
    clearTimeout(timer);
    stmts.dropStale.run();
    const now = new Date().toISOString();
    for (const delivery of stmts.due.all(now)) {
      if (calling.size >= MAX_CALLS) break;
      const agent = JSON.stringify(agentKey(delivery.user_id, delivery));
      if (calling.has(agent)) continue;
      calling.add(agent);
      send(delivery)
        .catch((err) => console.error('[webhooks] A call could not be made:', err))
        .finally(() => { calling.delete(agent); work(); });
    }
    const { at } = stmts.next.get(now);
    if (at) timer = setTimeout(work, Math.max(0, Date.parse(at) - Date.now()) + 1).unref();
  }

  return {
    /** The webhook of an agent, without its key: `{ url, failure }`, where failure is of its last call. */
    of(userId, agent) {
      const row = stmts.get.get(agentKey(userId, agent));
      return row ? { url: row.url, failure: row.failure && { message: row.failure, at: row.failed_at } } : null;
    },
    /** @param {{ url: string, key: string, prismUrl: string }} webhook - prismUrl, where the agent finds this Prism. */
    set(userId, agent, webhook) { stmts.set.run({ ...agentKey(userId, agent), ...webhook }); },
    drop: (userId, agent) => stmts.drop.run(agentKey(userId, agent)).changes > 0,
    dropKeyless: () => { stmts.dropKeyless.run(); },
    /**
     * Someone answered an agent. For whoever writes the answer, within its transaction.
     *
     * @param {string} taskId
     * @param {{ kind: 'answered'|'returned'|'approved', to: object, by: string, at?: string }} event - to, as a side of a wait (waits.js).
     */
    tell(taskId, { kind, to, by, at = new Date().toISOString() }) {
      if (!to.agent) return;
      const { changes } = stmts.add.run({ ...agentKey(to.id, to.agent), id: crypto.randomUUID(), taskId, kind, by: by ?? 'Someone', at });
      if (changes > 0) setImmediate(work);
    },
    /** Make the calls the last server left. An older version deletes the keys of an agent and not its webhook. */
    start() { stmts.dropKeyless.run(); work(); },
    stop() { closed = true; clearTimeout(timer); stopping.abort(); },
  };
}

module.exports = { addWebhooksSchema, createWebhooks };
