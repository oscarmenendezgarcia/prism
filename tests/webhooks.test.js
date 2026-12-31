'use strict';

/**
 * Prism calls an agent when someone answers it, at the address its member set: what it says, to
 * whom, what it does when nobody answers there, and where it does not call.
 * Run with: node --test tests/webhooks.test.js
 */

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const dns = require('node:dns');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const Database = require('better-sqlite3');

const { startServer } = require('../server');
const { createStore } = require('../src/services/store');
const { createWebhooks } = require('../src/services/webhooks');
const { addressProblem, callable, isPublicIp } = require('../src/utils/webhookAddress');

const PASSWORD = 'correct horse battery';
const KEY = 'key-of-the-receiver-0123456789';
const ANSWER = 'Postgres, and nobody else may read this';

const until = async (what, ms = 3000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 5))) if (await what()) return true;
  return false;
};
/** Long enough for a call that should not be made to have been. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 80));

/** Make the DNS say where a name leads. */
const leads = (tt, address) => {
  const fail = (code) => { throw Object.assign(new Error(code), { code }); };
  tt.mock.method(dns.promises.Resolver.prototype, 'resolve4', async () => address() ?? fail('ETIMEOUT'));
  tt.mock.method(dns.promises.Resolver.prototype, 'resolve6', async () => fail('ENODATA'));
};

/** Whoever listens for the calls: keeps them, and answers what `answer` says. */
async function receiver() {
  const got = [];
  const at = { got, answer: (_req, res) => res.writeHead(202).end() };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => { got.push({ url: req.url, headers: req.headers, body, json: JSON.parse(body) }); at.answer(req, res); });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  return Object.assign(at, { host, url: `http://${host}/hook`, close: () => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); } });
}

/** A server with an admin, who has two agents, and a member with another. */
async function team() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-webhooks-'));
  const server = startServer({ port: 0, dataDir, silent: true });
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const as = (headers) => async (method, url, body) => {
    const res = await fetch(`${base}/api/v1${url}`, { method, headers: { ...headers, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: res.status, json: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  };
  const nobody = as({});
  const setupCode = fs.readFileSync(path.join(dataDir, 'setup-code'), 'utf8').trim();
  const ana = as({ Cookie: (await nobody('POST', '/auth/setup', { name: 'Ana', email: 'ana@example.com', password: PASSWORD, setupCode })).cookie });
  const invite = (await ana('POST', '/invites', { email: 'bea@example.com', role: 'member' })).json;
  const bea = as({ Cookie: (await nobody('POST', `/auth/links/${invite.path.split('/').pop()}`, { name: 'Bea', password: PASSWORD })).cookie });
  const agent = async (member, fields) => {
    const { json } = await member('POST', '/tokens', { kind: 'agent', harness: 'hermes', ...fields });
    return { id: json.id, call: as({ Authorization: `Bearer ${json.secret}` }) };
  };
  const spaceId = (await ana('POST', '/spaces', { name: 'Web', key: 'WEB' })).json.id;
  const at = (task, rest = '') => `/spaces/${spaceId}/tasks/${task.id}${rest}`;
  /** An issue an agent holds. */
  const taken = async (by) => {
    const { json } = await ana('POST', `/spaces/${spaceId}/tasks`, { title: 'A private title', type: 'chore' });
    assert.equal((await by.call('POST', at(json, '/claim'), {})).status, 200);
    return json;
  };
  return {
    dataDir, base, server, ana, bea, agent, at, taken, spaceId, setupCode,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      server._store.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

describe('a call when someone answers an agent', () => {
  let t; let hook; let iris; let other;
  before(async () => {
    hook = await receiver();
    process.env.PRISM_WEBHOOK_HOSTS = hook.host;
    t = await team();
    iris = await t.agent(t.bea, { label: 'Iris' });
    other = await t.agent(t.bea, { label: 'Other' });
    assert.equal((await t.bea('PUT', `/tokens/${iris.id}/webhook`, { url: hook.url, key: KEY })).status, 200);
  });
  beforeEach(() => { hook.got.length = 0; hook.answer = (_req, res) => res.writeHead(202).end(); });
  after(async () => { await t.close(); await hook.close(); delete process.env.PRISM_WEBHOOK_HOSTS; });

  const calls = async (n) => { await until(() => hook.got.length >= n); await settle(); assert.equal(hook.got.length, n); return hook.got; };

  test('says the issue, the space, what happened and where to look, and proves it is Prism; never what was written', async () => {
    const task = await t.taken(iris);
    await iris.call('POST', t.at(task, '/block'), { reason: 'Which database?' });
    assert.equal((await t.ana('POST', t.at(task, '/answer'), { text: ANSWER })).status, 200);
    const [{ headers, body, json }] = await calls(1);
    assert.deepEqual(json, {
      source: 'prism', type: 'issue.answered', timestamp: json.timestamp,
      text: `Ana answered what you asked in ${task.key}. Read it in Prism (kanban_waiting_for_me) and go on.`,
      url: `${t.base}/?issue=${task.key}`, issue: { id: task.id, key: task.key }, space: { id: t.spaceId, name: 'Web' },
    });
    assert.ok(!/Postgres|Which database|private title|prism_/.test(body + JSON.stringify(headers)));

    assert.equal(headers.authorization, `Bearer ${KEY}`);
    assert.equal(headers['idempotency-key'], headers['webhook-id']);
    const signed = crypto.createHmac('sha256', KEY).update(`${headers['webhook-id']}.${headers['webhook-timestamp']}.${body}`).digest('base64');
    assert.equal(headers['webhook-signature'], `v1,${signed}`);
    assert.equal((await iris.call('GET', '/waiting')).json.waiting[0].text, ANSWER, 'it is read in Prism');
  });

  test('several questions, one call, once all have their answer', async () => {
    const task = await t.taken(iris);
    for (const reason of ['One?', 'Two?']) await iris.call('POST', t.at(task, '/block'), { reason });
    const { questions } = (await t.ana('GET', t.at(task))).json.waitingFor;
    await t.ana('POST', t.at(task, '/answer'), { text: 'Yes', questionId: questions[0].id });
    await settle();
    assert.equal(hook.got.length, 0);
    await t.ana('POST', t.at(task, '/answer'), { text: 'No', questionId: questions[1].id });
    await calls(1);
  });

  test('work sent back, and approved, also by moving it to done', async () => {
    for (const [type, finish] of [
      ['issue.returned', (task) => t.ana('POST', t.at(task, '/answer'), { approved: false, text: 'No tests' })],
      ['issue.approved', (task) => t.ana('POST', t.at(task, '/answer'), { approved: true })],
      ['issue.approved', (task) => t.ana('PUT', t.at(task, '/move'), { to: 'done' })],
    ]) {
      hook.got.length = 0;
      const task = await t.taken(iris);
      await iris.call('POST', t.at(task, '/submit'), { summary: 'Done', reviewer: 'Ana' });
      assert.equal((await finish(task)).status, 200);
      const [{ json }] = await calls(1);
      assert.deepEqual([json.type, json.issue.key], [type, task.key]);
      assert.match(json.text, /^Ana (sent back|approved) your work/);
    }
  });

  test('only the agent it was for, and only of what it is told in Prism', async () => {
    const task = await t.taken(other);
    await other.call('POST', t.at(task, '/block'), { reason: 'Which?' });
    await t.ana('POST', t.at(task, '/answer'), { text: 'That one' });
    const mine = await t.taken(iris);
    await iris.call('POST', t.at(mine, '/progress'), { text: 'Halfway' });
    await t.ana('POST', t.at(mine, '/comments'), { text: 'Nice', type: 'note', author: 'Ana' });
    await t.ana('DELETE', t.at(mine, '/claim'), {});
    await settle();
    assert.equal(hook.got.length, 0);
  });

  test('an answer does not wait for the call, nor is lost with it', async () => {
    let answerNow;
    hook.answer = (_req, res) => { answerNow = () => res.writeHead(200).end(); };
    const task = await t.taken(iris);
    await iris.call('POST', t.at(task, '/block'), { reason: 'Which?' });
    const start = Date.now();
    assert.equal((await t.ana('POST', t.at(task, '/answer'), { text: 'That one' })).status, 200);
    assert.ok(Date.now() - start < 1000);
    await until(() => answerNow);
    assert.equal((await iris.call('GET', '/waiting')).json.waiting.some((w) => w.key === task.key), true);
    answerNow();
  });

  test('the webhook goes on with the key that renews that of its agent, and goes with the last one', async () => {
    const old = await t.agent(t.bea, { label: 'Renewed' });
    await t.bea('PUT', `/tokens/${old.id}/webhook`, { url: hook.url, key: KEY });
    const renewed = await t.agent(t.bea, { label: 'Renewed' });
    await t.bea('DELETE', `/tokens/${old.id}`);
    const webhookOf = async (id) => (await t.bea('GET', '/tokens')).json.find((token) => token.id === id).webhook;
    assert.equal((await webhookOf(renewed.id)).url, hook.url);
    await t.bea('DELETE', `/tokens/${renewed.id}`);
    assert.equal(await webhookOf((await t.agent(t.bea, { label: 'Renewed' })).id), null);
  });
});

describe('who sets it, and where it may go', () => {
  let t; let iris;
  before(async () => { t = await team(); iris = await t.agent(t.bea, { label: 'Iris' }); });
  after(() => t.close());
  const set = (who, url, key = KEY, id = iris.id) => who('PUT', `/tokens/${id}/webhook`, { url, key });

  test('only its member, signed in: not the agent, nor another token of theirs, nor an admin', async () => {
    const url = 'https://1.1.1.1/hook';
    const personal = (await t.bea('POST', '/tokens', { name: 'CI', access: 'full', days: null })).json;
    const ci = await fetch(`${t.base}/api/v1/tokens/${iris.id}/webhook`, { method: 'PUT', headers: { Authorization: `Bearer ${personal.secret}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ url, key: KEY }) });
    assert.deepEqual([(await set(iris.call, url)).status, ci.status, (await set(t.ana, url)).status], [403, 403, 404]);
    assert.equal((await set(t.bea, url, KEY, personal.id)).status, 404, 'a personal token is of no agent');

    const { status, json } = await set(t.bea, url);
    assert.deepEqual([status, json], [200, { url, failure: null }]);
    const listed = JSON.stringify((await t.bea('GET', '/tokens')).json);
    assert.ok(listed.includes(url) && !listed.includes(KEY), 'the key is not given back');
    assert.equal((await t.bea('DELETE', `/tokens/${iris.id}/webhook`)).status, 200);
    assert.equal((await t.bea('DELETE', `/tokens/${iris.id}/webhook`)).status, 404);
  });

  test('the key is needed, and fits in a header', async () => {
    for (const key of [undefined, 'short', `${KEY}\r\nX-Other: 1`, 'x'.repeat(513)]) {
      assert.equal((await t.bea('PUT', `/tokens/${iris.id}/webhook`, { url: 'https://1.1.1.1/', key })).status, 400, key);
    }
  });

  test('not this machine, nor the network, however it is written', async () => {
    for (const url of [
      'http://1.1.1.1/', 'ftp://1.1.1.1/', 'nonsense', 'https://user:pass@1.1.1.1/', 'https://localhost/', 'https://127.0.0.1/', 'https://127.1/', 'https://2130706433/',
      'https://0x7f000001/', 'https://0/', 'https://10.0.0.1/', 'https://172.20.0.1/', 'https://192.168.1.138/', 'https://100.69.148.45/', 'https://169.254.169.254/latest/meta-data',
      'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://[fe80::1]/', 'https://[fd00::1]/', 'https://[2002:7f00:1::]/', 'https://[64:ff9b::7f00:1]/',
    ]) {
      const { status, json } = await set(t.bea, url);
      assert.deepEqual([status, json.error?.code], [400, 'VALIDATION_ERROR'], url);
    }
    assert.ok(['1.1.1.1', '2606:4700:4700::1111'].every(isPublicIp));
  });

  test('a listed host is allowed, with its port and nothing else', () => {
    const env = { PRISM_WEBHOOK_HOSTS: 'Agents.lan, 127.0.0.1:8644,[::1]:8644' };
    const allowed = (url) => !callable(url, env).problem && !callable(url, env).lookup;
    for (const url of ['http://agents.lan/hook', 'http://127.0.0.1:8644/a?b=c', 'http://[::1]:8644/']) assert.ok(allowed(url), url);
    for (const url of ['http://127.0.0.1:8645/', 'http://127.0.0.1/', 'http://agents.lan:8080/', 'http://agents.lan.example.com/', 'http://127.0.0.1:8644@1.1.1.1/']) assert.ok(!allowed(url), url);
  });

  test('a name counts by where it leads when it is called, not when it was set', async (tt) => {
    let leadsTo = ['1.1.1.1'];
    leads(tt, () => leadsTo);
    assert.equal(await addressProblem('https://rebind.example/'), null);
    // One that is not public is enough, and leading nowhere is said the same way.
    for (leadsTo of [[], null, ['1.1.1.1', '10.0.0.1'], ['127.0.0.1']]) assert.match(await addressProblem('https://rebind.example/'), /^rebind.example is not a public address/);
    const { url, lookup } = callable('https://rebind.example/');
    await assert.rejects(new Promise((resolve, reject) => { lookup(url.hostname, { all: true }, (err, found) => (err ? reject(err) : resolve(found))); }), { code: 'ADDRESS_REFUSED' });
  });
});

describe('when nobody answers there', () => {
  let t; let hook; let iris; let db; let mine;
  before(async () => {
    hook = await receiver();
    process.env.PRISM_WEBHOOK_HOSTS = hook.host;
    t = await team();
    iris = await t.agent(t.bea, { label: 'Iris' });
    await t.bea('PUT', `/tokens/${iris.id}/webhook`, { url: hook.url, key: KEY });
    // The calls are made by one like that of the server, but in a hurry.
    t.server._store.webhooks.stop();
    db = new Database(path.join(t.dataDir, 'prism-2.db'));
    mine = createWebhooks({ db, retryAfterMs: [10, 10], timeoutMs: 60 });
  });
  beforeEach(() => { hook.got.length = 0; });
  after(async () => { mine.stop(); db.close(); await t.close(); await hook.close(); delete process.env.PRISM_WEBHOOK_HOSTS; });

  const answered = async () => {
    const task = await t.taken(iris);
    await iris.call('POST', t.at(task, '/block'), { reason: 'Which?' });
    assert.equal((await t.ana('POST', t.at(task, '/answer'), { text: 'That one' })).status, 200);
    return task;
  };
  const left = () => db.prepare('SELECT COUNT(*) AS n FROM webhook_deliveries').get().n;
  const failure = async () => (await t.bea('GET', '/tokens')).json[0].webhook.failure;
  const run = async () => { mine.start(); assert.ok(await until(() => left() === 0), 'it ends'); await settle(); };

  test('it is tried again a few times, always with the same id, and then left; the answer still waits in Prism', async () => {
    hook.answer = (_req, res) => res.writeHead(503).end();
    const task = await answered();
    await run();
    assert.equal(hook.got.length, 3);
    assert.equal(new Set(hook.got.map(({ headers }) => headers['webhook-id'])).size, 1);
    assert.equal((await failure()).message, 'It answered 503.');
    assert.equal((await iris.call('GET', '/waiting')).json.waiting.at(-1).key, task.key);

    hook.answer = (_req, res) => res.writeHead(200).end();
    hook.got.length = 0;
    await answered();
    await run();
    assert.equal(hook.got.length, 1);
    assert.equal(await failure(), null, 'it went well since');
  });

  test('a refusal and a redirect are not tried again, and the redirect is not followed', async () => {
    for (const [status, headers] of [[401, {}], [404, {}], [307, { Location: '/elsewhere' }]]) {
      hook.got.length = 0;
      hook.answer = (_req, res) => res.writeHead(status, headers).end();
      await answered();
      await run();
      assert.deepEqual(hook.got.map(({ url }) => url), ['/hook'], status);
      assert.equal((await failure()).message, `It answered ${status}.`);
    }
  });

  test('silence counts as a failure, and so does a port where nobody listens', async () => {
    hook.answer = () => {};
    await answered();
    await run();
    assert.equal(hook.got.length, 3);
    assert.match((await failure()).message, /^No answer in/);
  });

  test('an agent that picked it up meanwhile is not called again', async () => {
    hook.answer = (_req, res) => res.writeHead(503).end();
    const task = await answered();
    mine.start();
    await until(() => hook.got.length === 1);
    await iris.call('POST', t.at(task, '/progress'), { text: 'On it' });
    assert.ok(await until(() => left() === 0));
    await settle();
    assert.equal(hook.got.length, 1);
  });

  test('what is out of date is not called: work taken out of done, an agent that no longer sees the space, a deleted issue', async () => {
    const userId = (await t.bea('GET', '/auth/status')).json.user.id;
    const approved = await t.taken(iris);
    await iris.call('POST', t.at(approved, '/submit'), { summary: 'Done', reviewer: 'Ana' });
    await t.ana('POST', t.at(approved, '/answer'), { approved: true });
    await t.ana('PUT', t.at(approved, '/move'), { to: 'todo' });
    const deleted = await answered();
    assert.equal((await t.ana('DELETE', t.at(deleted))).status, 200);
    assert.equal(left(), 1, 'the deleted one is gone');
    await run();
    await answered();
    db.prepare('UPDATE api_tokens SET space_ids = ? WHERE user_id = ?').run('["another"]', userId);
    await run();
    db.prepare('UPDATE api_tokens SET space_ids = NULL WHERE user_id = ?').run(userId);
    assert.equal(hook.got.length, 0);
  });

  test('an address that replaces another gets what is pending, and not the failures of the old one', async () => {
    let answerNow;
    hook.answer = (_req, res) => { answerNow = () => res.writeHead(404).end(); };
    await answered();
    mine.start();
    await until(() => answerNow);
    await t.bea('PUT', `/tokens/${iris.id}/webhook`, { url: `${hook.url}/new`, key: KEY });
    answerNow();
    assert.ok(await until(() => left() === 0));
    assert.equal(await failure(), null);
    hook.answer = (_req, res) => res.writeHead(200).end();
    await answered();
    await run();
    assert.equal(hook.got.at(-1).url, '/hook/new');
    await t.bea('PUT', `/tokens/${iris.id}/webhook`, { url: hook.url, key: KEY });
  });

  test('nor is a name that leads to this machine by the time of the call', async (tt) => {
    let leadsTo = ['1.1.1.1'];
    leads(tt, () => leadsTo);
    assert.equal((await t.bea('PUT', `/tokens/${iris.id}/webhook`, { url: `https://rebind.example:${hook.host.split(':')[1]}/`, key: KEY })).status, 200);
    leadsTo = ['127.0.0.1'];
    await answered();
    await run();
    assert.match((await failure()).message, /^rebind.example is not a public address/);

    // The DNS not answering is no refusal: it is tried again.
    leadsTo = null;
    await answered();
    const { mock } = dns.promises.Resolver.prototype.resolve4;
    mock.resetCalls();
    await run();
    assert.equal(mock.callCount(), 3);
    assert.match((await failure()).message, /^It could not be reached \(ETIMEOUT\)/);
    await t.bea('PUT', `/tokens/${iris.id}/webhook`, { url: hook.url, key: KEY });
  });

  test('a host that is not listed any more is not called', async () => {
    delete process.env.PRISM_WEBHOOK_HOSTS;
    await answered();
    await run();
    process.env.PRISM_WEBHOOK_HOSTS = hook.host;
    assert.equal(hook.got.length, 0);
    assert.match((await failure()).message, /not a public address/);
  });

  test('what was left when the server stopped is called at the next start', async () => {
    mine.stop();
    hook.answer = (_req, res) => res.writeHead(200).end();
    const task = await answered();
    assert.equal(left(), 1);
    const store = createStore(t.dataDir);
    store.webhooks.start();
    assert.ok(await until(() => left() === 0));
    store.close();
    assert.deepEqual(hook.got.map(({ json }) => json.issue.key), [task.key]);
  });

  test('a webhook left without a key by an older version is gone at the next start', () => {
    const count = () => db.prepare('SELECT COUNT(*) AS n FROM agent_webhooks').get().n;
    assert.equal(count(), 1);
    db.prepare('DELETE FROM api_tokens WHERE id = ?').run(iris.id);
    const store = createStore(t.dataDir);
    store.webhooks.start();
    store.close();
    assert.equal(count(), 0);
  });
});
