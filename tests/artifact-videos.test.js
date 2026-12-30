'use strict';

/**
 * Videos as artifacts: kept in pieces, read by ranges, only when they really are one, and the
 * same as any other artifact in all the rest.
 * Run with: node --test tests/artifact-videos.test.js
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const { startServer } = require('../server');
const { BYTES_HEADERS } = require('../src/handlers/artifacts');
const { movie, webm } = require('./helpers/artifacts');

const PASSWORD = 'correct horse battery';
const MB = 1024 * 1024;

/** A server with accounts on a folder of its own, and the database as another process sees it. */
async function startPrism(dataDir) {
  const server = startServer({ port: 0, dataDir, silent: true });
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const db = new Database(path.join(dataDir, 'prism-2.db'));

  function request(method, url, { body, headers = {}, cutAfter } = {}) {
    return new Promise((resolve, reject) => {
      const raw = body === undefined || Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
      const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { ...(raw && !headers['Transfer-Encoding'] && { 'Content-Length': raw.length }), ...headers } }, (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          let json = null;
          try { json = JSON.parse(buffer.toString('utf8')); } catch { /* not JSON */ }
          resolve({ status: res.statusCode, headers: res.headers, buffer, json });
        });
      });
      req.on('error', reject);
      if (cutAfter) req.write(raw.subarray(0, cutAfter), () => setTimeout(() => req.destroy(), 100));
      else req.end(raw);
    });
  }
  return {
    server, db, request,
    pieces: () => db.prepare('SELECT COUNT(*) AS n FROM artifact_pieces').get().n,
    async stop() {
      db.close();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      server._store.close();
    },
  };
}

describe('videos as artifacts', () => {
  let dataDir;
  let prism;
  let cookie;
  let space;
  let A;
  const api = (method, url, options = {}) => prism.request(method, url, { ...options, headers: { Cookie: cookie, ...options.headers } });
  const upload = (name, body, query = '', options = {}) => api('POST', `${A}?name=${encodeURIComponent(name)}${query}`, { body, ...options });
  const newTask = async (title) => (await api('POST', `/api/v1/spaces/${space.id}/tasks`, { body: { title, type: 'chore' } })).json;

  before(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-videos-'));
    prism = await startPrism(dataDir);
    const setupCode = fs.readFileSync(path.join(dataDir, 'setup-code'), 'utf8').trim();
    const setup = await prism.request('POST', '/api/v1/auth/setup', { body: { name: 'Ana', email: 'ana@example.com', password: PASSWORD, setupCode } });
    cookie = setup.headers['set-cookie'][0].split(';')[0];
    space = (await api('POST', '/api/v1/spaces', { body: { name: 'Web', key: 'WEB' } })).json;
    A = `/api/v1/spaces/${space.id}/artifacts`;
  });
  after(async () => {
    await prism.stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  test('a video is the result of a task, whatever it weighs, and comes back as it went', async () => {
    const task = await newTask('El vídeo del lanzamiento');
    for (const bytes of [1000, 5 * MB, 7 * MB]) {
      const clip = movie({ bytes });
      const { status, json } = await upload(`clip-${bytes}.mp4`, clip, `&taskId=${task.id}&as=result`);
      assert.equal(status, 201);
      const { artifact } = json;
      assert.deepEqual([artifact.mime, artifact.view, artifact.size, artifact.resultOf], ['video/mp4', 'video', clip.length, task.id]);
      assert.equal(artifact.sha256, crypto.createHash('sha256').update(clip).digest('hex'));
      const whole = await api('GET', `${A}/${artifact.id}/content`);
      assert.equal(whole.status, 200);
      assert.ok(whole.buffer.equals(clip));
    }
    assert.equal((await api('GET', `/api/v1/spaces/${space.id}/tasks/${task.id}`)).json.results.length, 3);
    const rows = prism.db.prepare("SELECT size, length(bytes) AS inRow FROM artifacts WHERE mime = 'video/mp4' ORDER BY size").all();
    assert.deepEqual(rows.map((r) => r.inRow > 0), [true, false, false], 'what fits in its row goes there');
  });

  test('a part of it can be asked for, as Safari does before playing and any player on moving along it', async () => {
    const clip = movie({ bytes: 6 * MB, seed: 2 });
    const small = movie({ bytes: 5000, seed: 2 });
    for (const bytes of [clip, small]) {
      const { artifact } = (await upload('partes.mp4', bytes)).json;
      const url = `${A}/${artifact.id}/content`;
      const { length } = bytes;
      const wanted = [
        ['bytes=0-1', 0, 1], ['bytes=0-', 0, length - 1], [`bytes=${length - 3}-`, length - 3, length - 1], ['bytes=-7', length - 7, length - 1],
        [`bytes=100-${length * 2}`, 100, length - 1], [`bytes=-${length * 2}`, 0, length - 1], ['bytes=1000-1000', 1000, 1000],
        ...(length > MB ? [['bytes=262100-1300000', 262100, 1300000]] : []),
      ];
      for (const [Range, from, to] of wanted) {
        const res = await api('GET', url, { headers: { Range } });
        assert.equal(res.status, 206, Range);
        assert.equal(res.headers['content-range'], `bytes ${from}-${to}/${length}`);
        assert.equal(Number(res.headers['content-length']), to - from + 1);
        assert.ok(res.buffer.equals(bytes.subarray(from, to + 1)), Range);
      }
      const past = await api('GET', url, { headers: { Range: `bytes=${length}-` } });
      assert.equal(past.status, 416);
      assert.equal(past.headers['content-range'], `bytes */${length}`);
      for (const Range of ['bytes=0-1,5-6', 'bytes=5-3', 'bytes=-', 'lines=0-1', 'bytes=a-b']) {
        const res = await api('GET', url, { headers: { Range } });
        assert.deepEqual([res.status, res.buffer.length], [200, length], `${Range} is the whole`);
      }
      const head = await api('HEAD', url);
      assert.deepEqual([head.status, head.headers['accept-ranges'], Number(head.headers['content-length']), head.buffer.length], [200, 'bytes', length, 0]);
    }
  });

  test('a part has the same headers that keep a document from acting as Prism', async () => {
    const { artifact } = (await upload('cabeceras.mp4', movie({ seed: 3 }))).json;
    for (const Range of ['bytes=0-1', 'bytes=999999999-']) {
      const { headers } = await api('GET', `${A}/${artifact.id}/content`, { headers: { Range } });
      for (const [name, value] of Object.entries(BYTES_HEADERS)) assert.equal(headers[name.toLowerCase()], value, `${name}, ${Range}`);
    }
    const { headers } = await api('GET', `${A}/${artifact.id}/content`, { headers: { Range: 'bytes=0-1' } });
    assert.equal(headers['content-type'], 'video/mp4');
    assert.match(headers['content-disposition'], /^attachment; filename="cabeceras.mp4"/);
  });

  test('it has to be a whole video of the kind its name says', async () => {
    const good = movie({ seed: 4 });
    const refused = {
      'pagina.mp4': Buffer.from('<!doctype html><script>alert(1)</script>'),
      'cortado.mp4': good.subarray(0, good.length - 60),
      'cortado-dentro-del-indice.mp4': good.subarray(0, good.length - 4),
      'solo-sonido.mp4': movie({ track: 'soun' }),
      'es-mp4.webm': good,
      'es-webm.mp4': webm(),
      'matroska.webm': webm({ docType: 'matroska' }),
      'solo-sonido.webm': webm({ codec: 'A_OPUS' }),
      'corto.mp4': Buffer.from('ftyp'),
    };
    for (const [name, body] of Object.entries(refused)) {
      const res = await upload(name, body);
      assert.equal(res.status, 415, name);
      assert.match(res.json.error.message, /not a whole video/, name);
    }
    assert.equal((await upload('iphone.MOV', movie({ brand: 'qt  ' }))).json.artifact.mime, 'video/quicktime');
    assert.equal((await upload('es-mp4.mov', good)).json.artifact.mime, 'video/mp4', 'it is served as what it is');
    assert.equal((await upload('pantalla.webm', webm())).json.artifact.mime, 'video/webm');
  });

  test('a video weighs 200 MB at most, any other artifact 5, and it is said before it is sent', async () => {
    const announce = (name, size) => new Promise((resolve, reject) => {
      const { port } = prism.server.address();
      const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: `${A}?name=${name}`, headers: { Cookie: cookie, 'Content-Length': size } }, (res) => {
        let text = '';
        res.on('data', (chunk) => { text += chunk; });
        res.on('end', () => { req.destroy(); resolve([res.statusCode, JSON.parse(text).error.message]); });
      });
      req.on('error', reject);
      req.flushHeaders();
    });
    assert.deepEqual(await announce('largo.mp4', 200 * MB + 1), [413, 'This kind of file can be 200 MB at most.']);
    assert.deepEqual(await announce('grande.pdf', 5 * MB + 1), [413, 'This kind of file can be 5 MB at most.']);
  });

  test('several at once cannot take more than the space has, and the refused leave nothing', async () => {
    const { used } = (await api('GET', A)).json;
    const pieces = prism.pieces();
    process.env.PRISM_ARTIFACTS_SPACE_MB = String(used / MB + 9);
    try {
      const both = await Promise.all([5, 6].map((seed) => upload(`a-la-vez-${seed}.mp4`, movie({ bytes: 7 * MB, seed }))));
      assert.deepEqual(both.map((res) => res.status).sort(), [201, 507]);
      const kept = both.find((res) => res.status === 201).json.artifact;
      // Without saying how much it is, it is known as it arrives.
      const unsaid = await upload('sin-medida.mp4', movie({ bytes: 7 * MB, seed: 7 }), '', { headers: { 'Transfer-Encoding': 'chunked' } });
      assert.equal(unsaid.status, 507);
      await api('DELETE', `${A}/${kept.id}`);
    } finally {
      delete process.env.PRISM_ARTIFACTS_SPACE_MB;
    }
    assert.equal(prism.pieces(), pieces);
  });

  test('what is left of a refused upload is read, so that its sender gets the answer and can go on', async () => {
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    const { port } = prism.server.address();
    const send = () => new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, agent, method: 'POST', path: `${A}?name=sin-medida.pdf`, headers: { Cookie: cookie, 'Transfer-Encoding': 'chunked' } }, (res) => {
        res.resume();
        req.on('close', () => resolve([res.statusCode, req.reusedSocket]));   // all of it sent, and the answer read
      });
      req.on('error', reject);
      req.end(Buffer.alloc(30 * MB));
    });
    try {
      assert.deepEqual([await send(), await send()], [[413, false], [413, true]]);
    } finally {
      agent.destroy();
    }
  });

  test('one whose pieces are gone, because another Prism started on the same data, makes no artifact', () => {
    const { artifacts } = prism.server._store;
    const before = artifacts.list(space.id).length;
    const upload = artifacts.receive({ spaceId: space.id, name: 'sin-trozos.mp4' });
    const clip = movie({ bytes: 7 * MB, seed: 20 });
    upload.write(clip.subarray(0, 3 * MB));
    artifacts.dropUnfinished();
    upload.write(clip.subarray(3 * MB));
    assert.throws(() => artifacts.add(upload, { createdBy: 'Ana' }), /has no byte 0/);
    upload.discard();
    assert.equal(artifacts.list(space.id).length, before);
  });

  test('what does not fit on the disk is not begun, counting what is on its way', async (t) => {
    const { artifacts } = prism.server._store;
    t.mock.method(fs, 'statfsSync', () => ({ bavail: 300, bsize: MB }));
    const first = artifacts.receive({ spaceId: space.id, name: 'cabe.mp4', announced: 150 * MB });
    assert.equal(first.error, undefined);
    try {
      assert.match(artifacts.receive({ spaceId: space.id, name: 'no-cabe.mp4', announced: 100 * MB }).error.message, /disk/);
      t.mock.method(fs, 'statfsSync', () => ({ bavail: 60, bsize: MB }));
      const unsaid = await upload('sin-medida.mp4', movie({ seed: 21 }), '', { headers: { 'Transfer-Encoding': 'chunked' } });
      assert.deepEqual([unsaid.status, unsaid.json.error.code], [507, 'QUOTA_EXCEEDED']);
    } finally {
      first.discard();
    }
  });

  test('a failure after the answer does not stop the server', async (t) => {
    const { artifacts } = prism.server._store;
    const { receive } = artifacts;
    t.mock.method(console, 'error', () => {});
    t.mock.method(artifacts, 'receive', (input) => {
      const begun = receive(input);
      return Object.defineProperty(Object.create(begun), 'discard', { value() { begun.discard(); throw new Error('the disk is full'); } });
    });
    assert.equal((await upload('contestado.md', Buffer.from('# hola'))).status, 201);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(console.error.mock.callCount(), 1);
    assert.equal((await api('GET', A)).status, 200);
  });

  test('an upload cut halfway leaves nothing, and its room is free again', async () => {
    const pieces = prism.pieces();
    await assert.rejects(upload('cortada.mp4', movie({ bytes: 8 * MB, seed: 8 }), '', { cutAfter: 3 * MB }));
    for (let i = 0; i < 40 && prism.pieces() !== pieces; i += 1) await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(prism.pieces(), pieces);
  });

  test('version 1 sent back, version 2 approved, and the same video twice is one', async () => {
    const task = await newTask('Un vídeo que se corrige');
    const first = (await upload('lanzamiento.mp4', movie({ bytes: 6 * MB, seed: 10 }), `&taskId=${task.id}&as=result`)).json.artifact;
    const second = await upload('lanzamiento.mp4', movie({ bytes: 6 * MB, seed: 11 }), `&taskId=${task.id}&as=result&replaces=${first.id}`);
    assert.equal(second.json.artifact.version, 2);
    const pieces = prism.pieces();
    const again = await upload('otro-nombre.mp4', movie({ bytes: 6 * MB, seed: 11 }));
    assert.deepEqual([again.status, again.json.created, again.json.artifact.id], [200, false, second.json.artifact.id]);
    assert.equal(prism.pieces(), pieces);
    const results = (await api('GET', `${A}?taskId=${task.id}`)).json.artifacts;
    assert.deepEqual(results.map((a) => [a.id, a.version]), [[second.json.artifact.id, 2]]);
  });

  test('it goes away whole: by itself, or with its space', async () => {
    const pieces = prism.pieces();
    const { artifact } = (await upload('borrar.mp4', movie({ bytes: 6 * MB, seed: 12 }))).json;
    assert.ok(prism.pieces() > pieces);
    assert.equal((await api('DELETE', `${A}/${artifact.id}`)).status, 200);
    assert.equal(prism.pieces(), pieces);
    const other = (await api('POST', '/api/v1/spaces', { body: { name: 'Efímero', key: 'EFI' } })).json;
    assert.equal((await api('POST', `/api/v1/spaces/${other.id}/artifacts?name=a.mp4`, { body: movie({ bytes: 6 * MB, seed: 13 }) })).status, 201);
    assert.ok(prism.pieces() > pieces);
    assert.equal((await api('DELETE', `/api/v1/spaces/${other.id}`)).status, 200);
    assert.equal(prism.pieces(), pieces);
  });

  test('only who reaches the space gets it, also by parts', async () => {
    const { artifact } = (await upload('reservado.mp4', movie({ bytes: 6 * MB, seed: 14 }))).json;
    const other = (await api('POST', '/api/v1/spaces', { body: { name: 'Otro', key: 'OTR' } })).json;
    const tokenFor = async (spaceIds) => {
      const res = await api('POST', '/api/v1/tokens', { body: { kind: 'agent', harness: 'codex', spaceIds, days: 30 } });
      assert.equal(res.status, 201, res.buffer.toString());
      return res.json.secret;
    };
    const get = (headers, spaceId = space.id) => prism.request('GET', `/api/v1/spaces/${spaceId}/artifacts/${artifact.id}/content`, { headers: { Range: 'bytes=0-1', ...headers } });
    assert.equal((await get({})).status, 401);
    assert.equal((await get({ Authorization: `Bearer ${await tokenFor([space.id])}` })).status, 206);
    const outsider = { Authorization: `Bearer ${await tokenFor([other.id])}` };
    assert.equal((await get(outsider)).status, 403);
    assert.equal((await get(outsider, other.id)).status, 404, 'nor by naming a space it does reach');
  });

  test('its subtitles are WebVTT, with their type, and an agent can read them', async () => {
    const vtt = 'WEBVTT\n\n00:00.000 --> 00:02.000\nHola\n';
    for (const [name, body] of [['clip.vtt', vtt], ['con-marca.VTT', `\uFEFF${vtt}`], ['con-titulo.vtt', vtt.replace('WEBVTT', 'WEBVTT - Lanzamiento')], ['vacio.vtt', 'WEBVTT']]) {
      const { status, json } = await upload(name, Buffer.from(body));
      assert.equal(status, 201, name);
      const { headers, buffer } = await api('GET', `${A}/${json.artifact.id}/content`);
      assert.equal(headers['content-type'], 'text/vtt; charset=utf-8');
      assert.equal(buffer.toString(), body);
      assert.match((await api('GET', `${A}/${json.artifact.id}/text`)).json.text, /^\uFEFF?WEBVTT/);
    }
    for (const body of ['1\n00:00:00,000 --> 00:00:02,000\nHola\n', 'WEBVTTX\n', ' WEBVTT\n']) {
      const res = await upload('es-srt.vtt', Buffer.from(body));
      assert.equal(res.status, 415, body);
      assert.match(res.json.error.message, /begin with a line that says WEBVTT/);
    }
  });

  test('it has no text, and the refusal says where its bytes are', async () => {
    const { artifact } = (await upload('mudo.mp4', movie({ seed: 15 }))).json;
    const res = await api('GET', `${A}/${artifact.id}/text`);
    assert.equal(res.status, 415);
    assert.match(res.json.error.message, new RegExp(`${artifact.id}/content`));
  });

  test('what a server that stopped had halfway is gone when it starts again, and the rest is there', async () => {
    const clip = movie({ bytes: 6 * MB, seed: 16 });
    const { artifact } = (await upload('sigue.mp4', clip)).json;
    const pieces = prism.pieces();
    prism.db.prepare("INSERT INTO artifact_pieces VALUES ('a-medias', 0, x'00')").run();
    await prism.stop();
    prism = await startPrism(dataDir);
    // A browser's cookies ignore the port, so each server names its own after it.
    cookie = cookie.replace(/^prism_session_\d+/, `prism_session_${prism.server.address().port}`);
    assert.equal(prism.pieces(), pieces);
    assert.ok((await api('GET', `${A}/${artifact.id}/content`)).buffer.equals(clip));
  });
});
