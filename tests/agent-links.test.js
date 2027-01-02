'use strict';

/**
 * The links that connect an agent (PB-141): one use, a while, only for whoever may have agents,
 * and never an agent left without a key.
 * Run with: node --test tests/agent-links.test.js
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs   = require('fs');
const os   = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const { startServer } = require('../server');
const { plainLine } = require('../src/utils/plainText');

const PASSWORD = 'correct horse battery';
const HERE = { computer: 'laptop' };
const CLAUDE = { harness: 'claude-code', folder: 'app' };

let root, server, base, db, ana, bea, carlos;

async function call(method, url, { body, cookie, token } = {}) {
  const res = await fetch(`${base}${url}`, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...(token && { Authorization: `Bearer ${token}` }) },
  });
  return { status: res.status, json: await res.json(), headers: res.headers, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const as = (who) => (method, url, body) => call(method, `/api/v1${url}`, { body, ...(typeof who === 'string' ? { token: who } : who) });
const anyone = as({});
const makeLink = async (who = ana, body = {}) => (await as(who)('POST', '/agent-links', body)).json;
const use = (code, agents = [CLAUDE], computer = HERE.computer) => anyone('POST', '/agent-links/use', { code, agents, computer });
const works = async (token) => (await as(token)('GET', '/auth/status')).status === 200;
const connect = async (who, agent = CLAUDE, link = {}) => {
  const { code } = await makeLink(who, link);
  const made = (await use(code, [agent])).json.agents[0];
  assert.ok(await works(made.token));
  return { ...made, label: labelOf(made.token) };
};
const agentsOf = async (who) => (await as(who)('GET', '/tokens')).json.filter((t) => t.kind === 'agent');
const labelOf = (token) => db.prepare('SELECT label FROM api_tokens WHERE token_hash = ?').get(createHash('sha256').update(token).digest('hex'))?.label;
const errorOf = ({ status, json }) => [status, json.error?.code];
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-links-'));
  server = startServer({ port: 0, dataDir: path.join(root, 'data'), silent: true });
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  const setupCode = fs.readFileSync(path.join(root, 'data', 'setup-code'), 'utf8').trim();
  const first = await anyone('POST', '/auth/setup', { name: 'Ana', email: 'ana@example.com', password: PASSWORD, setupCode });
  ana = { cookie: first.cookie, id: first.json.user.id };
  const join = async (name, role) => {
    const invite = await as(ana)('POST', '/invites', { email: `${name}@example.com`, role });
    const res = await anyone('POST', `/auth/links/${invite.json.path.split('/').pop()}`, { name, password: PASSWORD });
    return { cookie: res.cookie, id: res.json.user.id };
  };
  bea = await join('Bea', 'member');
  carlos = await join('Carlos', 'viewer');
  db = new Database(path.join(root, 'data', fs.readdirSync(path.join(root, 'data')).find((f) => f.endsWith('.db'))));
});
after(async () => {
  db.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  server._store.close();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('making a link', () => {
  test('for whoever works on the board, signed in: not for who only looks, nor with a token', async () => {
    assert.equal((await as(bea)('POST', '/agent-links', {})).status, 201);
    assert.equal((await as(carlos)('POST', '/agent-links', {})).status, 403);
    assert.equal((await anyone('POST', '/agent-links', {})).status, 401);
    const personal = (await as(ana)('POST', '/tokens', { name: 'script', access: 'full', days: 30 })).json.secret;
    const agent = (await connect(ana, { harness: 'codex', folder: 'x' })).token;
    const { id } = await makeLink(ana);
    for (const token of [personal, agent]) {
      assert.equal((await as(token)('POST', '/agent-links', {})).status, 403);
      assert.equal((await as(token)('GET', `/agent-links/${id}`)).status, 403);
      assert.equal((await as(token)('PATCH', `/agent-links/${id}`, { days: 365 })).status, 403);
    }
  });

  test('the database has its hash, never the code, and no answer is kept on the way', async () => {
    const res = await as(ana)('POST', '/agent-links', {});
    assert.match(res.json.code, /^[\w-]{22}$/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.ok(!JSON.stringify(db.prepare('SELECT * FROM agent_links').all()).includes(res.json.code));
    const minutes = (Date.parse(res.json.expiresAt) - Date.now()) / 60_000;
    assert.ok(minutes > 29 && minutes <= 30);
  });

  test('changing what it gives leaves the line already copied working, until it is used', async () => {
    const space = (await as(ana)('POST', '/spaces', { name: 'Only this' })).json;
    const { id, code } = await makeLink(ana);
    assert.equal((await as(bea)('PATCH', `/agent-links/${id}`, { days: 30 })).status, 404, 'of somebody else');
    assert.equal((await as(ana)('PATCH', `/agent-links/${id}`, { spaceIds: ['nowhere'] })).status, 400);
    assert.equal((await as(ana)('PATCH', `/agent-links/${id}`, { spaceIds: [space.id], days: 30 })).status, 200);
    const { token } = (await use(code, [{ harness: 'pi', folder: 'limited' }])).json.agents[0];
    assert.deepEqual((await as(token)('GET', '/spaces')).json.map((s) => s.id), [space.id]);
    assert.equal((await as(token)('GET', '/spaces/default/tasks')).status, 403);
    const listed = (await agentsOf(ana)).find((t) => t.label === 'limited');
    assert.equal(Math.round((Date.parse(listed.expiresAt) - Date.now()) / 864e5), 30);
    assert.equal((await as(ana)('PATCH', `/agent-links/${id}`, { days: 365 })).status, 404, 'used');
  });

  test('five at once: one more, and the oldest stops', async () => {
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await makeLink(bea)).code);
    const seen = await Promise.all(codes.map((code) => anyone('POST', '/agent-links/look', { code })));
    assert.deepEqual(seen.map((r) => r.status), [404, 200, 200, 200, 200, 200]);
  });
});

describe('using it', () => {
  test('looking says whose it is and does not use it; using it does, once', async () => {
    const { code } = await makeLink(ana);
    assert.deepEqual((await anyone('POST', '/agent-links/look', { code })).json, { person: 'Ana' });
    assert.deepEqual((await anyone('POST', '/agent-links/look', { code })).json, { person: 'Ana' });
    assert.equal((await use(code)).status, 200);
    assert.deepEqual(errorOf(await use(code)), [410, 'LINK_USED']);
    assert.deepEqual(errorOf(await anyone('POST', '/agent-links/look', { code })), [410, 'LINK_USED']);
  });

  test('of many at once, one gets a key', async () => {
    const { id, code } = await makeLink(ana);
    const all = await Promise.all(Array.from({ length: 8 }, () => use(code, [{ harness: 'codex', folder: 'race' }])));
    assert.deepEqual(all.map((r) => r.status).sort(), [200, ...Array(7).fill(410)]);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM api_tokens WHERE link_id = ?').get(id).n, 1);
  });

  test('a request that is not right does not use it', async () => {
    const { code } = await makeLink(ana);
    for (const agents of [undefined, [], [{ harness: 'cursor', folder: 'x' }], [CLAUDE, CLAUDE], [null], 'claude-code']) {
      assert.deepEqual(errorOf(await anyone('POST', '/agent-links/use', { code, agents })), [400, 'VALIDATION_ERROR']);
    }
    assert.equal((await use(code)).status, 200);
  });

  test('not once its time has passed', async () => {
    const { id, code } = await makeLink(ana);
    db.prepare('UPDATE agent_links SET expires_at = ? WHERE id = ?').run(ago(1), id);
    assert.deepEqual(errorOf(await use(code)), [410, 'LINK_EXPIRED']);
  });

  test('nor once its person lost the access, or set a new password', async () => {
    const dani = await as(ana)('POST', '/invites', { email: 'dani@example.com', role: 'member' });
    const joined = await anyone('POST', `/auth/links/${dani.json.path.split('/').pop()}`, { name: 'Dani', password: PASSWORD });
    const user = { cookie: joined.cookie };
    const { id } = joined.json.user;
    const gone = async (change) => {
      const { code } = await makeLink(user);
      await change();
      assert.deepEqual(errorOf(await use(code)), [404, 'LINK_UNKNOWN']);
    };
    await gone(() => as(ana)('PATCH', `/users/${id}`, { role: 'viewer' }));
    await as(ana)('PATCH', `/users/${id}`, { role: 'member' });
    await gone(async () => {
      const reset = await as(ana)('POST', `/users/${id}/reset-link`);
      const back = await anyone('POST', `/auth/links/${reset.json.path.split('/').pop()}`, { password: PASSWORD });
      user.cookie = back.cookie;
    });
    await gone(() => as(ana)('PATCH', `/users/${id}`, { active: false }));
  });

  test('what the agent may do is what any agent may, and its texts come clean', async () => {
    const { code } = await makeLink(ana);
    const { json } = await use(code, [{ harness: 'hermes', folder: 'a\u202eb\n\u001b[31mc' + 'x'.repeat(90) }], ' mac\u2028book ');
    const [{ token }] = json.agents;
    const { user } = (await as(token)('GET', '/auth/status')).json;
    const label = labelOf(token);
    assert.equal(label, plainLine(label, 50));
    assert.ok(label.startsWith('a b [31mc') && [...label].length === 50);
    assert.equal(user.role, 'member', 'never an admin, as its person');
    assert.equal((await as(token)('GET', '/tokens')).status, 403);
    assert.equal(db.prepare('SELECT computer FROM api_tokens WHERE label = ?').get(label).computer, 'mac book');
  });

  test('wrong codes stop an address after a while, and a good one still goes through', async () => {
    for (let i = 0; i < 25; i++) await anyone('POST', '/agent-links/look', { code: `nope-${i}` });
    const res = await anyone('POST', '/agent-links/look', { code: 'nope' });
    assert.equal(res.status, 429);
    assert.equal(res.headers.get('retry-after'), '3600');
    assert.equal((await use((await makeLink(ana)).code)).status, 200);
  });
});

describe('the key it gives', () => {
  test('the screen sees who got a key, whether it has used it, and what it took', async () => {
    const { id, code } = await makeLink(bea);
    const look = async () => (await as(bea)('GET', `/agent-links/${id}`)).json.agents;
    assert.deepEqual(await look(), []);
    const { token } = (await use(code, [{ harness: 'pi', folder: 'harbor' }], 'mac')).json.agents[0];
    assert.deepEqual((await look()).map((a) => [a.folder, a.ready]), [['harbor', false]]);
    assert.ok(!(await agentsOf(bea)).some((t) => t.label === 'harbor'));
    await works(token);
    const [agent] = await look();
    assert.deepEqual({ ...agent, id: null }, { id: null, harness: 'pi', harnessLabel: 'pi', folder: 'harbor', computer: 'mac', ready: true, issue: null });
    assert.ok((await agentsOf(bea)).some((t) => t.id === agent.id));
    const task = (await as(bea)('POST', '/spaces/default/tasks', { title: 'Check the links', type: 'chore' })).json;
    assert.equal((await as(token)('POST', `/spaces/default/tasks/${task.id}/claim`, {})).status, 200);
    assert.deepEqual((await look())[0].issue, { id: task.id, key: task.key, title: 'Check the links' });
    assert.equal((await as(ana)('GET', `/agent-links/${id}`)).status, 404, 'of somebody else');
  });

  test('ending the link ends every key it gave, also one that nobody has used yet', async () => {
    const { id, code } = await makeLink(ana);
    const [one, other] = (await use(code, [{ harness: 'pi', folder: 'taken' }, { harness: 'codex', folder: 'taken' }])).json.agents;
    assert.ok(await works(one.token));
    assert.deepEqual(errorOf(await as(bea)('DELETE', `/agent-links/${id}`)), [404, 'NOT_FOUND']);
    assert.equal((await as(one.token)('DELETE', `/agent-links/${id}`)).status, 403);
    assert.equal((await as(ana)('DELETE', `/agent-links/${id}`)).status, 200);
    assert.ok(!(await works(one.token)) && !(await works(other.token)));
  });

  test('one not used yet takes no name, and keeps nothing of an agent that was disconnected', async () => {
    await connect(ana, { harness: 'hermes', folder: 'called' });
    const { id } = (await agentsOf(ana)).find((t) => t.label === 'called');
    await as(ana)('PUT', `/tokens/${id}/webhook`, { url: 'https://example.com/hook', key: 'k'.repeat(20) });
    await use((await makeLink(ana)).code, [{ harness: 'hermes', folder: 'called' }]);
    await as(ana)('DELETE', `/tokens/${id}`);
    const again = await connect(ana, { harness: 'hermes', folder: 'called' });
    assert.equal(again.label, 'called');
    assert.equal((await agentsOf(ana)).find((t) => t.label === 'called').webhook, null);
  });

  test('nobody uses it in ten minutes: it stops', async () => {
    const { code } = await makeLink(ana);
    const { token } = (await use(code, [{ harness: 'pi', folder: 'late' }])).json.agents[0];
    db.prepare('UPDATE api_tokens SET created_at = ? WHERE name = ?').run(ago(11), 'late');
    assert.ok(!(await works(token)));
    await connect(ana, { harness: 'pi', folder: 'other' });
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM api_tokens WHERE name = ?').get('late').n, 0);
  });

  test('connecting it again: the old key goes when the new one is used, and not before', async () => {
    const first = await connect(ana, { harness: 'claude-code', folder: 'again' });
    const task = (await as(ana)('POST', '/spaces/default/tasks', { title: 'Mine', type: 'chore' })).json;
    await as(first.token)('POST', `/spaces/default/tasks/${task.id}/claim`, {});
    const { id } = (await agentsOf(ana)).find((t) => t.label === 'again');
    await as(ana)('PATCH', `/tokens/${id}`, { label: 'Night shift' });

    const { code } = await makeLink(ana);
    const second = (await use(code, [{ harness: 'claude-code', folder: 'again', keys: [first.token] }])).json.agents[0];
    assert.equal(labelOf(second.token), 'Night shift', 'the name its person gave it');
    assert.ok(await works(first.token), 'the answer may have been lost');
    assert.ok(await works(second.token));
    assert.ok(!(await works(first.token)));
    assert.equal((await agentsOf(ana)).filter((t) => t.label === 'Night shift').length, 1);
    const held = (await as(ana)('GET', `/spaces/default/tasks/${task.id}`)).json;
    assert.equal(held.worker?.label, 'Night shift');
    assert.equal((await as(second.token)('POST', `/spaces/default/tasks/${task.id}/progress`, { text: 'On it' })).status, 200);
  });

  test('a key of somebody else, or of another harness, is not replaced', async () => {
    const hers = await connect(bea, { harness: 'codex', folder: 'hers' });
    const mine = await connect(ana, { harness: 'codex', folder: 'mine' });
    await connect(ana, { harness: 'codex', folder: 'new', keys: [hers.token] });
    await connect(ana, { harness: 'pi', folder: 'new', keys: [mine.token] });
    assert.ok(await works(hers.token));
    assert.ok(await works(mine.token));
  });

  test('two folders called alike are two agents', async () => {
    const one = await connect(bea, { harness: 'claude-code', folder: 'site' });
    const two = await connect(bea, { harness: 'claude-code', folder: 'site' });
    assert.deepEqual([one.label, two.label], ['site', 'site 2']);
  });

  test('also when both got their keys before either used it', async () => {
    const keys = [];
    for (let i = 0; i < 2; i++) keys.push((await use((await makeLink(bea)).code, [{ harness: 'pi', folder: 'twin' }])).json.agents[0].token);
    for (const key of keys) assert.ok(await works(key));
    assert.deepEqual(keys.map(labelOf), ['twin', 'twin 2']);
  });

  test('after a try that did not finish, the next one is still the same agent, and ends the key it used', async () => {
    const first = await connect(ana, { harness: 'codex', folder: 'retry' });
    const lost = (await use((await makeLink(ana)).code, [{ harness: 'codex', folder: 'retry', keys: [first.token] }])).json.agents[0].token;
    const last = await connect(ana, { harness: 'codex', folder: 'retry', keys: [lost, first.token] });
    assert.equal(last.label, 'retry');
    assert.ok(!(await works(first.token)) && !(await works(lost)));
  });

  test('disconnecting an agent also ends the key that was to take the place of its own', async () => {
    const first = await connect(ana, { harness: 'codex', folder: 'gone' });
    const next = (await use((await makeLink(ana)).code, [{ harness: 'codex', folder: 'gone', keys: [first.token] }])).json.agents[0].token;
    await as(ana)('DELETE', `/tokens/${(await agentsOf(ana)).find((t) => t.label === 'gone').id}`);
    assert.ok(!(await works(next)));
  });
});

describe('another name', () => {
  test('for an agent of theirs, signed in, and one no other has', async () => {
    const { token } = await connect(bea, { harness: 'hermes', folder: 'ops' });
    await connect(bea, { harness: 'hermes', folder: 'ops-two' });
    const { id } = (await agentsOf(bea)).find((t) => t.label === 'ops');
    const rename = (who, label) => as(who)('PATCH', `/tokens/${id}`, { label });
    assert.equal((await rename(ana, 'x')).status, 404);
    assert.equal((await rename(token, 'x')).status, 403);
    assert.deepEqual(errorOf(await rename(bea, 'ops-two')), [409, 'NAME_TAKEN']);
    for (const label of ['', '  ', 'x'.repeat(51), 7]) assert.equal((await rename(bea, label)).status, 400);
    assert.equal((await rename(bea, ' Ops  desk ')).json.label, 'Ops desk');
  });

  test('what it does, what waits and where it is called go with it', async () => {
    const first = await connect(bea, { harness: 'codex', folder: 'asks' });
    const other = await connect(bea, { harness: 'codex', folder: 'loses' });
    const made = async (title) => (await as(bea)('POST', '/spaces/default/tasks', { title, type: 'chore' })).json;
    const asked = await made('Asked');
    await as(first.token)('POST', `/spaces/default/tasks/${asked.id}/claim`, {});
    assert.equal((await as(first.token)('POST', `/spaces/default/tasks/${asked.id}/block`, { reason: 'Which?', waitsFor: 'Bea' })).status, 200);
    const lost = await made('Lost');
    await as(other.token)('POST', `/spaces/default/tasks/${lost.id}/claim`, {});
    db.prepare('UPDATE task_claims SET expires_at = ? WHERE task_id = ?').run(ago(1), lost.id);
    assert.equal((await as(first.token)('POST', `/spaces/default/tasks/${lost.id}/claim`, {})).status, 200);
    const list = await agentsOf(bea);
    const idOf = (label) => list.find((t) => t.label === label).id;
    db.prepare("INSERT INTO agent_webhooks (user_id, harness, label, url, key, prism_url) VALUES (?, 'codex', 'asks', 'https://example.com', 'k', 'x')").run(bea.id);
    db.prepare("INSERT INTO webhook_deliveries (id, user_id, harness, label, task_id, kind, by_name, created_at, next_at) VALUES ('d', ?, 'codex', 'asks', ?, 'answered', 'Bea', 'x', '9999')").run(bea.id, asked.id);

    assert.equal((await as(bea)('PATCH', `/tokens/${idOf('asks')}`, { label: 'Asker' })).status, 200);
    assert.equal((await as(bea)('PATCH', `/tokens/${idOf('loses')}`, { label: 'Loser' })).status, 200);
    assert.equal((await agentsOf(bea)).find((t) => t.label === 'Asker').webhook.url, 'https://example.com');
    assert.equal(db.prepare("SELECT label FROM webhook_deliveries WHERE id = 'd'").get().label, 'Asker');
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    await as(bea)('POST', `/spaces/default/tasks/${asked.id}/answer`, { text: 'The blue one' });
    const waiting = (await as(first.token)('GET', '/waiting')).json;
    assert.ok(JSON.stringify(waiting).includes('The blue one'), 'its answer still finds it');
    assert.ok(JSON.stringify((await as(other.token)('GET', '/waiting')).json).includes(lost.id), 'and it still hears of what it lost');
  });
});
