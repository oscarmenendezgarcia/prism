/**
 * Prism — people: accounts, sessions, and the links that invite someone or reset a password.
 *
 * Passwords are kept as scrypt hashes. Session tokens and links are long random values, so a
 * SHA-256 of them is enough: a copy of the database gives no way in.
 */

'use strict';

const crypto = require('crypto');
const { promisify } = require('util');
const { isReservedName, AGENT_DISPLAY_NAMES } = require('../utils/agents');
const { harnessLabel } = require('../utils/workerHarnesses');

const scrypt = promisify(crypto.scrypt);

const ROLES = ['admin', 'member', 'viewer'];
const SESSION_DAYS = 30;
const INVITE_DAYS = 7;
const RESET_DAYS = 1;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A session used within this time is not written again: every request would be a write. */
const SESSION_TOUCH_MS = 60 * 60 * 1000;

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 32;

const ACCOUNTS_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('admin', 'member', 'viewer')),
    active        INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL,
    last_seen_at  TEXT
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    used_at    TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS account_links (
    id         TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    kind       TEXT NOT NULL CHECK (kind IN ('invite', 'reset')),
    email      TEXT NOT NULL,
    role       TEXT,
    user_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
    created_by TEXT NOT NULL,
    created_by_id TEXT,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
`;

const API_TOKENS_SQL = `
  CREATE TABLE IF NOT EXISTS api_tokens (
    id           TEXT PRIMARY KEY,
    token_hash   TEXT NOT NULL UNIQUE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    access       TEXT NOT NULL CHECK (access IN ('full', 'read')),
    created_at   TEXT NOT NULL,
    last_used_at TEXT,
    expires_at   TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id);

  CREATE TABLE IF NOT EXISTS run_tokens (
    run_id        TEXT PRIMARY KEY,
    token_hash    TEXT NOT NULL UNIQUE,
    space_id      TEXT NOT NULL,
    task_id       TEXT NOT NULL,
    task_key      TEXT,
    agent         TEXT NOT NULL,
    started_by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at    TEXT NOT NULL
  );
`;

/**
 * SQL: the keys of an agent that reach a space, none if it cannot come back. An agent is its
 * member, its harness and the name its key was given, so another key like it is the same agent.
 *
 * @param {{ member: string, harness: string, label: string, space: string }} agent - Each an expression.
 */
const keysOfAgent = ({ member, harness, label, space }) => `SELECT k.id FROM api_tokens k JOIN users ku ON ku.id = k.user_id
  WHERE k.kind = 'agent' AND k.user_id = ${member} AND k.harness = ${harness} AND k.label IS ${label}
    AND (k.expires_at IS NULL OR k.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    AND (k.space_ids IS NULL OR ${space} IN (SELECT value FROM json_each(k.space_ids)))
    AND ku.active = 1 AND ku.role != 'viewer'
    AND (k.link_id IS NULL OR k.last_used_at IS NOT NULL)`;

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');
/** Tells them apart from a password at a glance, and lets secret scanners find them. */
const API_TOKEN_PREFIX = 'prism_';
/** Longer than an agent is allowed to run. */
const RUN_TOKEN_HOURS = 2;
/** How long a key made by a link waits for its agent to use it. The command that asks for it does at once. */
const UNUSED_KEY_MS = 10 * 60 * 1000;
const LABEL_MAX = 50;
const inDays = (days) => new Date(Date.now() + days * DAY_MS).toISOString();

/** @param {string} password */
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

/**
 * @param {string} password
 * @param {string} stored
 * @returns {Promise<boolean>}
 */
async function verifyPassword(password, stored) {
  const [scheme, N, r, p, salt, key] = stored.split('$');
  if (scheme !== 'scrypt') return false;
  const expected = Buffer.from(key, 'base64url');
  const actual = await scrypt(password, Buffer.from(salt, 'base64url'), expected.length, {
    N: Number(N), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem,
  });
  return crypto.timingSafeEqual(actual, expected);
}

/** Checked against when the email is unknown, so that the answer takes as long either way. */
const NOBODY_HASH = hashPassword(newToken());

const normalizeEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');

const publicUser = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  active: row.active === 1,
  createdAt: row.created_at,
  lastSeenAt: row.last_seen_at,
});

/**
 * @param {import('better-sqlite3').Database} db
 * @param {object} [on]
 * @param {() => void} [on.onKeysDeleted] - Called after deleting keys, to end what only they could go on with.
 * @param {(agent: { userId: string, harness: string, from: string|null, to: string }) => void} [on.onAgentRenamed]
 */
function createAccounts(db, { onKeysDeleted = () => {}, onAgentRenamed = () => {} } = {}) {
  const stmts = {
    countUsers:   db.prepare('SELECT COUNT(*) AS n FROM users'),
    listUsers:    db.prepare('SELECT * FROM users ORDER BY active DESC, name COLLATE NOCASE'),
    getUser:      db.prepare('SELECT * FROM users WHERE id = ?'),
    getByEmail:   db.prepare('SELECT * FROM users WHERE email = ?'),
    insertUser:   db.prepare(`INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)`),
    setPassword:  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
    setRole:      db.prepare('UPDATE users SET role = ? WHERE id = ?'),
    setActive:    db.prepare('UPDATE users SET active = ? WHERE id = ?'),
    countAdmins:  db.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1`),
    dropUserLinks: db.prepare('DELETE FROM account_links WHERE user_id = ?'),
    insertToken:  db.prepare(`
      INSERT INTO api_tokens (id, token_hash, user_id, name, access, created_at, expires_at, kind, harness, label, space_ids, link_id, folder, computer, replaces)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    // Not one of a link that its agent has not used yet: nobody is connected with it.
    listTokens:   db.prepare('SELECT * FROM api_tokens WHERE user_id = ? AND (link_id IS NULL OR last_used_at IS NOT NULL) ORDER BY created_at DESC'),
    dropUnused:   db.prepare('DELETE FROM api_tokens WHERE link_id IS NOT NULL AND last_used_at IS NULL AND created_at < ?'),
    getAgent:     db.prepare("SELECT * FROM api_tokens WHERE id = ? AND user_id = ? AND kind = 'agent'"),
    hasAgent:     db.prepare("SELECT 1 FROM api_tokens WHERE kind = 'agent' AND user_id = ? AND harness = ? AND label = ?"),
    renameAgent:  db.prepare("UPDATE api_tokens SET label = @to, name = @to WHERE kind = 'agent' AND user_id = @userId AND harness = @harness AND label IS @from"),
    findToken:    db.prepare('SELECT * FROM api_tokens WHERE token_hash = ?'),
    touchToken:   db.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?'),
    setLabel:     db.prepare('UPDATE api_tokens SET label = @label, name = @label WHERE id = @id'),
    // With it, the one that was to take its place and nobody has used.
    dropToken:    db.prepare('DELETE FROM api_tokens WHERE user_id = @userId AND (id = @id OR (replaces = @id AND last_used_at IS NULL))'),
    dropTokens:   db.prepare('DELETE FROM api_tokens WHERE user_id = ?'),
    // What the agent has does not depend on the key it took it with.
    passOnClaims: db.prepare(`UPDATE task_claims AS c SET token_id = COALESCE((
        ${keysOfAgent({ member: 'c.member_id', harness: 'c.harness', label: 'c.label', space: 'c.space_id' })}
        AND k.id != @id ORDER BY k.created_at DESC LIMIT 1), token_id)
      WHERE token_id = (SELECT id FROM api_tokens WHERE id = @id AND user_id = @userId)`),
    insertRunToken: db.prepare(`
      INSERT OR REPLACE INTO run_tokens (run_id, token_hash, space_id, task_id, task_key, agent, started_by_id, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    findRunToken: db.prepare('SELECT * FROM run_tokens WHERE token_hash = ?'),
    dropRunToken: db.prepare('DELETE FROM run_tokens WHERE run_id = ?'),
    dropRunTokensOf: db.prepare('DELETE FROM run_tokens WHERE started_by_id = ?'),
    dropAgentLinks: db.prepare('DELETE FROM agent_links WHERE user_id = ?'),
    dropLinksMadeBy: db.prepare('DELETE FROM account_links WHERE created_by_id = ?'),
    listNames:    db.prepare('SELECT name FROM users'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, used_at, expires_at) VALUES (?, ?, ?, ?, ?)'),
    findSession:  db.prepare(`
      SELECT s.used_at, s.expires_at, u.*
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`),
    touchSession: db.prepare('UPDATE sessions SET used_at = ?, expires_at = ? WHERE token_hash = ?'),
    touchUser:    db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?'),
    dropSession:  db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    dropSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    dropExpired:  db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    insertLink:   db.prepare(`
      INSERT INTO account_links (id, token_hash, kind, email, role, user_id, created_by, created_by_id, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    findLink:     db.prepare('SELECT * FROM account_links WHERE token_hash = ?'),
    listInvites:  db.prepare(`SELECT * FROM account_links WHERE kind = 'invite' AND expires_at > ? ORDER BY created_at DESC`),
    dropLink:     db.prepare('DELETE FROM account_links WHERE id = ?'),
    dropInvite:   db.prepare(`DELETE FROM account_links WHERE id = ? AND kind = 'invite'`),
    dropLinksFor: db.prepare('DELETE FROM account_links WHERE kind = ? AND email = ?'),
  };

  const hasUsers = () => stmts.countUsers.get().n > 0;

  function insertUser({ email, name, passwordHash, role }) {
    const id = crypto.randomUUID();
    stmts.insertUser.run(id, email, name, passwordHash, role, new Date().toISOString());
    return stmts.getUser.get(id);
  }

  /** @returns {object|null} The new admin, or null if someone got there first. */
  async function createFirstAdmin({ email, name, password }) {
    const passwordHash = await hashPassword(password);
    return db.transaction(() => {
      if (hasUsers()) return null;
      return publicUser(insertUser({ email: normalizeEmail(email), name, passwordHash, role: 'admin' }));
    })();
  }

  /**
   * Sign in. The account is read again after the slow part, in one go with making the session,
   * so that a reset or a deactivation in between is not outlived by a session.
   *
   * @returns {Promise<{ user: object, token: string }|null>} Null if these are not right.
   */
  async function signIn(email, password) {
    const normalized = normalizeEmail(email);
    const row = stmts.getByEmail.get(normalized);
    const matches = await verifyPassword(password, row?.password_hash ?? await NOBODY_HASH);
    if (!row || !matches) return null;
    const current = stmts.getByEmail.get(normalized);
    if (current?.id !== row.id || current.password_hash !== row.password_hash || current.active !== 1) return null;
    return { user: publicUser(current), token: createSession(current.id).token };
  }

  /** @returns {{ token: string, expiresAt: string }} */
  function createSession(userId) {
    const now = new Date().toISOString();
    stmts.dropExpired.run(now);
    const token = newToken();
    const expiresAt = inDays(SESSION_DAYS);
    stmts.insertSession.run(hashToken(token), userId, now, now, expiresAt);
    stmts.touchUser.run(now, userId);
    return { token, expiresAt };
  }

  /** @returns {{ user: object, renewed: boolean }|null} Who holds this session. One in use is renewed. */
  function sessionFor(token) {
    const tokenHash = hashToken(token);
    const row = stmts.findSession.get(tokenHash);
    if (!row || row.active !== 1) return null;
    const now = Date.now();
    if (Date.parse(row.expires_at) <= now) {
      stmts.dropSession.run(tokenHash);
      return null;
    }
    const renewed = now - Date.parse(row.used_at) > SESSION_TOUCH_MS;
    if (renewed) {
      const iso = new Date(now).toISOString();
      stmts.touchSession.run(iso, inDays(SESSION_DAYS), tokenHash);
      stmts.touchUser.run(iso, row.id);
    }
    return { user: publicUser(row), renewed };
  }

  const endSession = (token) => stmts.dropSession.run(hashToken(token));

  function createLink(kind, { email, role = null, userId = null, createdBy, createdById = null, days }) {
    const token = newToken();
    const id = crypto.randomUUID();
    const expiresAt = inDays(days);
    stmts.dropLinksFor.run(kind, email);
    stmts.insertLink.run(id, hashToken(token), kind, email, role, userId, createdBy, createdById, new Date().toISOString(), expiresAt);
    return { id, token, email, role, expiresAt };
  }

  /** A new invite takes the place of an earlier one for the same email. */
  function createInvite({ email, role, createdBy, createdById }) {
    return createLink('invite', { email: normalizeEmail(email), role, createdBy, createdById, days: INVITE_DAYS });
  }

  /** @returns {object|null} The link, or null if there is no such active user. */
  function createResetLink({ userId, createdBy, createdById }) {
    const user = stmts.getUser.get(userId);
    if (!user || user.active !== 1) return null;
    return createLink('reset', { email: user.email, userId, createdBy, createdById, days: RESET_DAYS });
  }

  function validLink(token) {
    const link = stmts.findLink.get(hashToken(token));
    if (!link || Date.parse(link.expires_at) <= Date.now()) return null;
    if (link.kind === 'reset' && stmts.getUser.get(link.user_id)?.active !== 1) return null;
    return link;
  }

  /** What the page of a link needs to show. */
  function describeLink(token) {
    const link = validLink(token);
    return link && { kind: link.kind, email: link.email, role: link.role, createdBy: link.created_by };
  }

  /**
   * Use a link: an invite makes the account, a reset changes the password and ends every session.
   * A link works once, even if two requests race for it.
   *
   * @returns {Promise<object|{ error: string }>} The user.
   */
  async function useLink(token, { name, password }) {
    const passwordHash = await hashPassword(password);
    return db.transaction(() => {
      const link = validLink(token);
      if (!link) return { error: 'LINK_INVALID' };
      if (link.kind === 'reset') {
        stmts.dropLink.run(link.id);
        stmts.setPassword.run(passwordHash, link.user_id);
        // Someone who needs this may be locked out for a reason: what was open closes.
        stmts.dropSessions.run(link.user_id);
        stmts.dropAgentLinks.run(link.user_id);
        dropTokensOf(link.user_id);
        return publicUser(stmts.getUser.get(link.user_id));
      }
      if (stmts.getByEmail.get(link.email)) return { error: 'EMAIL_TAKEN' };
      // Everything is signed by name, so two people cannot share one.
      if (isReservedName(name) || stmts.listNames.all().some((u) => u.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return { error: 'NAME_TAKEN' };
      stmts.dropLink.run(link.id);
      return publicUser(insertUser({ email: link.email, name, passwordHash, role: link.role }));
    })();
  }

  /**
   * Change a role or turn an account off. Turning it off ends its sessions and links, so that
   * turning it back on does not revive them. Whoever stops being an active admin also loses the
   * links they made, or they could use one to come back. There is always an active admin left.
   *
   * @returns {object|{ error: string }} The user.
   */
  function updateUser(id, { role, active }) {
    return db.transaction(() => {
      const user = stmts.getUser.get(id);
      if (!user) return { error: 'NOT_FOUND' };
      const wasActiveAdmin = user.role === 'admin' && user.active === 1;
      const staysActiveAdmin = (role ?? user.role) === 'admin' && (active ?? user.active === 1);
      if (wasActiveAdmin && !staysActiveAdmin && stmts.countAdmins.get().n === 1) return { error: 'LAST_ADMIN' };
      if (role !== undefined) stmts.setRole.run(role, id);
      if (active !== undefined) stmts.setActive.run(active ? 1 : 0, id);
      if (active === false) {
        stmts.dropSessions.run(id);
        stmts.dropUserLinks.run(id);
        dropTokensOf(id);
        stmts.dropRunTokensOf.run(id);
      }
      if (active === false || role === 'viewer') stmts.dropAgentLinks.run(id);
      if (wasActiveAdmin && !staysActiveAdmin) stmts.dropLinksMadeBy.run(id);
      return publicUser(stmts.getUser.get(id));
    })();
  }

  const publicToken = (row) => ({
    id: row.id, name: row.name, access: row.access, createdAt: row.created_at, lastUsedAt: row.last_used_at, expiresAt: row.expires_at,
    kind: row.kind ?? 'personal',
    ...(row.kind === 'agent' && { harness: row.harness, harnessLabel: harnessLabel(row.harness), label: row.label, spaceIds: row.space_ids ? JSON.parse(row.space_ids) : null }),
  });

  /**
   * @param {{ userId: string, name: string, access: 'full'|'read', days?: number|null,
   *   kind?: 'personal'|'agent', harness?: string, label?: string|null, spaceIds?: string[]|null,
   *   link?: { id: string, folder: string, computer: string, replaces: string|null } }} token - `link`, for one
   *   that a link makes: where its agent is, and the key it takes the place of once it is used.
   * @returns {object} The token as listed, and the secret, which is never shown again.
   */
  function createApiToken({ userId, name, access, days, kind = 'personal', harness = null, label = null, spaceIds = null, link = null }) {
    const secret = `${API_TOKEN_PREFIX}${newToken()}`;
    const id = crypto.randomUUID();
    stmts.insertToken.run(
      id, hashToken(secret), userId, name, access, new Date().toISOString(), days ? inDays(days) : null,
      kind, kind === 'agent' ? harness : null, kind === 'agent' ? label : null, kind === 'agent' && spaceIds ? JSON.stringify(spaceIds) : null,
      link?.id ?? null, link?.folder ?? null, link?.computer ?? null, link?.replaces ?? null,
    );
    return { ...publicToken(stmts.findToken.get(hashToken(secret))), secret };
  }

  /** An agent is its person, its harness and its name, so two in folders called alike need two names. */
  function freeLabel(userId, harness, wanted) {
    for (let n = 1; ; n++) {
      const end = n === 1 ? '' : ` ${n}`;
      const label = [...wanted].slice(0, LABEL_MAX - end.length).join('') + end;
      if (!stmts.hasAgent.get(userId, harness, label)) return label;
    }
  }

  /**
   * The key of an agent that a link connects. If it shows one it has used here, it is the same
   * agent: it keeps its name, and with it its issues, and the old key goes when this one is used.
   *
   * @param {{ keys: string[] }} agent - `keys`, those it has here.
   */
  function createConnectedToken({ userId, harness, folder, computer, keys, linkId, days, spaceIds }) {
    stmts.dropUnused.run(new Date(Date.now() - UNUSED_KEY_MS).toISOString());
    const old = keys.map((key) => stmts.findToken.get(hashToken(key)))
      .find((token) => token?.user_id === userId && token.kind === 'agent' && token.harness === harness && token.last_used_at);
    return createApiToken({
      // A new one has no name until it is used (firstUse).
      userId, name: old?.name ?? folder, access: 'full', days, kind: 'agent', harness, label: old?.label ?? null, spaceIds,
      link: { id: linkId, folder, computer, replaces: old?.id ?? null },
    });
  }

  /**
   * Call an agent another way, in every key it has and in what it is doing.
   *
   * @returns {object|{ error: string }} The token.
   */
  function renameAgent(id, userId, label) {
    return db.transaction(() => {
      const token = stmts.getAgent.get(id, userId);
      if (!token) return { error: 'NOT_FOUND' };
      if (token.label === label) return publicToken(token);
      if (stmts.hasAgent.get(userId, token.harness, label)) return { error: 'NAME_TAKEN' };
      const agent = { userId, harness: token.harness, from: token.label, to: label };
      stmts.renameAgent.run(agent);
      onAgentRenamed(agent);
      return publicToken(stmts.getAgent.get(id, userId));
    })();
  }

  /**
   * The first time the key of a link is used, its agent has it: the one before is not needed, and a new
   * agent gets a name that no other has.
   *
   * @returns {object} The token.
   */
  function firstUse(token) {
    return db.transaction(() => {
      if (!token.replaces) stmts.setLabel.run({ id: token.id, label: freeLabel(token.user_id, token.harness, token.folder) });
      stmts.touchToken.run(new Date().toISOString(), token.id);
      if (token.replaces) deleteApiToken(token.replaces, token.user_id);
      return stmts.findToken.get(token.token_hash);
    })();
  }

  /**
   * Delete a token of a user. If its agent has another key, it goes on with the issues it holds;
   * if not, it cannot come back, and its claims end.
   */
  function deleteApiToken(id, userId) {
    return db.transaction(() => {
      stmts.passOnClaims.run({ id, userId });
      const deleted = stmts.dropToken.run({ id, userId }).changes > 0;
      onKeysDeleted();
      return deleted;
    })();
  }

  /** Delete every token of a user, and with them the claims of their agents. */
  function dropTokensOf(userId) {
    stmts.dropTokens.run(userId);
    onKeysDeleted();
  }

  /**
   * Who holds a token of the API. A person's acts as them, but never above their role, and a
   * read-only one as a viewer. An agent's only works while whoever started it is still active.
   *
   * @returns {object|null} What a request with it counts as.
   */
  function identityForToken(secret) {
    const tokenHash = hashToken(secret);
    const now = Date.now();
    let personal = stmts.findToken.get(tokenHash);
    if (personal) {
      const user = stmts.getUser.get(personal.user_id);
      if (user?.active !== 1 || (personal.expires_at && Date.parse(personal.expires_at) <= now)) return null;
      const unused = personal.link_id && !personal.last_used_at;
      if (unused && now - Date.parse(personal.created_at) > UNUSED_KEY_MS) return null;
      if (unused) personal = firstUse(personal);
      else if (!personal.last_used_at || now - Date.parse(personal.last_used_at) > SESSION_TOUCH_MS) {
        stmts.touchToken.run(new Date(now).toISOString(), personal.id);
      }
      const person = { ...publicUser(user), tokenExpiresAt: personal.expires_at };
      if (personal.kind === 'agent') {
        // Whoever made it answers for it, but an agent never goes above a member.
        return {
          ...person,
          role: person.role === 'admin' ? 'member' : person.role,
          viaToken: true,
          agent: {
            tokenId: personal.id, harness: personal.harness, harnessLabel: harnessLabel(personal.harness),
            label: personal.label ?? null, spaceIds: personal.space_ids ? JSON.parse(personal.space_ids) : null,
          },
        };
      }
      return { ...person, role: personal.access === 'read' ? 'viewer' : person.role, ...(personal.access === 'read' && { readOnly: true }), viaToken: true };
    }
    const run = stmts.findRunToken.get(tokenHash);
    if (!run || Date.parse(run.expires_at) <= now) return null;
    const starter = stmts.getUser.get(run.started_by_id);
    if (starter?.active !== 1 || starter.role === 'viewer') return null;
    return {
      id: `agent:${run.run_id}`,
      name: `${AGENT_DISPLAY_NAMES[run.agent] ?? run.agent}, started by ${starter.name}`,
      role: 'agent',
      viaToken: true,
      run: { runId: run.run_id, spaceId: run.space_id, taskId: run.task_id, taskKey: run.task_key },
    };
  }

  /** @returns {string} A token good for this run alone. A new turn replaces the last one's. */
  function createRunToken({ runId, spaceId, taskId, taskKey, agent, startedById }) {
    const secret = newToken();
    const expiresAt = new Date(Date.now() + RUN_TOKEN_HOURS * 60 * 60 * 1000).toISOString();
    stmts.insertRunToken.run(runId, hashToken(secret), spaceId, taskId, taskKey ?? null, agent, startedById, expiresAt);
    return secret;
  }

  return {
    hasUsers,
    updateUser,
    createApiToken,
    createConnectedToken,
    renameAgent,
    identityForToken,
    createRunToken,
    endRunToken: (runId) => stmts.dropRunToken.run(runId),
    listApiTokens: (userId) => stmts.listTokens.all(userId).map(publicToken),
    deleteApiToken,
    createFirstAdmin,
    signIn,
    createSession,
    sessionFor,
    endSession,
    createInvite,
    createResetLink,
    describeLink,
    useLink,
    listUsers: () => stmts.listUsers.all().map(publicUser),
    getUser: (id) => { const row = stmts.getUser.get(id); return row ? publicUser(row) : null; },
    getUserByEmail: (email) => { const row = stmts.getByEmail.get(normalizeEmail(email)); return row ? publicUser(row) : null; },
    listInvites: () => stmts.listInvites.all(new Date().toISOString()).map((l) => ({
      id: l.id, email: l.email, role: l.role, createdBy: l.created_by, createdAt: l.created_at, expiresAt: l.expires_at,
    })),
    deleteInvite: (id) => stmts.dropInvite.run(id).changes > 0,
  };
}

module.exports = { ACCOUNTS_SQL, API_TOKENS_SQL, API_TOKEN_PREFIX, ROLES, createAccounts, hashToken, keysOfAgent, normalizeEmail };
