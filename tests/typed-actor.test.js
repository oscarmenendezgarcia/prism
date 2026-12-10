'use strict';

/**
 * Who changed what, typed in the history: a person, an agent, or Prism. From the session or
 * the token, never from the request; and what people correct of agents, to learn from.
 * Run with: node --test tests/typed-actor.test.js
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs   = require('fs');
const http = require('http');
const os   = require('os');
const path = require('path');

const { startServer } = require('../server');

const PASSWORD = 'correct horse battery';

function call(port, method, url, { body, cookie, token, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port, method, path: url,
      headers: {
        ...(payload && { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }),
        ...(cookie && { Cookie: cookie }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, cookie: res.headers['set-cookie']?.[0]?.split(';')[0] });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A server with an admin, two members and a viewer, and two spaces. */
async function team() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-agents-'));
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-agents-repo-'));
  const server = startServer({ port: 0, dataDir, silent: true });
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const api = (...args) => call(port, ...args);
  const setupCode = fs.readFileSync(path.join(dataDir, 'setup-code'), 'utf8').trim();
  const admin = await api('POST', '/api/v1/auth/setup', { body: { name: 'Ana López', email: 'ana@example.com', password: PASSWORD, setupCode } });
  const join = async (name, role) => {
    const invite = await api('POST', '/api/v1/invites', { cookie: admin.cookie, body: { email: `${name.toLowerCase()}@example.com`, role } });
    const res = await api('POST', `/api/v1/auth/links/${invite.json.path.split('/').pop()}`, { body: { name, password: PASSWORD } });
    return { cookie: res.cookie, id: res.json.user.id, name };
  };
  const bea = await join('Bea', 'member');
  const carlos = await join('Carlos', 'viewer');
  const space = (await api('POST', '/api/v1/spaces', { cookie: admin.cookie, body: { name: 'Web', key: 'WEB', workingDirectory: repo } })).json;
  const ops = (await api('POST', '/api/v1/spaces', { cookie: admin.cookie, body: { name: 'Ops', key: 'OPS', workingDirectory: repo } })).json;

  /** A token of agent for a member, and the call that uses it. */
  const agentFor = async (member, body = { harness: 'codex' }) => {
    const made = await api('POST', '/api/v1/tokens', { cookie: member.cookie, body: { kind: 'agent', ...body } });
    assert.equal(made.status, 201, JSON.stringify(made.json));
    return { ...made.json, call: (method, url, opts = {}) => api(method, url, { ...opts, token: made.json.secret }) };
  };
  const issue = async (title = 'Fix it', extra = {}) => (await api('POST', `/api/v1/spaces/${space.id}/tasks`, { cookie: bea.cookie, body: { title, type: 'feature', ...extra } })).json;
  const url = (task, rest = '') => `/api/v1/spaces/${space.id}/tasks/${task.id}${rest}`;

  return {
    raw: (method, url, { cookie } = {}) => new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: cookie ? { Cookie: cookie } : {} }, (res) => {
        let text = '';
        res.on('data', (chunk) => { text += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
      });
      req.on('error', reject);
      req.end();
    }),
    api, space, ops, server, dataDir, admin: { cookie: admin.cookie, id: admin.json.user.id }, bea, carlos, join, agentFor, issue, url,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      server._store.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
      fs.rmSync(repo, { recursive: true, force: true });
    },
  };
}


const history = async (t, task) => (await t.api('GET', t.url(task, '/history'), { cookie: t.bea.cookie })).json.history;

describe('the typed actor of the history', () => {
  let t;
  before(async () => { t = await team(); });
  after(() => t.close());

  test('a person is a member, by the session, whatever X-Prism-Actor says', async () => {
    const task = await t.issue('Typed');
    const res = await t.api('PUT', t.url(task), { cookie: t.bea.cookie, body: { title: 'Typed again' }, headers: { 'X-Prism-Actor': 'Ana López' } });
    assert.equal(res.status, 200);
    const [edit] = await history(t, task);
    assert.equal(edit.field, 'title');
    assert.equal(edit.actor, 'Bea');
    assert.equal(edit.actorKind, 'member');
    assert.equal(edit.memberId, t.bea.id);
    assert.equal(edit.trusted, true);
    assert.equal(edit.correctsId, null);
    const created = (await history(t, task)).find((e) => e.field === 'created');
    assert.equal(created.actorKind, 'member');
  });

  test('an agent is one by its token, with harness, member and model', async () => {
    const task = await t.issue('For an agent');
    const codex = await t.agentFor(t.bea, { harness: 'codex' });
    await codex.call('POST', t.url(task, '/claim'), { body: { model: 'gpt-5.3-codex' } });
    await codex.call('PUT', t.url(task), { body: { title: 'Agent title' }, headers: { 'X-Prism-Request-Id': 'order-1' } });
    const rows = await history(t, task);
    const claimed = rows.find((e) => e.field === 'claimed');
    assert.equal(claimed.actorKind, 'agent');
    assert.equal(claimed.harness, 'codex');
    assert.equal(claimed.memberId, t.bea.id);
    assert.equal(claimed.model, 'gpt-5.3-codex');
    const edit = rows.find((e) => e.field === 'title');
    assert.equal(edit.actorKind, 'agent');
    assert.equal(edit.requestId, 'order-1');
  });

  test('Prism on its own is system', async () => {
    const task = await t.issue('Alone');
    t.server._store.updateTask(t.space.id, task.id, { priority: 'high' });
    const [row] = await history(t, task);
    assert.equal(row.actorKind, 'system');
    assert.equal(row.actor, 'Prism');
    assert.equal(row.memberId, null);
  });

  test('a person changing what an agent set corrects it, and the pairs can be exported by an admin', async () => {
    const task = await t.issue('To correct');
    const codex = await t.agentFor(t.bea, { harness: 'codex' });
    await codex.call('POST', t.url(task, '/claim'), { body: { model: 'm-1' } });
    await codex.call('PUT', t.url(task), { body: { title: 'Wrong title', priority: 'low' } });
    await t.api('PUT', t.url(task), { cookie: t.bea.cookie, body: { title: 'Right title' } });
    await t.api('PUT', t.url(task, '/move'), { cookie: t.bea.cookie, body: { to: 'done' } });

    const rows = await history(t, task);
    const proposal = rows.find((e) => e.field === 'title' && e.actorKind === 'agent');
    const correction = rows.find((e) => e.field === 'title' && e.actorKind === 'member');
    assert.equal(correction.correctsId, proposal.id);
    assert.ok(rows.filter((e) => e.field !== 'title').every((e) => e.correctsId === null), 'only a field the agent set and a person changed');

    const asMember = await t.api('GET', '/api/v1/history/corrections', { cookie: t.bea.cookie });
    assert.equal(asMember.status, 403);
    const exported = await t.raw('GET', '/api/v1/history/corrections', { cookie: t.admin.cookie });
    assert.equal(exported.status, 200);
    assert.match(exported.headers['content-type'], /ndjson/);
    const lines = exported.text.trim().split('\n').map((line) => JSON.parse(line));
    const pair = lines.find((l) => l.taskId === task.id);
    assert.equal(pair.field, 'title');
    assert.equal(pair.proposal.value, 'Wrong title');
    assert.equal(pair.proposal.harness, 'codex');
    assert.equal(pair.proposal.model, 'm-1');
    assert.equal(pair.correction.value, 'Right title');
    assert.equal(pair.correction.memberId, t.bea.id);
  });
});

describe('what cannot pass as another', () => {
  let t;
  before(async () => { t = await team(); });
  after(async () => { delete process.env.PRISM_CLAIM_LEASE_MS; await t.close(); });

  test('nobody can be called Prism, and only Prism itself is system', async () => {
    const invite = await t.api('POST', '/api/v1/invites', { cookie: t.admin.cookie, body: { email: 'prism@example.com', role: 'member' } });
    const joined = await t.api('POST', `/api/v1/auth/links/${invite.json.path.split('/').pop()}`, { body: { name: 'prism', password: PASSWORD } });
    assert.equal(joined.status, 400);

    process.env.PRISM_CLAIM_LEASE_MS = '50';
    const task = await t.issue('Lapses');
    const codex = await t.agentFor(t.bea, { harness: 'codex' });
    assert.equal((await codex.call('POST', t.url(task, '/claim'), { body: {} })).status, 200);
    await sleep(80);
    // A member's request sets the expiry off: what expires is still Prism's.
    await t.api('GET', `/api/v1/spaces/${t.space.id}/issues`, { cookie: t.bea.cookie });
    delete process.env.PRISM_CLAIM_LEASE_MS;
    const rows = await history(t, task);
    const expired = rows.find((e) => e.field === 'expired');
    assert.ok(expired, JSON.stringify(rows.map((e) => e.field)));
    assert.equal(expired.actorKind, 'system');
    assert.ok(rows.filter((e) => e.actor === 'Prism').every((e) => e.actorKind === 'system'));
  });

  test('deleting an issue changes others, and corrects nothing', async () => {
    const parent = await t.issue('Parent', { type: 'epic' });
    const dep = await t.issue('Dependency');
    const child = await t.issue('Child');
    const codex = await t.agentFor(t.bea, { harness: 'codex' });
    const set = await codex.call('PUT', t.url(child), { body: { parentId: parent.id, dependsOn: [dep.id] } });
    assert.equal(set.status, 200, JSON.stringify(set.json));
    assert.equal((await t.api('DELETE', t.url(parent), { cookie: t.admin.cookie })).status < 300, true);
    assert.equal((await t.api('DELETE', t.url(dep), { cookie: t.admin.cookie })).status < 300, true);
    const rows = await history(t, child);
    const cleared = rows.filter((e) => (e.field === 'parentId' || e.field === 'dependsOn') && e.actorKind === 'member');
    assert.equal(cleared.length, 2, JSON.stringify(rows));
    assert.ok(cleared.every((e) => e.correctsId === null));
  });
});

describe('without accounts', () => {
  test('nothing recorded is to be trusted, nor names a member', async () => {
    const { startTestServer } = require('./helpers/server');
    const server = await startTestServer();
    const base = `/api/v1/spaces/default/tasks`;
    try {
      const api = (...args) => call(server.port, ...args);
      const task = (await api('POST', base, { body: { title: 'Local', type: 'chore' }, headers: { 'X-Prism-Actor': 'Prism' } })).json;
      await api('PUT', `${base}/${task.id}`, { body: { title: 'Local 2' } });
      const rows = (await api('GET', `${base}/${task.id}/history`)).json.history;
      assert.ok(rows.length >= 2);
      assert.ok(rows.every((e) => e.trusted === false && e.memberId === null), JSON.stringify(rows));
    } finally {
      await server.close();
    }
  });
});
