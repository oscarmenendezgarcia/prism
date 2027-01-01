'use strict';

/**
 * An external agent takes an issue and delivers it, on a server with real accounts: its token,
 * the claim as a lease, its blocks, the PR, and who is shown for it.
 * Run with: node --test tests/agent-claims.test.js
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs   = require('fs');
const http = require('http');
const os   = require('os');
const path = require('path');

const Database = require('better-sqlite3');

const { startServer } = require('../server');
const { createStore } = require('../src/services/store');
const { baseInstructions } = require('../src/utils/agentInstructions');
const { addArtifact } = require('./helpers/artifacts');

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

describe('agent tokens', () => {
  let t;
  before(async () => { t = await team(); });
  after(() => t.close());

  test('a member makes one for a harness, with a label and 90 days by default', async () => {
    const res = await t.api('POST', '/api/v1/tokens', { cookie: t.bea.cookie, body: { kind: 'agent', harness: 'codex', label: 'Codex del portátil' } });
    assert.equal(res.status, 201);
    assert.match(res.json.secret, /^prism_/);
    assert.equal(res.json.kind, 'agent');
    assert.equal(res.json.harness, 'codex');
    assert.equal(res.json.harnessLabel, 'Codex');
    assert.equal(res.json.label, 'Codex del portátil');
    assert.equal(res.json.spaceIds, null);
    const days = (Date.parse(res.json.expiresAt) - Date.now()) / 86400000;
    assert.ok(days > 89 && days <= 90, `expires in ${days} days`);

    const listed = (await t.api('GET', '/api/v1/tokens', { cookie: t.bea.cookie })).json;
    const mine = listed.find((token) => token.id === res.json.id);
    assert.equal(mine.kind, 'agent');
    assert.equal(mine.harnessLabel, 'Codex');
    assert.equal(mine.secret, undefined);
  });

  test('refuses an unknown harness, a bad label, days or spaces', async () => {
    const make = (body) => t.api('POST', '/api/v1/tokens', { cookie: t.bea.cookie, body: { kind: 'agent', harness: 'codex', ...body } });
    assert.equal((await make({ harness: 'skynet' })).status, 400);
    assert.equal((await make({ harness: undefined })).status, 400);
    assert.equal((await make({ label: 5 })).status, 400);
    assert.equal((await make({ label: 'x'.repeat(51) })).status, 400);
    assert.equal((await make({ days: 7 })).status, 400);
    assert.equal((await make({ spaceIds: ['nope'] })).status, 400);
    assert.equal((await make({ spaceIds: [] })).status, 400);
    assert.equal((await t.api('POST', '/api/v1/tokens', { cookie: t.bea.cookie, body: { kind: 'robot' } })).status, 400);
  });

  test('personal tokens work as before, and the list of harnesses is public to the signed in', async () => {
    const personal = await t.api('POST', '/api/v1/tokens', { cookie: t.bea.cookie, body: { name: 'cli', access: 'full', days: 30 } });
    assert.equal(personal.status, 201);
    assert.equal(personal.json.kind, 'personal');
    const harnesses = (await t.api('GET', '/api/v1/worker-harnesses', { cookie: t.bea.cookie })).json.harnesses;
    assert.deepEqual(harnesses.map((h) => h.id), ['claude-code', 'codex', 'opencode', 'pi', 'hermes', 'codync', 'cursor', 'gemini', 'other']);
    assert.equal(harnesses.find((h) => h.id === 'other').label, 'Other');
  });

  test('an agent acts as its member, at most a member, and says what it is', async () => {
    const adminAgent = await t.agentFor({ cookie: t.admin.cookie }, { harness: 'claude-code' });
    const status = await adminAgent.call('GET', '/api/v1/auth/status');
    assert.equal(status.json.user.name, 'Ana López');
    assert.equal(status.json.user.role, 'member');
    assert.equal(status.json.user.agent.harness, 'claude-code');
    assert.equal(status.json.user.agent.harnessLabel, 'Claude Code');
    assert.equal((await adminAgent.call('POST', '/api/v1/spaces', { body: { name: 'Nope' } })).status, 403);
  });

  test('an agent cannot delete issues, clear a board, or touch accounts and settings', async () => {
    const agent = await t.agentFor(t.bea);
    const task = await t.issue('Keep me');
    const denied = [
      ['DELETE', t.url(task)], ['DELETE', `/api/v1/spaces/${t.space.id}/tasks`], ['DELETE', `/api/v1/spaces/${t.space.id}`],
      ['GET', '/api/v1/tokens'], ['POST', '/api/v1/tokens', { kind: 'agent', harness: 'codex' }], ['GET', '/api/v1/invites'],
      ['PUT', `/api/v1/spaces/${t.space.id}/statuses`, { statuses: [] }], ['POST', `/api/v1/spaces/${t.space.id}/filters`, { name: 'x', filters: { q: 'x' } }],
    ];
    for (const [method, url, body] of denied) assert.equal((await agent.call(method, url, { body })).status, 403, `${method} ${url}`);
    assert.equal((await t.api('GET', t.url(task), { cookie: t.bea.cookie })).status, 200);
  });

  test('an agent moves its issue to Done with PUT, and a POST is told so (PB-20)', async () => {
    const agent = await t.agentFor(t.bea);
    const task = await t.issue('Merged already');
    const wrong = await agent.call('POST', t.url(task, '/move'), { body: { to: 'done' } });
    assert.equal(wrong.status, 403);
    assert.deepEqual(wrong.json.error.allowed, ['PUT']);
    assert.match(wrong.json.error.message, /Not POST\. What it may send here: PUT\./);
    const right = await agent.call('PUT', t.url(task, '/move'), { body: { to: 'done' } });
    assert.equal(right.status, 200);
    assert.equal(right.json.to, 'done');
    // What no other method writes keeps the plain refusal.
    const space = await agent.call('POST', '/api/v1/spaces', { body: { name: 'Nope' } });
    assert.equal(space.json.error.message, 'This token does not allow this.');
    assert.equal(space.json.error.allowed, undefined);
    // A refused DELETE is not pointed at PUT, which only edits.
    const gone = await agent.call('DELETE', t.url(task));
    assert.equal(gone.status, 403);
    assert.equal(gone.json.error.allowed, undefined);
    // A person signed in reads it as said to them.
    const byBea = await t.api('POST', t.url(task, '/move'), { cookie: t.bea.cookie, body: { to: 'done' } });
    assert.equal(byBea.status, 403);
    assert.match(byBea.json.error.message, /^Your role does not allow this\. Not POST\. What you may send here: PUT\.$/);
  });

  test('a token for some spaces knows of no others', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'pi', spaceIds: [t.space.id] });
    assert.deepEqual((await agent.call('GET', '/api/v1/spaces')).json.map((s) => s.id), [t.space.id]);
    assert.equal((await agent.call('GET', `/api/v1/spaces/${t.ops.id}/board`)).status, 403);
    const opsTask = (await t.api('POST', `/api/v1/spaces/${t.ops.id}/tasks`, { cookie: t.bea.cookie, body: { title: 'Ops', type: 'chore' } })).json;
    assert.equal((await agent.call('POST', `/api/v1/spaces/${t.ops.id}/tasks/${opsTask.id}/claim`, { body: {} })).status, 403);
    assert.equal((await agent.call('GET', `/api/v1/issues/${opsTask.key}`)).status, 404);
    assert.equal((await agent.call('GET', `/api/v1/spaces/${t.space.id}/board`)).status, 200);
  });

  test('a token for some spaces searches in them, as the rules ask (PB-59)', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'pi', spaceIds: [t.space.id] });
    const inOps = async (title) => (await t.api('POST', `/api/v1/spaces/${t.ops.id}/tasks`, { cookie: t.bea.cookie, body: { title, type: 'chore' } })).json;
    const search = async (caller, q, limit = 20) => {
      const res = await caller('GET', `/api/v1/tasks/search?q=${encodeURIComponent(q)}&limit=${limit}`);
      assert.equal(res.status, 200, JSON.stringify(res.json));
      assert.equal(res.json.count, res.json.results.length);
      return res.json.results.map(({ task }) => task.id);
    };
    // The one of the other space is the better match: a limit applied before the filter would leave nothing.
    const theirs = await inOps('Zeppelin');
    const mine = await t.issue('Zeppelin of the web, with a longer title that matches less');
    const byBea = (method, url) => t.api(method, url, { cookie: t.bea.cookie });
    assert.deepEqual(await search(byBea, 'zeppelin'), [theirs.id, mine.id]);

    assert.deepEqual(await search(agent.call, 'zeppelin'), [mine.id]);
    assert.deepEqual(await search(agent.call, 'zeppelin', 1), [mine.id]);
    assert.deepEqual(await search(agent.call, mine.key), [mine.id]);
    assert.deepEqual(await search(agent.call, mine.id), [mine.id]);
    assert.deepEqual(await search(agent.call, theirs.key), []);
    assert.deepEqual(await search(agent.call, theirs.id), []);

    // A token for every space, and a person, find both.
    assert.deepEqual(await search((await t.agentFor(t.bea)).call, 'zeppelin'), [theirs.id, mine.id]);
    assert.deepEqual(await search(byBea, theirs.key), [theirs.id]);
  });

  test('a token for some spaces finds the documents of them, and nothing of the others (PB-133)', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'pi', spaceIds: [t.space.id] });
    const task = (space, title) => t.api('POST', `/api/v1/spaces/${space.id}/tasks`, { cookie: t.bea.cookie, body: { title, type: 'chore' } }).then((res) => res.json);
    const add = (space, name, more = {}) => addArtifact(t.server._store, { spaceId: space.id, name, bytes: Buffer.from(name), createdBy: 'Bea', ...more }).artifact.id;
    const mine = add(t.space, 'zeppelin-web.md');
    // The ones of the other space would come first: by their name, by their issue, by who added them.
    const theirs = [
      add(t.ops, 'zeppelin.md'),
      add(t.ops, 'notes.md', { taskId: (await task(t.ops, 'Zeppelin hangar')).id, as: 'result' }),
      add(t.ops, 'list.md', { createdBy: 'Zeppelin' }),
    ];
    const search = async (caller, q, limit = 20) => {
      const res = await caller('GET', `/api/v1/artifacts/search?q=${encodeURIComponent(q)}&limit=${limit}`);
      assert.equal(res.status, 200, JSON.stringify(res.json));
      assert.equal(res.json.count, res.json.results.length);
      assert.ok(caller !== agent.call || !/hangar|Ops|OPS/.test(JSON.stringify(res.json.results)), 'nothing says there is another space');
      return res.json.results.map(({ artifact }) => artifact.id);
    };
    assert.deepEqual(await search(agent.call, 'zeppelin'), [mine]);
    assert.deepEqual(await search(agent.call, 'zeppelin', 1), [mine]);
    for (const q of ['hangar', 'OPS-', 'notes.md']) assert.deepEqual(await search(agent.call, q), [], q);

    // A token for every space, and a person, a viewer too, find them all.
    const everything = [mine, ...theirs].sort();
    for (const caller of [(await t.agentFor(t.bea)).call, ...[t.bea, t.carlos].map(({ cookie }) => (method, url) => t.api(method, url, { cookie }))]) {
      assert.deepEqual((await search(caller, 'zeppelin')).sort(), everything);
    }
    assert.equal((await t.api('GET', '/api/v1/artifacts/search?q=zeppelin')).status, 401);
  });

  test('the token of a viewer reads and cannot claim', async () => {
    const agent = await t.agentFor(t.carlos, { harness: 'other' });
    const task = await t.issue('Look only');
    assert.equal((await agent.call('GET', t.url(task))).status, 200);
    assert.equal((await agent.call('POST', t.url(task, '/claim'), { body: {} })).status, 403);
  });

  test('a revoked token, or one of a deactivated member, stops working', async () => {
    const agent = await t.agentFor(t.bea);
    assert.equal((await agent.call('GET', '/api/v1/spaces')).status, 200);
    assert.equal((await t.api('DELETE', `/api/v1/tokens/${agent.id}`, { cookie: t.bea.cookie })).status, 200);
    assert.equal((await agent.call('GET', '/api/v1/spaces')).status, 401);
  });

  test('the token of a member who is deactivated stops working', async () => {
    const dora = await t.join('Dora', 'member');
    const agent = await t.agentFor(dora, { harness: 'pi' });
    assert.equal((await agent.call('GET', '/api/v1/spaces')).status, 200);
    assert.equal((await t.api('PATCH', `/api/v1/users/${dora.id}`, { cookie: t.admin.cookie, body: { active: false } })).status, 200);
    assert.equal((await agent.call('GET', '/api/v1/spaces')).status, 401);
    assert.equal((await agent.call('GET', `/api/v1/spaces/${t.space.id}/issues?claimable=1`)).status, 401);
  });
});

describe('the loop of an agent', () => {
  let t;
  before(async () => { t = await team(); });
  after(() => t.close());

  test('claims, reports, blocks, works again after a progress note, and submits', async () => {
    const task = await t.issue('Idempotency');
    const agent = await t.agentFor(t.bea, { harness: 'codex', label: 'Codex del portátil' });

    const claimed = await agent.call('POST', t.url(task, '/claim'), { body: { model: 'gpt-5.3-codex', branch: 'bea/web-1' } });
    assert.equal(claimed.status, 200, JSON.stringify(claimed.json));
    assert.equal(claimed.json.category, 'in-progress');
    assert.equal(claimed.json.assigned, 'Bea');
    assert.equal(claimed.json.worker.harness, 'codex');
    assert.equal(claimed.json.worker.harnessLabel, 'Codex');
    assert.deepEqual(claimed.json.worker.member, { id: t.bea.id, name: 'Bea' });
    assert.equal(claimed.json.worker.model, 'gpt-5.3-codex');
    assert.equal(claimed.json.worker.label, 'Codex del portátil');
    assert.equal(claimed.json.worker.branch, 'bea/web-1');
    assert.equal(claimed.json.worker.state, 'working');
    assert.ok(Date.parse(claimed.json.worker.expiresAt) - Date.parse(claimed.json.worker.claimedAt) >= 29 * 60 * 1000);

    const board = (await t.api('GET', `/api/v1/spaces/${t.space.id}/board`, { cookie: t.bea.cookie })).json;
    const onBoard = board.columns['in-progress'].tasks.find((card) => card.id === task.id);
    assert.equal(onBoard.worker.harnessLabel, 'Codex');

    const progress = await agent.call('POST', t.url(task, '/progress'), { body: { text: 'Tests written' } });
    assert.equal(progress.status, 200);
    const note = progress.json.comments.find((c) => c.text === 'Tests written');
    assert.equal(note.type, 'note');
    assert.equal(note.author, 'Bea');
    assert.equal(note.worker.harness, 'codex');

    // A block: it waits for a person, who answers it in its harness.
    const blocked = await agent.call('POST', t.url(task, '/block'), { body: { reason: 'Need staging credentials' } });
    assert.equal(blocked.json.worker.state, 'blocked');
    assert.equal(blocked.json.worker.blockReason, 'Need staging credentials');
    const waiting = (await t.api('GET', `/api/v1/spaces/${t.space.id}/issues?waiting=1`, { cookie: t.bea.cookie })).json;
    assert.deepEqual(waiting.tasks.map((x) => x.id), [task.id]);

    // Its next progress note puts it back to work.
    const again = await agent.call('POST', t.url(task, '/progress'), { body: { text: 'Got the credentials' } });
    assert.equal(again.json.worker.state, 'working');
    assert.equal(again.json.worker.blockReason, null);
    assert.deepEqual((await t.api('GET', `/api/v1/spaces/${t.space.id}/issues?waiting=1`, { cookie: t.bea.cookie })).json.tasks, []);

    const submitted = await agent.call('POST', t.url(task, '/submit'), { body: { prUrl: 'https://github.com/acme/web/pull/231', summary: 'Added the header and tests.' } });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.json));
    assert.equal(submitted.json.worker, null);
    assert.equal(submitted.json.statusId, 'in-review');
    assert.equal(submitted.json.prUrl, 'https://github.com/acme/web/pull/231');
    assert.equal(submitted.json.lastWorker.harness, 'codex');
    assert.equal(submitted.json.lastWorker.harnessLabel, 'Codex');
    assert.equal(submitted.json.lastWorker.member.name, 'Bea');
    assert.equal(submitted.json.lastWorker.model, 'gpt-5.3-codex');
    assert.equal(submitted.json.lastWorker.branch, 'bea/web-1');
    assert.deepEqual(submitted.json.lastWorker.pr, { url: 'https://github.com/acme/web/pull/231', number: 231 });
    assert.ok(submitted.json.lastWorker.submittedAt);
    assert.ok(submitted.json.comments.some((c) => c.text === 'Added the header and tests.'));

    const history = (await t.api('GET', t.url(task, '/history'), { cookie: t.bea.cookie })).json.history;
    const fields = history.map((h) => h.field).reverse();
    for (const field of ['created', 'claimed', 'progress', 'blocked', 'submitted']) assert.ok(fields.includes(field), `${field} in ${fields}`);
    const event = (field) => history.find((h) => h.field === field);
    assert.equal(event('claimed').actorMeta.harness, 'codex');
    assert.equal(event('claimed').actorMeta.harnessLabel, 'Codex');
    assert.deepEqual(event('claimed').actorMeta.member, { id: t.bea.id, name: 'Bea' });
    assert.equal(event('claimed').actorMeta.model, 'gpt-5.3-codex');
    assert.equal(history.filter((h) => h.field === 'progress').at(-1).newValue, 'Tests written');
    assert.equal(event('blocked').newValue, 'Need staging credentials');
    assert.equal(event('submitted').newValue, 'https://github.com/acme/web/pull/231');
    assert.equal(event('created').actorMeta, null);
    assert.equal(history.find((h) => h.field === 'status' && h.newValue === 'In review').actorMeta.harness, 'codex');

    // The claim is gone, and the issue cannot be taken again.
    assert.equal((await agent.call('POST', t.url(task, '/progress'), { body: { text: 'late' } })).json.error.code, 'NOT_CLAIMED');
    assert.equal((await agent.call('POST', t.url(task, '/claim'), { body: {} })).json.error.code, 'NOT_CLAIMABLE');
  });

  test('works by key, and an ordinary write by an agent leaves its mark in the history', async () => {
    const task = await t.issue('By key');
    const agent = await t.agentFor(t.bea, { harness: 'hermes' });
    const claimed = await agent.call('POST', `/api/v1/spaces/${t.space.id}/tasks/${task.key}/claim`, { body: {} });
    assert.equal(claimed.status, 200);
    assert.equal(claimed.json.worker.harnessLabel, 'Hermes');
    const edited = await agent.call('PUT', t.url(task), { body: { title: 'By key, renamed' } });
    assert.equal(edited.status, 200);
    const history = (await t.api('GET', t.url(task, '/history'), { cookie: t.bea.cookie })).json.history;
    assert.equal(history.find((h) => h.field === 'title').actorMeta.harness, 'hermes');
    assert.equal((await agent.call('PUT', t.url(task), { body: { agentsAllowed: false } })).status, 403, 'an agent does not decide where agents may go');
  });

  test('validates what it is given', async () => {
    const task = await t.issue('Validate');
    const agent = await t.agentFor(t.bea);
    await agent.call('POST', t.url(task, '/claim'), { body: {} });
    const bad = async (rest, body) => (await agent.call('POST', t.url(task, rest), { body })).status;
    assert.equal(await bad('/progress', {}), 400);
    assert.equal(await bad('/progress', { text: '  ' }), 400);
    assert.equal(await bad('/block', {}), 400);
    assert.equal(await bad('/submit', {}), 400);
    assert.equal(await bad('/submit', { prUrl: 'ftp://x/pr/1' }), 400);
    assert.equal(await bad('/submit', { prUrl: 'javascript:alert(1)' }), 400);
    assert.equal(await bad('/submit', { prUrl: 'not a url' }), 400);
    assert.equal((await agent.call('POST', t.url(task, '/claim'), { body: { model: 5 } })).status, 400);
    const unblock = await agent.call('POST', t.url(task, '/unblock'), { body: {} });
    assert.ok(unblock.status >= 400, 'there is no unblock: a progress note lifts a block');
    const note = await agent.call('POST', t.url(task, '/comments'), { body: { text: 'hi', type: 'note', options: ['a'] } });
    assert.equal(note.json.options, undefined, 'a comment has no options');
    assert.equal((await agent.call('POST', '/api/v1/spaces/nope/tasks/x/claim', { body: {} })).status, 404);
    assert.equal((await agent.call('POST', t.url({ id: 'missing' }, '/claim'), { body: {} })).status, 404);
  });

  test('a session or a personal token cannot claim: it is for agents', async () => {
    const task = await t.issue('Humans');
    const bySession = await t.api('POST', t.url(task, '/claim'), { cookie: t.bea.cookie, body: {} });
    assert.equal(bySession.status, 403);
    assert.equal(bySession.json.error.code, 'AGENT_TOKEN_REQUIRED');
    const personal = (await t.api('POST', '/api/v1/tokens', { cookie: t.bea.cookie, body: { name: 'p', access: 'full', days: 30 } })).json;
    assert.equal((await t.api('POST', t.url(task, '/claim'), { token: personal.secret, body: {} })).status, 403);
  });

  test('two agents claiming at once: one gets it and the other is told who has it', async () => {
    const task = await t.issue('Race');
    const [codex, claude] = await Promise.all([t.agentFor(t.bea, { harness: 'codex' }), t.agentFor(t.bea, { harness: 'claude-code' })]);
    const results = await Promise.all([codex, claude].map((a) => a.call('POST', t.url(task, '/claim'), { body: {} })));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const winner = results.find((r) => r.status === 200).json.worker.harness;
    const loser = results.find((r) => r.status === 409).json;
    assert.equal(loser.error.code, 'CLAIMED');
    assert.equal(loser.error.worker.harness, winner);
    assert.equal(loser.error.worker.member.name, 'Bea');
  });

  test('the same agent claiming again renews, and another cannot report on it or let go of it', async () => {
    const task = await t.issue('Mine');
    const [one, other] = await Promise.all([t.agentFor(t.bea, { harness: 'opencode' }), t.agentFor(t.bea, { harness: 'opencode' })]);
    const first = await one.call('POST', t.url(task, '/claim'), { body: {} });
    const again = await one.call('POST', t.url(task, '/claim'), { body: { branch: 'later' } });
    assert.equal(again.status, 200);
    assert.equal(again.json.worker.claimedAt, first.json.worker.claimedAt);
    assert.equal(again.json.worker.branch, 'later');
    for (const [method, rest, body] of [['POST', '/progress', { text: 'x' }], ['POST', '/block', { reason: 'x' }], ['POST', '/submit', { prUrl: 'https://x.test/pull/1' }], ['DELETE', '/claim', {}]]) {
      const res = await other.call(method, t.url(task, rest), { body });
      assert.equal(res.status, 409, `${method} ${rest}`);
      assert.equal(res.json.error.code, 'CLAIMED');
    }
    assert.equal((await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json.worker.harness, 'opencode');
  });

  test('refuses what is done, in review, an epic, closed to agents, or waits for open issues', async () => {
    const agent = await t.agentFor(t.bea);
    const claim = (task) => agent.call('POST', t.url(task, '/claim'), { body: {} });
    const done = await t.issue('Done already');
    await t.api('PUT', t.url(done, '/move'), { cookie: t.bea.cookie, body: { to: 'done' } });
    const review = await t.issue('In review');
    await t.api('PUT', t.url(review, '/move'), { cookie: t.bea.cookie, body: { to: 'in-review' } });
    const epic = await t.issue('An epic', { type: 'epic' });
    const closed = await t.issue('No agents', { agentsAllowed: false });
    const dependency = await t.issue('First');
    const waits = await t.issue('Second', { dependsOn: [dependency.id] });
    for (const task of [done, review, epic, closed, waits]) {
      const res = await claim(task);
      assert.equal(res.status, 409, task.title);
      assert.equal(res.json.error.code, 'NOT_CLAIMABLE', task.title);
    }
    // Once what it waits for is done, it can be taken.
    await t.api('PUT', t.url(dependency, '/move'), { cookie: t.bea.cookie, body: { to: 'done' } });
    assert.equal((await claim(waits)).status, 200);
    // And a person opens it to agents again.
    assert.equal((await t.api('PUT', t.url(closed), { cookie: t.bea.cookie, body: { agentsAllowed: true } })).json.agentsAllowed, true);
    assert.equal((await claim(closed)).status, 200);
  });

  test('releasing: by the agent, or by a person; the issue goes back to to do', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'cursor' });
    const mine = await t.issue('Let go');
    await agent.call('POST', t.url(mine, '/claim'), { body: {} });
    const freed = await agent.call('DELETE', t.url(mine, '/claim'), { body: { reason: 'Out of my depth' } });
    assert.equal(freed.status, 200);
    assert.equal(freed.json.worker, null);
    assert.equal(freed.json.category, 'todo');
    assert.equal((await agent.call('DELETE', t.url(mine, '/claim'), { body: {} })).json.error.code, 'NOT_CLAIMED');

    const stuck = await t.issue('Nobody answers');
    await agent.call('POST', t.url(stuck, '/claim'), { body: {} });
    const bySession = await t.api('DELETE', t.url(stuck, '/claim'), { cookie: t.bea.cookie, body: { reason: 'Liberar' } });
    assert.equal(bySession.status, 200);
    assert.equal(bySession.json.worker, null);
    assert.equal(bySession.json.category, 'todo');
    const released = (await t.api('GET', t.url(stuck, '/history'), { cookie: t.bea.cookie })).json.history.find((h) => h.field === 'released');
    assert.equal(released.actor, 'Bea');
    assert.equal(released.newValue, 'Liberar');
    assert.equal(released.actorMeta, null);
    assert.equal((await t.api('DELETE', t.url(stuck, '/claim'), { cookie: t.carlos.cookie, body: {} })).status, 403, 'a viewer cannot');
    // Free again for anyone.
    assert.equal((await agent.call('POST', t.url(stuck, '/claim'), { body: {} })).status, 200);
  });

  test('the last progress note is in the worker block, on the issue and in lists', async () => {
    const task = await t.issue('Progress shown');
    const agent = await t.agentFor(t.bea, { harness: 'pi' });
    assert.equal((await agent.call('POST', t.url(task, '/claim'), { body: {} })).json.worker.lastProgress, null);
    await agent.call('POST', t.url(task, '/progress'), { body: { text: 'First step' } });
    const after = (await agent.call('POST', t.url(task, '/progress'), { body: { text: 'Second step' } })).json.worker;
    assert.equal(after.lastProgress.text, 'Second step');
    assert.ok(Date.parse(after.lastProgress.at) > 0);
    const listed = (await t.api('GET', `/api/v1/spaces/${t.space.id}/issues?harness=pi`, { cookie: t.bea.cookie })).json.tasks.find((x) => x.id === task.id);
    assert.deepEqual(listed.worker.lastProgress, after.lastProgress);
    const board = (await t.api('GET', `/api/v1/spaces/${t.space.id}/board`, { cookie: t.bea.cookie })).json;
    assert.equal(board.columns['in-progress'].tasks.find((card) => card.id === task.id).worker.lastProgress.text, 'Second step');
    // A long note is kept short for the lists.
    const long = (await agent.call('POST', t.url(task, '/progress'), { body: { text: 'x'.repeat(2000) } })).json.worker.lastProgress.text;
    assert.equal(long.length, 500);
  });

  test('moving the issue to done or to do ends the claim of another agent', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    const other = await t.agentFor(t.bea, { harness: 'gemini' });
    const released = async (task) => (await t.api('GET', t.url(task, '/history'), { cookie: t.bea.cookie })).json.history.filter((h) => h.field === 'released');

    const byPerson = await t.issue('Done by a person');
    await agent.call('POST', t.url(byPerson, '/claim'), { body: {} });
    const moved = await t.api('PUT', t.url(byPerson, '/move'), { cookie: t.bea.cookie, body: { to: 'done' } });
    assert.equal(moved.json.task.worker, null);
    const [byPersonEvent, ...more] = await released(byPerson);
    assert.equal(more.length, 0);
    assert.equal(byPersonEvent.actor, 'Bea');
    assert.equal(byPersonEvent.oldValue, 'Codex · Bea');
    assert.equal(byPersonEvent.newValue, 'moved');
    assert.equal(byPersonEvent.actorMeta, null);
    assert.equal((await agent.call('POST', t.url(byPerson, '/progress'), { body: { text: 'late' } })).json.error.code, 'NOT_CLAIMED');

    const byToken = await t.issue('To do by another agent');
    await agent.call('POST', t.url(byToken, '/claim'), { body: {} });
    assert.equal((await other.call('PUT', t.url(byToken, '/move'), { body: { to: 'todo' } })).json.task.worker, null);
    const [byTokenEvent] = await released(byToken);
    assert.equal(byTokenEvent.newValue, 'moved');
    assert.equal(byTokenEvent.actorMeta.harness, 'gemini');

    // Within work, the claim stays.
    const reviewed = await t.issue('Reviewed by a person');
    await agent.call('POST', t.url(reviewed, '/claim'), { body: {} });
    assert.equal((await t.api('PUT', t.url(reviewed, '/move'), { cookie: t.bea.cookie, body: { to: 'in-review' } })).json.task.worker.harness, 'codex');

    // The other way round, its own agent putting it back in to do still has it.
    const back = await t.issue('Back by its agent');
    await agent.call('POST', t.url(back, '/claim'), { body: {} });
    assert.equal((await agent.call('PUT', t.url(back, '/move'), { body: { to: 'todo' } })).json.task.worker.harness, 'codex');
    assert.equal((await released(back)).length, 0);
  });

  test('its own agent moving it to done hands it in, and nothing brings it back', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    const task = await t.issue('Done by its agent');
    await agent.call('POST', t.url(task, '/claim'), { body: { model: 'gpt-5.3-codex', branch: 'bea/web-2' } });
    await agent.call('POST', t.url(task, '/block'), { body: { reason: 'Is it finished?' } });
    assert.equal((await agent.call('PUT', t.url(task, '/move'), { body: { to: 'done' } })).json.task.worker, null);

    // Handed in already: what comes after is refused, and changes nothing.
    for (const [method, rest, body] of [['DELETE', '/claim', {}], ['POST', '/submit', { prUrl: 'https://github.com/acme/web/pull/9' }]]) {
      assert.equal((await agent.call(method, t.url(task, rest), { body })).json.error.code, 'NOT_CLAIMED', rest);
    }
    const seen = (await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json;
    assert.equal(seen.statusId, 'done');
    assert.equal(seen.assigned, 'Bea');
    assert.equal(seen.lastWorker.harness, 'codex');
    assert.equal(seen.lastWorker.model, 'gpt-5.3-codex');
    assert.equal(seen.lastWorker.branch, 'bea/web-2');
    assert.equal(seen.lastWorker.pr, undefined);
    assert.ok(seen.lastWorker.submittedAt);

    const history = (await t.api('GET', t.url(task, '/history'), { cookie: t.bea.cookie })).json.history;
    const submitted = history.filter((h) => h.field === 'submitted');
    assert.deepEqual(submitted.map((h) => [h.newValue, h.actorMeta.harness]), [[null, 'codex']]);
    assert.ok(!history.some((h) => h.field === 'released'));
  });

  test('people moving several to done at once end the claims on them', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    const tasks = [await t.issue('Bulk, one'), await t.issue('Bulk, two')];
    for (const task of tasks) await agent.call('POST', t.url(task, '/claim'), { body: {} });
    const moved = await t.api('PATCH', `/api/v1/spaces/${t.space.id}/tasks/bulk`, { cookie: t.bea.cookie, body: { ids: tasks.map((x) => x.id), changes: { statusId: 'done' } } });
    assert.equal(moved.json.updated, 2);
    for (const task of tasks) {
      assert.equal((await agent.call('DELETE', t.url(task, '/claim'), { body: {} })).json.error.code, 'NOT_CLAIMED');
      const seen = (await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json;
      assert.deepEqual([seen.statusId, seen.assigned, seen.worker], ['done', 'Bea', null]);
    }
  });

  test('submits without a pull request: done, with what came out of it', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    const task = await t.issue('A report');
    await agent.call('POST', t.url(task, '/claim'), { body: {} });

    const silent = await agent.call('POST', t.url(task, '/submit'), { body: { summary: '  ' } });
    assert.equal(silent.status, 400);
    assert.match(silent.json.error.message, /summary is required/);
    assert.equal((await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json.worker.harness, 'codex', 'and it still has it');

    const { status, json } = await agent.call('POST', t.url(task, '/submit'), { body: { prUrl: '', summary: 'Compared three hosts: the report is attached.' } });
    assert.equal(status, 200, JSON.stringify(json));
    assert.equal(json.statusId, 'done');
    assert.equal(json.assigned, 'Bea');
    assert.equal(json.worker, null);
    assert.equal(json.prUrl, null);
    assert.equal(json.lastWorker.harness, 'codex');
    assert.equal(json.lastWorker.pr, undefined);
    assert.ok(json.comments.some((c) => c.text === 'Compared three hosts: the report is attached.'));
  });

  test('work done again without a pull request keeps the one the issue had', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    const task = await t.issue('Sent back');
    const prUrl = 'https://github.com/acme/web/pull/12';
    await agent.call('POST', t.url(task, '/claim'), { body: {} });
    await agent.call('POST', t.url(task, '/submit'), { body: { prUrl } });
    await t.api('PUT', t.url(task, '/move'), { cookie: t.bea.cookie, body: { to: 'todo' } });
    await agent.call('POST', t.url(task, '/claim'), { body: {} });
    const { json } = await agent.call('PUT', t.url(task, '/move'), { body: { to: 'done' } });
    assert.equal(json.task.prUrl, prUrl);
  });

  test('a status that becomes a done one ends the claims on its issues', async () => {
    const url = `/api/v1/spaces/${t.ops.id}`;
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    const task = (await t.api('POST', `${url}/tasks`, { cookie: t.bea.cookie, body: { title: 'Follows its status', type: 'chore' } })).json;
    const { json: { statusId } } = await agent.call('POST', `${url}/tasks/${task.id}/claim`, { body: {} });
    const { statuses } = (await t.api('GET', '/api/v1/spaces', { cookie: t.admin.cookie })).json.find((s) => s.id === t.ops.id);
    const changed = await t.api('PUT', `${url}/statuses`, { cookie: t.admin.cookie, body: { statuses: statuses.map((s) => (s.id === statusId ? { ...s, category: 'done' } : s)) } });
    assert.equal(changed.status, 200, JSON.stringify(changed.json));
    const seen = (await t.api('GET', `${url}/tasks/${task.id}`, { cookie: t.bea.cookie })).json;
    assert.equal(seen.category, 'done');
    assert.equal(seen.worker, null);
    assert.equal(seen.assigned, 'Bea');
  });

  test('a call on an issue through another space is not found, and writes nothing', async () => {
    const task = await t.issue('Only in Web');
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    await agent.call('POST', t.url(task, '/claim'), { body: {} });
    await agent.call('POST', t.url(task, '/block'), { body: { reason: 'Waiting' } });
    const before = (await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json;
    const historyBefore = (await t.api('GET', t.url(task, '/history'), { cookie: t.bea.cookie })).json.history.length;
    const wrong = (rest) => `/api/v1/spaces/${t.ops.id}/tasks/${task.id}${rest}`;
    const calls = [
      ['POST', '/claim', {}], ['POST', '/progress', { text: 'x' }], ['POST', '/block', { reason: 'x' }],
      ['POST', '/submit', { prUrl: 'https://github.com/a/b/pull/2' }], ['DELETE', '/claim', {}],
    ];
    for (const [method, rest, body] of calls) {
      const res = await agent.call(method, wrong(rest), { body });
      assert.equal(res.status, 404, `${method} ${rest}`);
      assert.equal(res.json.error.code, 'TASK_NOT_FOUND', `${method} ${rest}`);
    }
    assert.equal((await t.api('DELETE', wrong('/claim'), { cookie: t.bea.cookie, body: {} })).status, 404);
    const now = (await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json;
    assert.equal(now.worker.state, 'blocked');
    assert.equal((now.comments ?? []).length, (before.comments ?? []).length);
    assert.equal(now.statusId, before.statusId);
    assert.equal((await t.api('GET', t.url(task, '/history'), { cookie: t.bea.cookie })).json.history.length, historyBefore);
  });

  test('deleting the issue takes its claim with it', async () => {
    const task = await t.issue('Gone');
    const agent = await t.agentFor(t.bea);
    await agent.call('POST', t.url(task, '/claim'), { body: {} });
    assert.equal((await t.api('DELETE', t.url(task), { cookie: t.bea.cookie })).status, 200);
    assert.ok(!(await agent.call('GET', `/api/v1/spaces/${t.space.id}/issues?harness=codex`)).json.tasks.some((x) => x.id === task.id));
  });
});

describe('an agent that goes quiet', () => {
  let t;
  const LEASE_MS = 400;
  before(async () => { t = await team(); process.env.PRISM_CLAIM_LEASE_MS = String(LEASE_MS); });
  after(async () => { delete process.env.PRISM_CLAIM_LEASE_MS; await t.close(); });

  const quiet = () => sleep(LEASE_MS * 1.5);
  const seenBy = async (who, task) => (await t.api('GET', t.url(task), { cookie: who.cookie })).json;
  const historyOf = async (task) => (await t.api('GET', t.url(task, '/history'), { cookie: t.bea.cookie })).json.history;
  const waitingFor = async (agent) => (await agent.call('GET', '/api/v1/waiting')).json;
  const claimed = async (agent, title, extra) => {
    const task = await t.issue(title, extra);
    assert.equal((await agent.call('POST', t.url(task, '/claim'), { body: { branch: 'fix/it' } })).status, 200);
    return task;
  };

  test('after a silence the issue stays where it is, with its agent, quiet; its next call wakes it', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    const other = await t.agentFor(t.bea, { harness: 'gemini' });
    const task = await claimed(agent, 'Lease');

    // Past the lease in all, but never quiet for as long as it.
    for (let i = 0; i < 4; i += 1) {
      await sleep(LEASE_MS / 2.5);
      const read = await agent.call('GET', t.url(task));
      assert.equal(read.json.worker.state, 'working', `still working after ${i + 1} reads`);
    }
    assert.equal((await other.call('POST', t.url(task, '/claim'), { body: {} })).json.error.code, 'CLAIMED');

    // A request of someone else does not wake it.
    await quiet();
    const seen = await seenBy(t.bea, task);
    assert.deepEqual([seen.worker.harness, seen.worker.state, seen.statusId, seen.assigned], ['codex', 'quiet', 'in-progress', 'Bea']);
    const find = async (query) => (await t.api('GET', `/api/v1/spaces/${t.space.id}/issues?${query}`, { cookie: t.bea.cookie })).json.tasks.map((x) => x.id);
    assert.ok(!(await find('claimable=1')).includes(task.id), 'it is not offered as work nobody has');
    assert.ok((await find('harness=codex')).includes(task.id), 'it is still its agent\'s');
    assert.ok((await find(`workingFor=${t.bea.id}`)).includes(task.id));
    assert.deepEqual((await historyOf(task)).map((h) => h.field).filter((field) => ['expired', 'released'].includes(field)), []);

    // Any call of its agent, on something else.
    await agent.call('GET', '/api/v1/spaces');
    assert.equal((await seenBy(t.bea, task)).worker.state, 'working');
    assert.equal((await other.call('POST', t.url(task, '/claim'), { body: {} })).json.error.code, 'CLAIMED');
    assert.equal((await agent.call('POST', t.url(task, '/submit'), { body: { summary: 'Late, and done' } })).json.statusId, 'done');
  });

  test('another agent may take a quiet issue, and the first one is told that it lost it', async () => {
    const first = await t.agentFor(t.bea, { harness: 'codex', label: 'Laptop' });
    const second = await t.agentFor(t.bea, { harness: 'gemini' });
    const third = await t.agentFor(await t.join('Fran', 'member'), { harness: 'pi' });
    const task = await claimed(first, 'Taken over');
    await quiet();
    const taken = (await second.call('POST', t.url(task, '/claim'), { body: {} })).json;
    assert.deepEqual([taken.worker.harness, taken.worker.state, taken.statusId, taken.assigned], ['gemini', 'working', 'in-progress', 'Bea']);
    assert.deepEqual([taken.worker.takenFrom.harness, taken.worker.takenFrom.label, taken.worker.takenFrom.branch], ['codex', 'Laptop', 'fix/it']);
    const [event] = (await historyOf(task)).filter((h) => h.field === 'claimed');
    assert.deepEqual([event.oldValue, event.newValue, event.actorMeta.harness], ['Codex · Bea', 'Gemini CLI · Bea', 'gemini']);

    // Told on any call, and refused, with the reason, on those about the issue. It does not get it back.
    const told = await waitingFor(first);
    assert.deepEqual([told.total, told.waiting[0].kind, told.waiting[0].key, told.waiting[0].from.agent.name], [1, 'lost', task.key, 'Gemini CLI']);
    assert.match(told.waiting[0].text, /Gemini CLI · Bea took this issue.*not yours any more/);
    for (const [method, rest, body] of [['POST', '/progress', { text: 'Going on' }], ['POST', '/submit', { summary: 'Done' }], ['POST', '/block', { reason: 'Which?' }], ['POST', '/claim', {}], ['DELETE', '/claim', {}]]) {
      const refused = await first.call(method, t.url(task, rest), { body });
      assert.deepEqual([refused.status, refused.json.error.code], [409, 'CLAIMED'], rest);
      assert.match(refused.json.error.message, /not yours any more/);
    }
    assert.equal((await waitingFor(second)).total, 0);
    assert.equal((await t.api('GET', '/api/v1/waiting', { cookie: t.bea.cookie })).json.total, 0, 'people have nothing to do about it');

    // Lost by one after another, both are told, until whoever has it ends.
    await quiet();
    assert.equal((await third.call('POST', t.url(task, '/claim'), { body: {} })).json.assigned, 'Fran', 'only the claim had assigned it');
    for (const agent of [first, second]) assert.match((await waitingFor(agent)).waiting[0].text, /^pi · Fran took/);
    await third.call('POST', t.url(task, '/submit'), { body: { summary: 'Done' } });
    for (const agent of [first, second]) assert.equal((await waitingFor(agent)).total, 0);
    assert.equal((await first.call('POST', t.url(task, '/progress'), { body: { text: 'Late' } })).json.error.code, 'NOT_CLAIMED');
  });

  test('an agent may take back what it lost once the other one is quiet', async () => {
    const [first, second] = [await t.agentFor(t.bea, { harness: 'codex' }), await t.agentFor(t.bea, { harness: 'gemini' })];
    const task = await claimed(first, 'Back and forth');
    await quiet();
    await second.call('POST', t.url(task, '/claim'), { body: {} });
    await quiet();
    assert.equal((await first.call('POST', t.url(task, '/claim'), { body: {} })).json.worker.takenFrom.harness, 'gemini');
    assert.equal((await waitingFor(first)).total, 0);
    assert.equal((await waitingFor(second)).waiting[0].kind, 'lost');
  });

  test('a quiet issue is taken under the same conditions as any other', async () => {
    const [codex, gemini] = [await t.agentFor(t.bea, { harness: 'codex' }), await t.agentFor(t.bea, { harness: 'gemini' })];
    const forCodex = await claimed(codex, 'For Codex', { assigned: 'Codex' });
    const inReview = await claimed(codex, 'In review, not handed in');
    await codex.call('PUT', t.url(inReview, '/move'), { body: { to: 'in-review' } });
    const forAna = await claimed(codex, 'Assigned before', { assigned: 'Ana López' });
    await quiet();
    for (const task of [forCodex, inReview]) {
      assert.equal((await gemini.call('POST', t.url(task, '/claim'), { body: {} })).json.error.code, 'NOT_CLAIMABLE', task.title);
      assert.equal((await seenBy(t.bea, task)).worker.harness, 'codex', task.title);
    }
    assert.equal((await gemini.call('POST', t.url(forAna, '/claim'), { body: {} })).json.assigned, 'Ana López');
  });

  test('a person releases, moves or asks for the review of a quiet issue', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    const [released, moved, reviewed] = [await claimed(agent, 'Released'), await claimed(agent, 'Moved'), await claimed(agent, 'Reviewed')];
    await quiet();
    const asBea = (method, task, rest, body) => t.api(method, t.url(task, rest), { cookie: t.bea.cookie, body });
    const seen = [
      await asBea('DELETE', released, '/claim', {}),
      await asBea('PUT', moved, '/move', { to: 'done' }),
      await asBea('POST', reviewed, '/submit', { reviewer: 'Ana López' }),
    ].map(({ json }) => json.task ?? json).map((task) => [task.statusId, task.worker]);
    assert.deepEqual(seen, [['todo', null], ['done', null], ['in-review', null]]);
    for (const task of [released, moved, reviewed]) {
      const [event] = (await historyOf(task)).filter((h) => h.field === 'released');
      assert.deepEqual([event.actor, event.oldValue], ['Bea', 'Codex · Bea'], task.title);
    }
  });

  test('a claim left on a done issue by an older Prism is gone at the next start', async () => {
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    const task = await claimed(agent, 'Left');
    const db = new Database(path.join(t.dataDir, 'prism-2.db'));
    db.prepare("UPDATE tasks SET status_id = 'done', \"column\" = 'done' WHERE id = ?").run(task.id);
    db.close();
    createStore(t.dataDir).close();
    const seen = await seenBy(t.bea, task);
    assert.deepEqual([seen.worker, seen.statusId, seen.assigned], [null, 'done', 'Bea']);
  });

  test('a blocked claim is never quiet nor taken, and a person can still release it', async () => {
    const task = await t.issue('Blocked for long');
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    await agent.call('POST', t.url(task, '/claim'), { body: {} });
    await agent.call('POST', t.url(task, '/block'), { body: { reason: 'Which database?' } });
    await quiet();
    const other = await t.agentFor(t.bea, { harness: 'gemini' });
    assert.equal((await other.call('POST', t.url(task, '/claim'), { body: {} })).json.error.code, 'CLAIMED');
    const seen = (await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json;
    assert.equal(seen.worker.state, 'blocked');
    assert.equal(seen.worker.blockReason, 'Which database?');
    assert.equal(seen.statusId, 'in-progress');
    const waiting = (await t.api('GET', `/api/v1/spaces/${t.space.id}/issues?waiting=1`, { cookie: t.bea.cookie })).json;
    assert.deepEqual(waiting.tasks.map((x) => x.id), [task.id]);

    // Answered in its harness, it reports again and has a lease once more.
    const again = await agent.call('POST', t.url(task, '/progress'), { body: { text: 'Postgres, then' } });
    assert.equal(again.json.worker.state, 'working');
    assert.ok(Date.parse(again.json.worker.expiresAt) > Date.now());

    await agent.call('POST', t.url(task, '/block'), { body: { reason: 'Stuck again' } });
    await sleep(LEASE_MS * 1.5);
    const released = await t.api('DELETE', t.url(task, '/claim'), { cookie: t.bea.cookie, body: {} });
    assert.equal(released.status, 200);
    assert.equal(released.json.worker, null);
    assert.equal(released.json.statusId, 'todo');
  });

  test('a claim ends once its token is deleted, or its member deactivated, if its agent has no other', async () => {
    const task = await t.issue('Blocked, token gone');
    const agent = await t.agentFor(t.bea, { harness: 'codex', label: 'With no other key' });
    await agent.call('POST', t.url(task, '/claim'), { body: {} });
    await agent.call('POST', t.url(task, '/block'), { body: { reason: 'Which database?' } });
    assert.equal((await t.api('DELETE', `/api/v1/tokens/${agent.id}`, { cookie: t.bea.cookie })).status, 200);
    const seen = (await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json;
    assert.equal(seen.worker, null);
    assert.equal(seen.statusId, 'todo');
    assert.ok(!seen.assigned, 'the claim had assigned it, so it is unassigned');
    const history = (await t.api('GET', t.url(task, '/history'), { cookie: t.bea.cookie })).json.history;
    const [ended, ...more] = history.filter((h) => h.field === 'released');
    assert.deepEqual([ended.actor, ended.actorKind, ended.newValue, more.length], ['Prism', 'system', 'no-token', 0]);

    // With another key, the agent goes on, whether it was working or quiet.
    const [old, renewed] = [await t.agentFor(t.bea, { harness: 'pi', label: 'Renewed' }), await t.agentFor(t.bea, { harness: 'pi', label: 'Renewed' })];
    const kept = await claimed(old, 'Key renewed');
    assert.equal((await t.api('DELETE', `/api/v1/tokens/${old.id}`, { cookie: t.bea.cookie })).status, 200);
    assert.equal((await seenBy(t.bea, kept)).statusId, 'in-progress');
    assert.equal((await renewed.call('POST', t.url(kept, '/progress'), { body: { text: 'Same agent' } })).status, 200);

    const elena = await t.join('Elena', 'member');
    const hers = await t.issue('Blocked, member gone');
    const herAgent = await t.agentFor(elena, { harness: 'pi' });
    await herAgent.call('POST', t.url(hers, '/claim'), { body: {} });
    await herAgent.call('POST', t.url(hers, '/block'), { body: { reason: 'Which one?' } });
    assert.equal((await t.api('PATCH', `/api/v1/users/${elena.id}`, { cookie: t.admin.cookie, body: { active: false } })).status, 200);
    const after = (await t.api('GET', t.url(hers), { cookie: t.bea.cookie })).json;
    assert.equal(after.worker, null);
    assert.equal(after.statusId, 'todo');
  });

  /** Polls the issue the way given, for twice the lease, and says whether the agent still has it. */
  async function keptBy(poll) {
    const task = await t.issue('Polled');
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    assert.equal((await agent.call('POST', t.url(task, '/claim'), { body: {} })).status, 200);
    for (let i = 0; i < 5; i += 1) {
      await sleep(LEASE_MS / 2.5);
      assert.ok((await poll(agent, task)) < 400, `poll ${i + 1} answered`);
    }
    return (await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json.worker?.harness === 'codex';
  }

  test('polling by key keeps it', async () => {
    assert.ok(await keptBy(async (agent, task) => (await agent.call('GET', `/api/v1/issues/${task.key}`)).status));
  });

  test('any call of the agent keeps every issue it holds, even one not about them', async () => {
    assert.ok(await keptBy(async (agent) => (await agent.call('GET', '/api/v1/spaces')).status));

    const one = await t.issue('Held while busy, one');
    const two = await t.issue('Held while busy, two');
    const agent = await t.agentFor(t.bea, { harness: 'codex' });
    for (const task of [one, two]) assert.equal((await agent.call('POST', t.url(task, '/claim'), { body: {} })).status, 200);
    for (let i = 0; i < 5; i += 1) {
      await sleep(LEASE_MS / 2.5);
      assert.equal((await agent.call('GET', `/api/v1/spaces/${t.space.id}/issues?harness=gemini`)).status, 200);
    }
    for (const task of [one, two]) {
      assert.equal((await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json.worker?.harness, 'codex', task.title);
    }
  });

  test('commenting and editing a comment keep it', async () => {
    let comment = null;
    assert.ok(await keptBy(async (agent, task) => {
      if (!comment) {
        const made = await agent.call('POST', t.url(task, '/comments'), { body: { text: 'Still here', type: 'note' } });
        comment = made.json;
        return made.status;
      }
      return (await agent.call('PATCH', t.url(task, `/comments/${comment.id}`), { body: { text: `Still here ${Date.now()}` } })).status;
    }));
  });

  test('the get of the MCP server keeps it', async () => {
    process.env.KANBAN_API_URL = `http://127.0.0.1:${t.server.address().port}/api/v1`;
    const { getTask } = await import('../mcp/kanban-client.js');
    try {
      assert.ok(await keptBy(async (agent, task) => {
        process.env.PRISM_TOKEN = agent.secret;
        const read = await getTask(task.key, t.space.id);
        assert.equal(read.id, task.id);
        assert.equal(read.spaceId, t.space.id);
        return read.error ? 500 : 200;
      }));
    } finally {
      delete process.env.PRISM_TOKEN;
      delete process.env.KANBAN_API_URL;
    }
  });
});

describe('filters of agents', () => {
  let t;
  before(async () => { t = await team(); });
  after(() => t.close());

  const ids = async (query) => (await t.api('GET', `/api/v1/spaces/${t.space.id}/issues?${query}`, { cookie: t.bea.cookie })).json.tasks.map((x) => x.title).sort();

  test('harness, workingFor, claimable and waiting', async () => {
    const free = await t.issue('Free');
    const taken = await t.issue('Taken');
    const asking = await t.issue('Asking');
    const delivered = await t.issue('Delivered');
    await t.issue('Closed', { agentsAllowed: false });
    const first = await t.issue('First');
    await t.issue('Waits', { dependsOn: [first.id] });
    await t.issue('Epic', { type: 'epic' });
    const codex = await t.agentFor(t.bea, { harness: 'codex' });
    const claude = await t.agentFor({ cookie: t.admin.cookie, id: t.admin.id }, { harness: 'claude-code' });

    await codex.call('POST', t.url(taken, '/claim'), { body: {} });
    await claude.call('POST', t.url(asking, '/claim'), { body: {} });
    await claude.call('POST', t.url(asking, '/block'), { body: { reason: 'Which one?' } });
    await codex.call('POST', t.url(delivered, '/claim'), { body: {} });
    await codex.call('POST', t.url(delivered, '/submit'), { body: { prUrl: 'https://github.com/a/b/pull/1' } });

    assert.deepEqual(await ids('claimable=1'), ['First', 'Free']);
    assert.deepEqual(await ids('claimable=true&label='), ['First', 'Free'], 'a flag is true or 1, and an empty label is nothing');
    assert.deepEqual(await ids('claimable=false&harness=claude-code'), ['Asking']);
    assert.deepEqual(await ids('harness=codex'), ['Delivered', 'Taken'], 'working now, or delivered');
    assert.deepEqual(await ids('harness=codex&harness=claude-code'), ['Asking', 'Delivered', 'Taken']);
    assert.deepEqual(await ids(`workingFor=${t.bea.id}`), ['Taken']);
    assert.deepEqual(await ids(`workingFor=${t.admin.id}&workingFor=${t.bea.id}`), ['Asking', 'Taken']);
    assert.deepEqual(await ids('waiting=1'), ['Asking']);
    assert.deepEqual(await ids('claimable=1&harness=codex'), []);
    assert.equal(free.title, 'Free');

    assert.equal((await t.api('GET', `/api/v1/spaces/${t.space.id}/issues?harness=skynet`, { cookie: t.bea.cookie })).status, 400);
    assert.equal((await t.api('GET', `/api/v1/spaces/${t.space.id}/issues?claimable=maybe`, { cookie: t.bea.cookie })).status, 400);

    // The same filters narrow the board, whose columns count only what matches.
    const board = (await t.api('GET', `/api/v1/spaces/${t.space.id}/board?waiting=1`, { cookie: t.bea.cookie })).json;
    assert.equal(board.columns['in-progress'].total, 1);
    assert.equal(board.columns.todo.total, 0);
  });

  test('a saved filter can be of agents', async () => {
    const saved = await t.api('POST', `/api/v1/spaces/${t.space.id}/filters`, { cookie: t.bea.cookie, body: { name: 'Te esperan', filters: { waiting: true } } });
    assert.equal(saved.status, 201, JSON.stringify(saved.json));
    const other = await t.api('POST', `/api/v1/spaces/${t.space.id}/filters`, { cookie: t.bea.cookie, body: { name: 'De Codex', filters: { harness: ['codex'], claimable: false, workingFor: [t.bea.id] } } });
    assert.equal(other.status, 201, JSON.stringify(other.json));
    assert.equal((await t.api('POST', `/api/v1/spaces/${t.space.id}/filters`, { cookie: t.bea.cookie, body: { name: 'Bad', filters: { waiting: 'yes' } } })).status, 400);
    assert.equal((await t.api('POST', `/api/v1/spaces/${t.space.id}/filters`, { cookie: t.bea.cookie, body: { name: 'Bad', filters: { claimable: false } } })).status, 400, 'false filters by nothing');
  });
});

describe('an issue assigned to a harness', () => {
  let t;
  before(async () => { t = await team(); });
  after(() => t.close());

  test('is written by its name, and only an agent of that harness can take it', async () => {
    const forCodex = await t.issue('For Codex', { assigned: 'codex' });
    assert.equal(forCodex.assigned, 'Codex', 'by id, in any case, it is written as the board names it');
    const free = await t.issue('Free for all');
    const codex = await t.agentFor(t.bea, { harness: 'codex' });
    const claude = await t.agentFor(t.bea, { harness: 'claude-code' });

    const ids = async (agent) => (await agent.call('GET', `/api/v1/spaces/${t.space.id}/issues?claimable=1`)).json.tasks.map((x) => x.title).sort();
    assert.deepEqual(await ids(codex), ['For Codex', 'Free for all']);
    assert.deepEqual(await ids(claude), ['Free for all'], 'another harness does not see it as work');
    const people = (await t.api('GET', `/api/v1/spaces/${t.space.id}/issues?claimable=1`, { cookie: t.bea.cookie })).json.tasks.map((x) => x.title).sort();
    assert.deepEqual(people, ['For Codex', 'Free for all'], 'a person sees all that agents can take');

    const refused = await claude.call('POST', t.url(forCodex, '/claim'), { body: {} });
    assert.equal(refused.status, 409);
    assert.match(refused.json.error.message, /for Codex/);

    const taken = await codex.call('POST', t.url(forCodex, '/claim'), { body: {} });
    assert.equal(taken.status, 200, JSON.stringify(taken.json));
    assert.equal(taken.json.assigned, 'Codex', 'it stays for Codex, and its worker says who');
    assert.equal(taken.json.worker.member.name, 'Bea');
    assert.equal(free.assigned, undefined);
  });

  test('can be assigned on update and in bulk, and a person cannot take its name', async () => {
    const task = await t.issue('Later');
    const updated = await t.api('PUT', t.url(task), { cookie: t.bea.cookie, body: { assigned: 'claude code' } });
    assert.equal(updated.status, 200, JSON.stringify(updated.json));
    assert.equal(updated.json.assigned, 'Claude Code');
    const bulk = await t.api('PATCH', `/api/v1/spaces/${t.space.id}/tasks/bulk`, { cookie: t.bea.cookie, body: { ids: [task.id], changes: { assigned: 'CODYNC' } } });
    assert.ok(bulk.status < 300, JSON.stringify(bulk.json));
    const read = (await t.api('GET', t.url(task), { cookie: t.bea.cookie })).json;
    assert.equal(read.assigned, 'Codync');
    assert.equal((await t.api('PUT', t.url(task), { cookie: t.bea.cookie, body: { assigned: 'Other' } })).status, 400, '«Other» names nobody');

    const invite = await t.api('POST', '/api/v1/invites', { cookie: t.admin.cookie, body: { email: 'codex@example.com', role: 'member' } });
    const joined = await t.api('POST', `/api/v1/auth/links/${invite.json.path.split('/').pop()}`, { body: { name: 'Codex', password: PASSWORD } });
    assert.equal(joined.status, 400, 'a harness name is not for people');
  });
});

describe('old assignees that name a harness', () => {
  let t;
  before(async () => { t = await team(); });
  after(() => t.close());

  test('the list of work and the claim agree, however the name was written', async () => {
    const store = t.server._store;
    const old = await t.issue('Old opencode');
    const capital = await t.issue('Capital Pi');
    store.updateTask(t.space.id, old.id, { assigned: 'opencode' });
    store.updateTask(t.space.id, capital.id, { assigned: ' Pi' });
    const claude = await t.agentFor(t.bea, { harness: 'claude-code' });
    const pi = await t.agentFor(t.bea, { harness: 'pi' });
    const ids = async (agent) => (await agent.call('GET', `/api/v1/spaces/${t.space.id}/issues?claimable=1`)).json.tasks.map((x) => x.title).sort();

    assert.deepEqual(await ids(claude), []);
    assert.equal((await claude.call('POST', t.url(old, '/claim'), { body: {} })).status, 409);
    assert.deepEqual(await ids(pi), ['Capital Pi']);
    assert.equal((await pi.call('POST', t.url(capital, '/claim'), { body: {} })).status, 200);

    // With the executor on, «opencode» is the agent Prism runs, not the harness.
    process.env.PRISM_EXECUTOR = '1';
    try {
      assert.deepEqual(await ids(claude), ['Old opencode']);
      assert.equal((await claude.call('POST', t.url(old, '/claim'), { body: {} })).status, 200);
    } finally {
      delete process.env.PRISM_EXECUTOR;
    }
  });

  test('a filter by assignee finds a harness by id or name', async () => {
    const task = await t.issue('Filtered', { assigned: 'Gemini CLI' });
    for (const query of ['assignee=gemini', 'assignee=GEMINI%20CLI']) {
      const found = (await t.api('GET', `/api/v1/spaces/${t.space.id}/issues?${query}`, { cookie: t.bea.cookie })).json.tasks.map((x) => x.id);
      assert.deepEqual(found, [task.id], query);
    }
    const listed = (await t.api('GET', `/api/v1/spaces/${t.space.id}/tasks?assigned=gemini`, { cookie: t.bea.cookie })).json;
    assert.equal(listed.total, 1);
  });
});

describe('harnesses of this installation', () => {
  test('PRISM_HARNESSES adds them before «Other», and they can be assigned', () => {
    const { workerHarnesses, harnessOfAssignee, extraHarnesses } = require('../src/utils/workerHarnesses');
    const before = process.env.PRISM_HARNESSES;
    process.env.PRISM_HARNESSES = 'aider:Aider, goose:Goose ,codex:Codex again,BAD ID:x';
    try {
      const ids = workerHarnesses().map((h) => h.id);
      assert.deepEqual(ids.slice(-3), ['aider', 'goose', 'other']);
      assert.equal(ids.filter((id) => id === 'codex').length, 1, 'one we know is not added twice');
      assert.equal(harnessOfAssignee('aider')?.label, 'Aider');
      assert.equal(harnessOfAssignee('Other'), null);
      assert.equal(harnessOfAssignee('Bea'), null);
    } finally {
      if (before === undefined) delete process.env.PRISM_HARNESSES; else process.env.PRISM_HARNESSES = before;
    }
    assert.deepEqual(extraHarnesses(''), []);
    process.env.PRISM_HARNESSES = 'other:Mine,foo:Other';
    try {
      assert.deepEqual(workerHarnesses().filter((h) => h.id === 'other' || h.id === 'foo'), [{ id: 'other', label: 'Other' }], '«Other» stays one and last');
      assert.equal(harnessOfAssignee('Other'), null);
    } finally {
      if (before === undefined) delete process.env.PRISM_HARNESSES; else process.env.PRISM_HARNESSES = before;
    }
  });
});

describe('a server without accounts, as the tests of the rest start it', () => {
  const { startTestServer } = require('./helpers/server');
  let s;
  before(async () => { s = await startTestServer(); });
  after(() => s.close());

  const open = (method, url, body, actor = 'Pam') => call(s.port, method, url, { body, headers: { 'X-Prism-Actor': actor } });

  test('takes the harness from the body, other if it says none, and the member from the actor', async () => {
    const make = async (title) => (await open('POST', '/api/v1/tasks', { title, type: 'bug' })).json;
    const one = await make('Open one');
    const claimed = await open('POST', `/api/v1/tasks/${one.id}/claim`, { model: 'm' });
    assert.equal(claimed.status, 200, JSON.stringify(claimed.json));
    assert.equal(claimed.json.worker.harness, 'other');
    assert.equal(claimed.json.worker.harnessLabel, 'Other');
    assert.equal(claimed.json.worker.member.name, 'Pam');
    assert.equal(claimed.json.assigned, 'Pam');

    const two = await make('Open two');
    const claimedByCodex = await open('POST', `/api/v1/tasks/${two.id}/claim`, { harness: 'codex', label: 'laptop' });
    assert.equal(claimedByCodex.json.worker.harness, 'codex');
    assert.equal(claimedByCodex.json.worker.label, 'laptop');
    assert.equal((await open('POST', `/api/v1/tasks/${two.id}/claim`, { harness: 'codex', label: 'laptop' })).status, 200, 'the same agent renews');
    const taken = await open('POST', `/api/v1/tasks/${two.id}/claim`, { harness: 'pi' });
    assert.equal(taken.status, 409);
    assert.equal(taken.json.error.worker.harness, 'codex');

    const submitted = await open('POST', `/api/v1/tasks/${one.id}/submit`, { prUrl: 'https://gitlab.com/a/b/-/merge_requests/7' });
    assert.equal(submitted.status, 200);
    assert.equal(submitted.json.lastWorker.pr.number, 7);
    assert.equal((await open('DELETE', `/api/v1/tasks/${two.id}/claim`, { harness: 'codex', label: 'laptop' })).json.worker, null);
  });
});

describe('the rules Prism serves to agents', () => {
  let t;
  before(async () => { t = await team(); });
  after(() => t.close());

  test('an agent reads them as the rest of the API, and they name the tools and their routes', async () => {
    assert.equal((await t.api('GET', '/api/v1/agent-instructions')).status, 401);
    const agent = await t.agentFor(t.bea, { harness: 'hermes', spaceIds: [t.ops.id] });
    const res = await agent.call('GET', '/api/v1/agent-instructions');
    assert.equal(res.status, 200);
    assert.equal(res.json.text, `${baseInstructions()}\n`);
    for (const said of ['kanban_list_spaces', 'spaceId', 'kanban_create_task', 'kanban_claim_task', 'kanban_report_progress', 'kanban_block_task', 'kanban_submit_task',
      'kanban_move_task', 'kanban_add_artifact', 'kanban_read_artifact', 'sourceArtifactId', 'kanban_search_tasks', 'dependsOn', 'parentId', 'dueDate',
      'waitsFor: "process"', '/claim', '/progress', '/block', '/submit', '/move']) {
      assert.ok(res.json.text.includes(said), said);
    }
    assert.equal((await t.api('GET', '/api/v1/agent-instructions', { cookie: t.carlos.cookie })).status, 200);
    // Claude Code cuts a server's instructions at 4,096 characters: room for what an installation adds.
    assert.ok(baseInstructions().length <= 3072, `${baseInstructions().length} characters`);
  });

  test('Prism allows what they say: a delivered card is taken again from To do, and one that depends on it waits until it is Done', async () => {
    const agent = await t.agentFor(t.bea);
    const say = async (method, url, body, status = 200) => {
      const res = await agent.call(method, url, { body });
      assert.equal(res.status, status, `${method} ${url}: ${JSON.stringify(res.json)}`);
      return res.json;
    };
    const tasks = `/api/v1/spaces/${t.space.id}/tasks`;
    const card = await say('POST', tasks, { title: 'Report', type: 'chore' }, 201);
    const deliver = async (work) => {
      await say('POST', t.url(card, '/claim'), {});
      return say('POST', t.url(card, '/submit'), work);
    };

    // Delivered, Done or in review, the same agent takes it again once it is in To do.
    assert.equal((await deliver({ summary: 'Written' })).category, 'done');
    await say('POST', t.url(card, '/claim'), {}, 409);
    await say('PUT', t.url(card, '/move'), { to: 'todo' });
    assert.equal((await deliver({ prUrl: 'https://github.com/acme/web/pull/7', summary: 'A PR now' })).statusId, 'in-review');
    await say('PUT', t.url(card, '/move'), { to: 'todo' });

    // A card that depends on it, for something new or for whoever approves it, waits until it is Done.
    const next = await say('POST', tasks, { title: 'Approve it', type: 'chore', assigned: 'Bea', dependsOn: [card.key] }, 201);
    await say('POST', t.url(next, '/claim'), {}, 409);
    await deliver({ summary: 'Corrected' });
    await say('POST', t.url(next, '/claim'), {});
  });

  test('nobody writes them through the API', async () => {
    const agent = await t.agentFor(t.bea);
    assert.equal((await agent.call('POST', '/api/v1/agent-instructions', { body: {} })).status, 403);
    assert.equal((await t.api('PUT', '/api/v1/agent-instructions', { cookie: t.admin.cookie, body: {} })).status, 405);
  });

  test('what the installation adds goes after them, as soon as its file is there', async () => {
    const file = path.join(t.dataDir, 'agent-instructions.md');
    fs.writeFileSync(file, 'Friction with Prism goes to the space «Prism beta» (PB).\n');
    try {
      const { text } = (await t.api('GET', '/api/v1/agent-instructions', { cookie: t.bea.cookie })).json;
      assert.ok(text.startsWith(baseInstructions()));
      assert.ok(text.endsWith('## On this Prism\n\nFriction with Prism goes to the space «Prism beta» (PB).\n'));
    } finally {
      fs.rmSync(file);
    }
    assert.equal((await t.api('GET', '/api/v1/agent-instructions', { cookie: t.bea.cookie })).json.text, `${baseInstructions()}\n`);
  });

  test('when what the installation adds cannot be read, the rules still go out', async () => {
    const file = path.join(t.dataDir, 'agent-instructions.md');
    fs.mkdirSync(file);
    try {
      const res = await t.api('GET', '/api/v1/agent-instructions', { cookie: t.bea.cookie });
      assert.equal(res.status, 200);
      assert.equal(res.json.text, `${baseInstructions()}\n`);
    } finally {
      fs.rmSync(file, { recursive: true });
    }
  });
});
