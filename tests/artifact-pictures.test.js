'use strict';

/**
 * The picture a video is known by: who may give it, what it may be, that it is given once and goes
 * with its video, and that a card has the one of the video as it is now.
 * Run with: node --test tests/artifact-pictures.test.js
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const { startServer } = require('../server');
const { mayRequest } = require('../src/utils/permissions');
const { jpegSize } = require('../src/utils/jpegSize');
const { jpeg, movie } = require('./helpers/artifacts');

const PASSWORD = 'correct horse battery';

describe('the picture of a video', () => {
  let dataDir, server, base, ana, bea, vic, space, A, T;
  let seed = 100;

  const api = async (method, url, { as = ana, body, headers = {} } = {}) => {
    const raw = body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    const res = await fetch(`${base}${url}`, { method, body: raw, headers: { Origin: base, ...(typeof as === 'string' ? { Authorization: `Bearer ${as}` } : as), ...headers } });
    const buffer = Buffer.from(await res.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buffer.toString('utf8')); } catch { /* not JSON */ }
    return { status: res.status, headers: res.headers, buffer, json };
  };
  const cookieOf = (res) => ({ Cookie: res.headers.get('set-cookie').split(';')[0] });
  const upload = async (query = '', { as = ana, name = 'clip.mp4' } = {}) => {
    const { status, json } = await api('POST', `${A}?name=${name}${query}`, { as, body: movie({ seed: seed += 1 }) });
    assert.equal(status, 201, JSON.stringify(json));
    return json.artifact;
  };
  const give = (id, { as = ana, body = jpeg(), query = '?seconds=16.5' } = {}) => api('PUT', `${A}/${id}/picture${query}`, { as, body, headers: { 'Content-Type': 'image/jpeg' } });
  const newTask = async () => (await api('POST', T, { body: { title: 'Teaser', type: 'chore' } })).json;
  const card = async (id) => Object.values((await api('GET', `/api/v1/spaces/${space.id}/board`)).json.columns).flatMap((c) => c.tasks).find((t) => t.id === id);

  before(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-pictures-'));
    server = startServer({ port: 0, dataDir, silent: true });
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
    const setupCode = fs.readFileSync(path.join(dataDir, 'setup-code'), 'utf8').trim();
    ana = cookieOf(await api('POST', '/api/v1/auth/setup', { as: {}, body: { name: 'Ana', email: 'ana@example.com', password: PASSWORD, setupCode } }));
    const join = async (name, role) => {
      const invite = (await api('POST', '/api/v1/invites', { body: { email: `${name}@example.com`, role } })).json;
      return cookieOf(await api('POST', `/api/v1/auth/links/${invite.path.split('/').pop()}`, { as: {}, body: { name, password: PASSWORD } }));
    };
    [bea, vic] = [await join('Bea', 'member'), await join('Vic', 'viewer')];
    space = (await api('POST', '/api/v1/spaces', { body: { name: 'Web', key: 'WEB' } })).json;
    [A, T] = [`/api/v1/spaces/${space.id}/artifacts`, `/api/v1/spaces/${space.id}/tasks`];
  });
  after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    server._store.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  test('a video has none until a browser gives it one, and then every list says so', async () => {
    const { id, picture } = await upload();
    assert.equal(picture, null);
    assert.equal((await api('GET', `${A}/${id}/picture`)).status, 404);
    const bytes = jpeg({ width: 360, height: 640 });
    const given = await give(id, { body: bytes });
    assert.equal(given.status, 201);
    const known = { width: 360, height: 640, seconds: 16.5 };
    assert.deepEqual(given.json.picture, known, 'its size is what the picture says');
    assert.deepEqual((await api('GET', `${A}/${id}`)).json.picture, known);
    assert.deepEqual((await api('GET', A)).json.artifacts.find((a) => a.id === id).picture, known);
    const seen = await api('GET', `${A}/${id}/picture`, { as: vic });
    assert.equal(seen.headers.get('content-type'), 'image/jpeg');
    assert.equal(seen.headers.get('x-content-type-options'), 'nosniff');
    assert.match(seen.headers.get('content-security-policy'), /sandbox/);
    assert.ok(seen.buffer.equals(bytes));
    const again = await api('GET', `${A}/${id}/picture`, { headers: { 'If-None-Match': seen.headers.get('etag') } });
    assert.deepEqual([again.status, again.buffer.length], [304, 0]);
    assert.equal((await api('GET', `${A}/${id}/picture`, { as: {} })).status, 401, 'and only for who is signed in');
  });

  test('it is given once: nobody puts another in its place, not even an admin', async () => {
    const { id } = await upload('', { as: bea });
    const first = jpeg({ fill: 1 });
    assert.equal((await give(id, { as: bea, body: first })).status, 201);
    for (const as of [bea, ana]) assert.equal((await give(id, { as, body: jpeg({ fill: 2 }), query: '?seconds=99' })).status, 200);
    assert.ok((await api('GET', `${A}/${id}/picture`)).buffer.equals(first));
    assert.equal((await api('GET', `${A}/${id}`)).json.picture.seconds, 16.5);
  });

  test('a member gives it, whoever uploaded the video; who only reads and any token do not', async () => {
    const agent = (await api('POST', '/api/v1/tokens', { as: bea, body: { kind: 'agent', harness: 'codex' } })).json.secret;
    const personal = (await api('POST', '/api/v1/tokens', { as: bea, body: { name: 'script', access: 'full', days: 30 } })).json.secret;
    const { id } = await upload('', { as: agent });
    for (const as of [vic, agent, personal]) assert.equal((await give(id, { as })).status, 403);
    assert.equal((await give(id, { as: {} })).status, 401);
    assert.equal((await api('GET', `${A}/${id}`)).json.picture, null);
    assert.equal((await give(id, { as: bea })).status, 201);
    const route = [`PUT`, `${A}/${id}/picture`];
    assert.equal(mayRequest({ role: 'admin', run: { spaceId: space.id, taskId: 't', taskKey: null } }, ...route), false, 'nor that of a run');
  });

  test('only a small JPEG, and only for a video of the space', async () => {
    const { id } = await upload();
    const whole = jpeg();
    const refused = [
      [Buffer.from('<svg onload="alert(1)"/>'), 415], [Buffer.alloc(0), 415], [whole.subarray(0, -2), 415], [Buffer.from([0xff, 0xd8, 0xff, 0xd9]), 415],
      [Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(40), Buffer.from([0xff, 0xd9])]), 415],
      [jpeg({ width: 1281 }), 400], [jpeg({ height: 65535 }), 400], [jpeg({ width: 0 }), 400], [jpeg({ weight: 200 * 1024 + 1 }), 413],
    ];
    for (const [body, status] of refused) assert.equal((await give(id, { body })).status, status);
    for (const query of ['?seconds=abc', '?seconds=-1', '?seconds=0', '?seconds=Infinity']) assert.equal((await give(id, { query })).status, 400, query);
    assert.equal((await api('GET', `${A}/${id}`)).json.picture, null);
    const { json: { artifact: plan } } = await api('POST', `${A}?name=plan.md`, { body: Buffer.from('# Plan') });
    assert.equal((await give(plan.id)).status, 400);
    const other = (await api('POST', '/api/v1/spaces', { body: { name: 'Otro', key: 'OTR' } })).json;
    assert.equal((await api('PUT', `/api/v1/spaces/${other.id}/artifacts/${id}/picture`, { body: whole })).status, 404);
    assert.equal((await api('DELETE', `${A}/${id}/picture`)).status, 405);
    // A recording may not say how long it lasts.
    assert.equal((await give(id, { query: '' })).json.picture.seconds, null);
  });

  /** A PUT of the picture of `id` that stops halfway: `finish` sends the rest, `leave` hangs up. */
  async function halfway(id, body) {
    const req = http.request(`${base}${A}/${id}/picture`, { method: 'PUT', headers: { Origin: base, ...ana, 'Transfer-Encoding': 'chunked' } });
    const status = new Promise((resolve) => { req.on('response', (res) => { res.resume(); resolve(res.statusCode); }); req.on('error', () => resolve('cut')); });
    await new Promise((resolve) => { req.write(body.subarray(0, body.length >> 1), resolve); });
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    return { finish: () => { req.end(body.subarray(body.length >> 1)); return status; }, leave: () => { req.destroy(); return status; } };
  }

  test('what goes wrong on its way: cut, too large without saying so, its video deleted, and two at once', async (t) => {
    const logged = t.mock.method(console, 'error', () => {});
    const { id } = await upload();
    assert.equal(await (await halfway(id, jpeg())).leave(), 'cut');
    assert.equal(await (await halfway(id, jpeg({ weight: 300 * 1024 }))).finish(), 413);
    assert.equal((await api('GET', `${A}/${id}`)).json.picture, null);
    assert.equal(logged.mock.callCount(), 0, 'nor is it a failure of the server');
    const both = await Promise.all([jpeg({ fill: 1 }), jpeg({ fill: 2 })].map((body) => give(id, { body })));
    assert.deepEqual(both.map((res) => res.status).sort(), [200, 201]);
    const gone = await upload();
    const late = await halfway(gone.id, jpeg());
    await api('DELETE', `${A}/${gone.id}`);
    assert.equal(await late.finish(), 404);
  });

  test('a new version has its own, and with a video goes its picture', async () => {
    const one = await upload();
    await give(one.id);
    const two = await upload(`&replaces=${one.id}`);
    assert.equal(two.picture, null, 'not that of the one before');
    assert.equal((await api('GET', `${A}/${one.id}`)).json.replacedBy.picture, null);
    await give(two.id, { query: '?seconds=20' });
    assert.equal((await api('GET', `${A}/${one.id}`)).json.replacedBy.picture.seconds, 20);
    const kept = () => {
      const db = new Database(path.join(dataDir, 'prism-2.db'), { readonly: true });
      try { return db.prepare('SELECT COUNT(*) AS n FROM artifact_pictures WHERE artifact_id IN (?, ?)').get(one.id, two.id).n; } finally { db.close(); }
    };
    assert.equal(kept(), 2);
    assert.equal((await api('DELETE', `${A}/${two.id}?versions=all`)).status, 200);
    assert.equal(kept(), 0);
  });

  test('a card has the picture of the video its task made, as it is now', async () => {
    const task = await newTask();
    const made = `&taskId=${task.id}&as=result`;
    const wide = await upload(made);
    assert.equal((await card(task.id)).cover, undefined);
    await give(wide.id, { body: jpeg({ width: 640, height: 360 }) });
    const tall = await upload(made);
    await give(tall.id, { body: jpeg({ width: 360, height: 640 }) });
    assert.deepEqual((await card(task.id)).cover, { artifactId: wide.id, width: 640, height: 360, seconds: 16.5 }, 'a wide one goes first: it fits');
    // Someone gives it another version, not from the task: its card opens that one, and has its picture.
    const next = await upload(`&replaces=${wide.id}`);
    assert.equal((await card(task.id)).cover.artifactId, tall.id, 'never that of a version that is not the last');
    await give(next.id, { body: jpeg({ width: 640, height: 360 }) });
    assert.equal((await card(task.id)).cover.artifactId, next.id);
    assert.equal((await api('GET', `${T}/${task.id}`)).json.cover.artifactId, next.id);
  });
});

test('the size of a JPEG, past what comes before it, and of nothing else', () => {
  assert.deepEqual(jpegSize(jpeg({ width: 640, height: 360 })), { width: 640, height: 360 });
  // A table of Huffman codes is C4, between those that do say it.
  assert.deepEqual(jpegSize(jpeg({ width: 8, height: 9, before: [[0xc4, 30], [0xe1, 900]] })), { width: 8, height: 9 });
  for (const length of [0, 1, 3, 12]) assert.equal(jpegSize(Buffer.alloc(length, 0xff)), null);
});
