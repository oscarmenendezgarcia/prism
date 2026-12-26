'use strict';

/**
 * Audio as artifacts: only when it really is, read by ranges, and with a wave that a browser gives
 * it once. What it shares with videos and with their pictures is tested with them.
 * Run with: node --test tests/artifact-audio.test.js
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const { startServer } = require('../server');
const { audioType } = require('../src/utils/audioType');
const { videoType } = require('../src/utils/videoType');
const { mayRequest } = require('../src/utils/permissions');
const { jpeg, movie, mp3, wav, webm } = require('./helpers/artifacts');

const PASSWORD = 'correct horse battery';
const typeWith = (typeOf) => (bytes) => typeOf((from, length) => bytes.subarray(from, from + length), bytes.length);
const kindOf = typeWith(audioType);

describe('audio as artifacts', () => {
  let dataDir, server, base, ana, bea, vic, space, A, T;
  let seed = 0;

  const api = async (method, url, { as = ana, body, headers = {} } = {}) => {
    const raw = body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    const res = await fetch(`${base}${url}`, { method, body: raw, headers: { Origin: base, ...(typeof as === 'string' ? { Authorization: `Bearer ${as}` } : as), ...headers } });
    const buffer = Buffer.from(await res.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buffer.toString('utf8')); } catch { /* not JSON */ }
    return { status: res.status, headers: res.headers, buffer, json };
  };
  const cookieOf = (res) => ({ Cookie: res.headers.get('set-cookie').split(';')[0] });
  const send = (name, body, { as = ana, query = '' } = {}) => api('POST', `${A}?name=${name}${query}`, { as, body });
  const upload = async (options) => {
    const { status, json } = await send('music.mp3', mp3({ seed: seed += 1 }), options);
    assert.equal(status, 201, JSON.stringify(json));
    return json.artifact;
  };
  const wave = (level = 200) => Buffer.alloc(1000, level);
  const give = (id, { as = ana, body = wave(), query = '?seconds=54.4' } = {}) => api('PUT', `${A}/${id}/wave${query}`, { as, body, headers: { 'Content-Type': 'application/octet-stream' } });
  const newTask = async () => (await api('POST', T, { body: { title: 'Music', type: 'chore' } })).json;
  const card = async (id) => Object.values((await api('GET', `/api/v1/spaces/${space.id}/board`)).json.columns).flatMap((c) => c.tasks).find((t) => t.id === id);

  before(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-audio-'));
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

  test('each kind is kept as what it is, whatever the browser says it is', async () => {
    const kinds = [['a.mp3', mp3({ seed: 90 }), 'audio/mpeg'], ['a.M4A', movie({ track: 'soun', brand: 'M4A ' }), 'audio/mp4'], ['a.wav', wav(), 'audio/wav']];
    for (const [name, bytes, mime] of kinds) {
      const { status, json: { artifact } } = await api('POST', `${A}?name=${name}`, { body: bytes, headers: { 'Content-Type': 'text/html' } });
      assert.deepEqual([status, artifact.mime, artifact.view, artifact.wave, artifact.picture], [201, mime, 'audio', null, null]);
      const whole = await api('GET', `${A}/${artifact.id}/content`);
      assert.equal(whole.headers.get('content-type'), mime);
      assert.match(whole.headers.get('content-disposition'), /^attachment/);
      assert.equal(whole.headers.get('x-content-type-options'), 'nosniff');
      assert.ok(whole.buffer.equals(bytes));
      const part = await api('GET', `${A}/${artifact.id}/content`, { headers: { Range: 'bytes=10-19' } });
      assert.deepEqual([part.status, part.headers.get('content-range')], [206, `bytes 10-19/${bytes.length}`]);
      assert.ok(part.buffer.equals(bytes.subarray(10, 20)));
      assert.equal((await api('GET', `${A}/${artifact.id}/content`, { headers: { Range: `bytes=${bytes.length}-` } })).status, 416);
      assert.equal((await api('GET', `${A}/${artifact.id}/content`, { as: {} })).status, 401);
      assert.equal((await api('GET', `${A}/${artifact.id}/text`)).status, 415);
    }
  });

  test('what is not the audio its name says is refused, and leaves nothing', async () => {
    const page = Buffer.from('<html><script>alert(1)</script></html>'.repeat(20));
    const refused = [
      ['a.mp3', page], ['a.m4a', page], ['a.wav', page], ['a.mp3', wav({ seed: 5 })], ['a.wav', mp3({ seed: 80 })], ['a.m4a', movie({ seed: 9 })],
      ['a.m4a', movie({ track: 'soun', seed: 9 }).subarray(0, -10)], ['a.mp3', webm()], ['a.mp4', movie({ track: 'soun', seed: 9 })],
    ];
    const count = async () => (await api('GET', A)).json.artifacts.length;
    const before = await count();
    for (const [name, bytes] of refused) {
      const { status, json } = await send(name, bytes);
      assert.deepEqual([status, json.error.code], [415, 'UNSUPPORTED_TYPE'], name);
    }
    assert.match((await send('a.wav', page)).json.error.message, /not an audio.*\.mp3, \.m4a and \.wav/);
    assert.equal((await send('a.ogg', page)).status, 415);
    assert.equal(await count(), before);
    assert.equal((await send('b.wav', wav(), { as: vic })).status, 403);
  });

  test('its wave is given once, by a browser: short in a list, whole in its page', async () => {
    const agent = (await api('POST', '/api/v1/tokens', { as: bea, body: { kind: 'agent', harness: 'codex' } })).json.secret;
    const personal = (await api('POST', '/api/v1/tokens', { as: bea, body: { name: 'script', access: 'full', days: 30 } })).json.secret;
    const { id } = await upload({ as: agent });
    for (const as of [vic, agent, personal]) assert.equal((await give(id, { as })).status, 403);
    assert.equal((await give(id, { as: {} })).status, 401);
    assert.equal(mayRequest({ role: 'admin', run: { spaceId: space.id, taskId: 't', taskKey: null } }, 'PUT', `${A}/${id}/wave`), false, 'nor a run');

    const levels = Buffer.from(Array.from({ length: 1000 }, (_, i) => (i < 500 ? 0 : 240)));
    assert.equal((await give(id, { as: bea, body: levels })).status, 201);
    assert.equal((await give(id, { body: wave(1), query: '?seconds=9' })).status, 200, 'it had one');
    const { wave: whole } = (await api('GET', `${A}/${id}`, { as: vic })).json;
    assert.equal(whole.seconds, 54.4);
    assert.ok(Buffer.from(whole.levels, 'base64').equals(levels));
    const small = Buffer.from((await api('GET', A)).json.artifacts.find((a) => a.id === id).wave.levels, 'base64');
    assert.deepEqual([small.length, small[0], small[63]], [64, 0, 240]);
    assert.equal((await api('GET', `${A}/${id}/wave`)).status, 405);
  });

  test('only a wave of its size, for a sound or a video of the space', async () => {
    const { id } = await upload();
    for (const [body, status] of [[Buffer.alloc(0), 400], [Buffer.alloc(999), 400], [Buffer.alloc(1001), 413]]) assert.equal((await give(id, { body })).status, status);
    for (const query of ['', '?seconds=', '?seconds=abc', '?seconds=0', '?seconds=-2', '?seconds=Infinity', '?seconds=1e300']) assert.equal((await give(id, { query })).status, 400, query);
    assert.equal((await api('GET', `${A}/${id}`)).json.wave, null);
    assert.equal((await api('PUT', `${A}/${id}/picture`, { body: jpeg() })).status, 400, 'it has no picture');
    const plan = (await send('plan.md', Buffer.from('# Plan'))).json.artifact;
    assert.equal((await give(plan.id)).status, 400);
    const clip = (await send('clip.mp4', movie({ seed: 77 }))).json.artifact;
    assert.equal((await give(clip.id)).status, 201, 'a video may have sound');
    const other = (await api('POST', '/api/v1/spaces', { body: { name: 'Otro', key: 'OTR' } })).json;
    assert.equal((await api('PUT', `/api/v1/spaces/${other.id}/artifacts/${id}/wave?seconds=1`, { body: wave() })).status, 404);
  });

  test('a card has the wave of the last audio its task made, and it goes with it', async () => {
    const task = await newTask();
    const query = `&taskId=${task.id}&as=result`;
    const one = await upload({ query });
    assert.equal((await card(task.id)).wave, undefined);
    await give(one.id);
    const { wave: shown, cover } = await card(task.id);
    assert.deepEqual([shown.artifactId, shown.seconds, Buffer.from(shown.levels, 'base64').length, cover], [one.id, 54.4, 64, undefined]);
    assert.equal((await api('GET', `${T}/${task.id}`)).json.wave.artifactId, one.id);
    assert.equal((await api('GET', `/api/v1/spaces/${space.id}/issues`)).json.tasks.find((t) => t.id === task.id).wave.artifactId, one.id);
    // A video with sound is shown by its picture.
    const clip = (await send('clip.mp4', movie({ seed: 78 }), { query })).json.artifact;
    await give(clip.id);
    assert.equal((await card(task.id)).wave.artifactId, one.id);
    const two = await upload({ query: `&replaces=${one.id}` });
    assert.equal(two.wave, null, 'a new version has its own');
    assert.equal((await card(task.id)).wave, undefined);
    assert.equal((await api('DELETE', `${A}/${two.id}?versions=all`)).status, 200);
    const db = new Database(path.join(dataDir, 'prism-2.db'), { readonly: true });
    try { assert.equal(db.prepare('SELECT COUNT(*) AS n FROM artifact_waves WHERE artifact_id IN (?, ?)').get(one.id, two.id).n, 0); } finally { db.close(); }
  });
});

test('an MP3 is told by its frames, after a tag of any size, and not by chance', () => {
  assert.equal(kindOf(mp3()), 'audio/mpeg');
  assert.equal(kindOf(mp3({ tag: 300_000 })), 'audio/mpeg', 'with a cover');
  assert.equal(kindOf(Buffer.concat([Buffer.alloc(2000), mp3()])), 'audio/mpeg', 'after a gap');
  assert.equal(kindOf(mp3({ frames: 1 })), null);
  assert.equal(kindOf(Buffer.concat([mp3({ tag: 100 }).subarray(0, 60)])), null, 'only a tag');
  assert.equal(kindOf(Buffer.alloc(100_000, 0xff)), null);
  assert.equal(kindOf(Buffer.concat([mp3({ frames: 1 }), Buffer.alloc(100_000)])), null);
  // AAC as it is sent on the air begins as an MP3 does.
  const adts = Buffer.concat(Array.from({ length: 4 }, () => Buffer.concat([Buffer.from([0xff, 0xf1, 0x4c, 0x80, 0x20, 0x1f, 0xfc]), Buffer.alloc(250)])));
  assert.equal(kindOf(adts), null);
});

test('a WAV says how it is written before its sound', () => {
  assert.equal(kindOf(wav()), 'audio/wav');
  assert.equal(kindOf(wav().subarray(0, 40)), null);
  const chunk = (name, length) => { const head = Buffer.alloc(8 + length + (length % 2)); head.write(name, 'latin1'); head.writeUInt32LE(length, 4); return head; };
  assert.equal(kindOf(Buffer.concat([wav().subarray(0, 12), chunk('LIST', 27), wav().subarray(12)])), 'audio/wav');
  assert.equal(kindOf(Buffer.concat([wav().subarray(0, 12), wav().subarray(36)])), null, 'without saying it');
  assert.equal(kindOf(Buffer.concat([wav().subarray(0, 12), ...Array.from({ length: 200 }, () => chunk('junk', 0)), wav().subarray(12)])), null);
});

test('what is written about a track is not a track', () => {
  const song = movie({ track: 'soun', title: 'Music of the video, vide soun' });
  assert.equal(kindOf(song), 'audio/mp4');
  assert.equal(typeWith(videoType)(song), null);
  assert.equal(typeWith(videoType)(movie({ title: 'soun' })), 'video/mp4');
});
