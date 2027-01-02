/**
 * Prism — the links that connect an agent. A person copies a line with one inside, and the
 * command in it (bin/join.js) changes the link for a key for each agent it finds.
 *
 * A link works once, for a while, and only its hash is kept. It gives what an agent token gives:
 * to act as its person, in the spaces and for the days they chose, and never above a member.
 *
 * A key made here counts once its agent has used it, which the command does at once. Until then
 * the one it takes the place of goes on working, so an answer that is lost leaves the agent as it
 * was; and one that nobody uses stops on its own (accounts.js).
 */

'use strict';

const crypto = require('crypto');
const { hashToken } = require('./accounts');
const { harnessLabel } = require('../utils/workerHarnesses');

const LINK_MINUTES = 30;
/** Links of one person that work at once. One more, and the oldest stops. */
const MAX_LINKS = 5;
/** How long what became of a link can still be asked. */
const KEEP_MS = 24 * 60 * 60 * 1000;

const AGENT_LINKS_SQL = `
  CREATE TABLE IF NOT EXISTS agent_links (
    id         TEXT PRIMARY KEY,
    code_hash  TEXT NOT NULL UNIQUE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    space_ids  TEXT,
    days       INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at    TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_agent_links_user ON agent_links(user_id);
`;

/**
 * @param {object} deps
 * @param {import('better-sqlite3').Database} deps.db
 * @param {ReturnType<import('./accounts').createAccounts>} deps.accounts
 */
function createAgentLinks({ db, accounts }) {
  const stmts = {
    insert:  db.prepare('INSERT INTO agent_links (id, code_hash, user_id, space_ids, days, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    find:    db.prepare('SELECT * FROM agent_links WHERE code_hash = ?'),
    get:     db.prepare('SELECT * FROM agent_links WHERE id = ? AND user_id = ?'),
    change:  db.prepare('UPDATE agent_links SET space_ids = ?, days = ? WHERE id = ? AND user_id = ? AND used_at IS NULL AND expires_at > ?'),
    use:     db.prepare('UPDATE agent_links SET used_at = ? WHERE id = ?'),
    drop:    db.prepare('DELETE FROM agent_links WHERE id = ?'),
    dropOld: db.prepare('DELETE FROM agent_links WHERE expires_at < ?'),
    dropExtra: db.prepare(`DELETE FROM agent_links WHERE id IN (
      SELECT id FROM agent_links WHERE user_id = ? AND used_at IS NULL ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ${MAX_LINKS})`),
    connected: db.prepare(`
      SELECT k.id, k.harness, k.folder, k.computer, k.last_used_at IS NOT NULL AS ready, t.id AS task_id, t.number, t.title, s.key AS space_key
      FROM api_tokens k LEFT JOIN task_claims c ON c.token_id = k.id LEFT JOIN tasks t ON t.id = c.task_id LEFT JOIN spaces s ON s.id = t.space_id
      WHERE k.link_id = ? GROUP BY k.id ORDER BY k.rowid`),
  };

  const toJson = (spaceIds) => (spaceIds ? JSON.stringify(spaceIds) : null);

  /** @returns {{ id: string, code: string, expiresAt: string }} The code, which is never shown again. */
  function create({ userId, spaceIds, days }) {
    const code = crypto.randomBytes(16).toString('base64url');
    const id = crypto.randomUUID();
    const now = Date.now();
    const expiresAt = new Date(now + LINK_MINUTES * 60_000).toISOString();
    db.transaction(() => {
      stmts.dropOld.run(new Date(now - KEEP_MS).toISOString());
      stmts.insert.run(id, hashToken(code), userId, toJson(spaceIds), days, new Date(now).toISOString(), expiresAt);
      stmts.dropExtra.run(userId);
    })();
    return { id, code, expiresAt };
  }

  /** What a link not used yet will give. The line already copied is the same. @returns {boolean} */
  const change = (id, userId, { spaceIds, days }) =>
    stmts.change.run(toJson(spaceIds), days, id, userId, new Date().toISOString()).changes > 0;

  /**
   * What its person waits to see: who got a key with it, whether they have used it (`ready`), and the
   * issue each has taken, if any.
   */
  function statusOf(id, userId) {
    const link = stmts.get.get(id, userId);
    if (!link) return null;
    return {
      id, used: link.used_at !== null, expired: Date.parse(link.expires_at) <= Date.now(),
      agents: stmts.connected.all(id).map(({ ready, task_id: taskId, number, title, space_key: spaceKey, ...agent }) => ({
        ...agent, ready: ready === 1, harnessLabel: harnessLabel(agent.harness),
        issue: taskId ? { id: taskId, key: `${spaceKey}-${number}`, title } : null,
      })),
    };
  }

  /** End a link and every key it gave, used or not. @returns {boolean} */
  const drop = (id, userId) => db.transaction(() => {
    if (!stmts.get.get(id, userId)) return false;
    for (const key of stmts.connected.all(id)) accounts.deleteApiToken(key.id, userId);
    return stmts.drop.run(id).changes > 0;
  })();

  /** The link of a code, with its person, or why it does not work. */
  function open(code) {
    const link = stmts.find.get(hashToken(code));
    const person = link && accounts.getUser(link.user_id);
    if (!person?.active || person.role === 'viewer') return { error: 'LINK_UNKNOWN' };
    if (link.used_at) return { error: 'LINK_USED' };
    if (Date.parse(link.expires_at) <= Date.now()) return { error: 'LINK_EXPIRED' };
    return { link, person };
  }

  /** Whose a link is. Looking does not use it. */
  function look(code) {
    const { error, person } = open(code);
    return error ? { error } : { person: person.name };
  }

  /**
   * Change a link for a key for each agent. All in one go: of two that come at once, one gets them.
   *
   * @param {string} code
   * @param {{ agents: Array<{ harness: string, folder: string, replaces?: string }>, computer: string }} who -
   *   `replaces` is the key the agent had, which it shows to have the new one take its place.
   * @returns {{ error: string }|{ agents: Array<{ harness: string, label: string, token: string }> }}
   */
  const use = (code, { agents, computer }) => db.transaction(() => {
    const { error, link, person } = open(code);
    if (error) return { error };
    stmts.use.run(new Date().toISOString(), link.id);
    return {
      agents: agents.map(({ harness, folder, replaces }) => {
        const made = accounts.createConnectedToken({
          userId: person.id, harness, folder, computer, replaces, linkId: link.id, days: link.days,
          spaceIds: link.space_ids ? JSON.parse(link.space_ids) : null,
        });
        return { harness, label: made.label, token: made.secret };
      }),
    };
  })();

  return { create, change, drop, statusOf, look, use };
}

module.exports = { AGENT_LINKS_SQL, createAgentLinks };
