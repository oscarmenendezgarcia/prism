'use strict';

/**
 * What waits for someone, told on their phone: what it says, when, once, and until when. Apple is
 * played here: it takes the calls, and reads them with the keys of the phone they are for.
 * Run with: node --test tests/push.test.js
 */

const { describe, test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');

const { startServer } = require('../server');
const { until } = require('./helpers/until');

const PASSWORD = 'correct horse battery';
const HOUR = 3600 * 1000;
const APPLE = 'https://web.push.apple.com';

/** What a browser does with a message (RFC 8291 §3.4). */
function decrypt(body, { pair, auth }) {
  const hkdf = (secret, salt, info, length) => Buffer.from(crypto.hkdfSync('sha256', secret, salt, info, length));
  const salt = body.subarray(0, 16);
  const [theirs, data] = [body.subarray(21, 21 + body[20]), body.subarray(21 + body[20])];
  const secret = hkdf(pair.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), pair.getPublicKey(), theirs]), 32);
  const decipher = crypto.createDecipheriv('aes-128-gcm', hkdf(secret, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(secret, salt, 'Content-Encoding: nonce\0', 12));
  decipher.setAuthTag(data.subarray(-16));
  const padded = Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]);
  return padded.subarray(0, padded.lastIndexOf(2)).toString();
}

test('the phone of these tests reads the example of RFC 8291', () => {
  const pair = crypto.createECDH('prime256v1');
  pair.setPrivateKey('q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94', 'base64url');
  const body = Buffer.from('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', 'base64url');
  assert.equal(decrypt(body, { pair, auth: Buffer.from('BTBZMqHH6r4Tts7J_aSIgg', 'base64url') }), 'When I grow up, I want to be a watermelon');
});

describe('the phone of someone', () => {
  let dataDir; let server; let base; let maya; let nina; let hermes; let space;
  /** What Apple got, `{ phone, headers, notification }`, and what it answers: a status, or a function that gives it. */
  let got; let answer;
  const phones = new Map();

  const call = async (method, url, as, body, headers) => {
    const res = await fetch(`${base}/api/v1${url}`, { method, headers: { 'Content-Type': 'application/json', ...as, ...headers }, body: body && JSON.stringify(body) });
    return { status: res.status, json: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  };
  const ok = async (...args) => { const { status, json, cookie } = await call(...args); assert.ok(status < 300, JSON.stringify(json)); return cookie ? { Cookie: cookie } : json; };

  function apple({ origin, pathname }, { headers, signal }, onAnswer) {
    assert.equal(origin, APPLE);
    const phone = pathname.slice(1);
    return Object.assign(new EventEmitter(), { async end(body) {
      signal.addEventListener('abort', () => this.emit('error', signal.reason));
      const { web_push: declarative, notification } = JSON.parse(decrypt(body, phones.get(phone)));
      assert.equal(declarative, 8030);
      got.push({ phone, headers, notification });
      const status = typeof answer === 'function' ? await answer() : answer;
      if (status) onAnswer({ statusCode: status, destroy() {} });
      else this.emit('error', new Error('socket hang up'));
    } });
  }

  function newPhone(name) {
    const pair = crypto.createECDH('prime256v1');
    pair.generateKeys();
    const auth = crypto.randomBytes(16);
    phones.set(name, { pair, auth });
    return { endpoint: `${APPLE}/${name}`, keys: { p256dh: pair.getPublicKey('base64url'), auth: auth.toString('base64url') } };
  }
  const turnOn = async (as, phone) => { await ok('PUT', '/push', as, phone, { 'X-Forwarded-Proto': 'https' }); return phone; };

  /** What is told by looking now, as [phone, text]. */
  const told = async () => {
    got.length = 0;
    await server._store.push.look();
    return got.map(({ phone, notification }) => [phone, notification.body]);
  };

  const agentOfNina = async () => ({ Authorization: `Bearer ${(await ok('POST', '/tokens', nina, { kind: 'agent', harness: 'hermes' })).secret}` });
  /** Her agent takes an issue, and asks. */
  const taken = async (title = 'Write the email') => {
    const issue = await ok('POST', `/spaces/${space}/tasks`, nina, { title, type: 'chore' });
    await ok('POST', `/spaces/${space}/tasks/${issue.id}/claim`, hermes, {});
    return issue;
  };
  const ask = async (reason, waitsFor) => {
    const issue = await taken();
    await ok('POST', `/spaces/${space}/tasks/${issue.id}/block`, hermes, { reason, waitsFor });
    return issue;
  };

  const start = async () => {
    server = startServer({ port: 0, dataDir, silent: true });
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
    // The cookie is named after the port, which is another after a restart.
    for (const who of [maya, nina]) if (who) who.Cookie = who.Cookie.replace(/_\d+=/, `_${server.address().port}=`);
  };
  const stop = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    server._store.close();
  };

  beforeEach(async () => {
    got = [];
    answer = 201;
    mock.method(https, 'request', apple);
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-push-'));
    [maya, nina] = [];
    await start();
    maya = await ok('POST', '/auth/setup', {}, { name: 'Maya', email: 'maya@example.com', password: PASSWORD, setupCode: fs.readFileSync(path.join(dataDir, 'setup-code'), 'utf8').trim() });
    const { path: invite } = await ok('POST', '/invites', maya, { email: 'nina@example.com', role: 'member' });
    nina = await ok('POST', `/auth/links/${invite.split('/').pop()}`, {}, { name: 'Nina', password: PASSWORD });
    hermes = await agentOfNina();
    space = (await ok('GET', '/spaces', maya))[0].id;
  });
  afterEach(async () => { await stop(); mock.restoreAll(); fs.rmSync(dataDir, { recursive: true, force: true }); });

  test('is told once what comes to its bell from then on, and where to open it', async () => {
    await ask('There before', 'Maya');
    await turnOn(maya, newPhone('maya'));
    const { key } = await ask('Do we refund it?', 'Maya');
    assert.deepEqual(await told(), [['maya', 'Do we refund it?']]);
    assert.deepEqual(got[0].notification, { title: 'Hermes · Nina', body: 'Do we refund it?', navigate: `https://${new URL(base).host}/?issue=${key}` });
    assert.deepEqual(await told(), []);
  });

  test('is told of work to review, and of an agent of theirs that did not go on; of nothing for someone else', async (t) => {
    await turnOn(maya, newPhone('maya'));
    await turnOn(nina, newPhone('nina'));
    const photos = await taken('Take the photos');
    await ok('POST', `/spaces/${space}/tasks/${photos.id}/submit`, hermes, { summary: 'Nine photos.', reviewer: 'Maya' });
    assert.deepEqual(await told(), [['maya', 'To review: Take the photos']]);
    await ok('POST', `/spaces/${space}/tasks/${photos.id}/answer`, maya, { approved: false, text: 'Darker' });
    assert.deepEqual(await told(), []);
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + HOUR });
    assert.deepEqual(await told(), [['nina', 'Take the photos']]);
    assert.equal(got[0].notification.title, 'Hermes has not picked it up');
  });

  test('is told by a call signed with the key it subscribed to', async () => {
    await turnOn(maya, newPhone('maya'));
    await ask('Which day?', 'Maya');
    await told();
    const { Authorization, TTL, ...headers } = got[0].headers;
    assert.deepEqual(headers, { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Urgency: 'high' });
    assert.ok(TTL > 0);
    assert.equal(fs.statSync(path.join(dataDir, 'push-key')).mode & 0o777, 0o600);
    const { key } = await ok('GET', '/push', maya);
    const [, head, claims, signature, k] = /^vapid t=(.+)\.(.+)\.(.+), k=(.+)$/.exec(Authorization);
    assert.equal(k, key);
    const point = Buffer.from(key, 'base64url');
    const [x, y] = [point.subarray(1, 33), point.subarray(33)].map((half) => half.toString('base64url'));
    const publicKey = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x, y } });
    assert.ok(crypto.verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
    const { aud, exp } = JSON.parse(Buffer.from(claims, 'base64url'));
    assert.equal(aud, APPLE);
    assert.ok(exp * 1000 > Date.now() + HOUR && exp * 1000 < Date.now() + 24 * HOUR);
  });

  test('is told a long question in short', async () => {
    await turnOn(maya, newPhone('maya'));
    await ask('¿'.repeat(1000), 'Maya');
    const [[, text]] = await told();
    assert.ok(text.length <= 500 && text.endsWith('…'));
  });

  test('is not told what was answered before the next look', async () => {
    await turnOn(maya, newPhone('maya'));
    const issue = await ask('Which day?', 'Maya');
    await ok('POST', `/spaces/${space}/tasks/${issue.id}/answer`, maya, { text: 'Friday' });
    assert.deepEqual(await told(), []);
  });

  /** The server waits 10 ms at most, between a look and the next too. */
  const restartInAHurry = async (t) => {
    await stop();
    const wait = setTimeout;
    t.mock.method(globalThis, 'setTimeout', (what, ms, ...rest) => wait(what, Math.min(ms, 10), ...rest));
    await start();
  };

  test('is told with nobody asking, again and again', async (t) => {
    await restartInAHurry(t);
    await turnOn(maya, newPhone('maya'));
    for (const question of ['One', 'Two']) {
      await ask(question, 'Maya');
      assert.ok(await until(() => got.at(-1)?.notification.body === question), question);
    }
    assert.equal(got.length, 2);
  });

  test('what Apple could not take is told later, and what it took is not told again, also after a restart', async () => {
    await turnOn(maya, newPhone('maya'));
    await ask('One', 'Maya');
    await ask('Two', 'Maya');
    for (const failure of [503, 403, null]) {
      answer = () => (got.at(-1).notification.body === 'One' ? 201 : failure);
      await assert.rejects(told());
    }
    assert.deepEqual(got.map(({ notification }) => notification.body), ['Two']);
    await stop();
    got.length = 0;
    answer = 201;
    await start();
    assert.ok(await until(() => got.length));
    assert.deepEqual(got.map(({ notification }) => notification.body), ['Two']);
    assert.deepEqual(await told(), []);
  });

  test('that cannot be told is tried at each look, and the log says it once', async (t) => {
    const log = t.mock.method(console, 'error', () => {});
    await restartInAHurry(t);
    await turnOn(maya, newPhone('maya'));
    answer = 503;
    await ask('One', 'Maya');
    assert.ok(await until(() => got.length >= 4));
    assert.equal(log.mock.callCount(), 1);
  });

  test('does not hold back a server that stops', async () => {
    await turnOn(maya, newPhone('maya'));
    await ask('One', 'Maya');
    answer = () => new Promise(() => {});
    const looking = assert.rejects(told(), { name: 'AbortError' });
    await until(() => got.length);
    server._store.push.stop();
    await looking;
  });

  test('that could not be told does not hold back the others', async () => {
    await turnOn(maya, newPhone('maya'));
    await turnOn(nina, newPhone('nina'));
    await ask('For Maya', 'Maya');
    await ask('For Nina', 'Nina');
    answer = () => (got.at(-1).phone === 'maya' ? 503 : 201);
    await assert.rejects(told(), /503/);
    answer = 201;
    assert.deepEqual(await told(), [['maya', 'For Maya']]);
  });

  test('is forgotten when Apple says it is gone', async () => {
    await turnOn(maya, newPhone('maya'));
    await ask('One', 'Maya');
    answer = 410;
    await told();
    answer = 201;
    assert.deepEqual(await told(), []);
  });

  test('goes with its session: signed out, even halfway, or over', async (t) => {
    await turnOn(maya, newPhone('maya'));
    await turnOn(nina, newPhone('nina'));
    for (const question of ['One', 'Two']) await ask(question, 'Maya');
    answer = async () => { await ok('POST', '/auth/logout', maya, {}); return 201; };
    assert.deepEqual(await told(), [['maya', 'One']]);
    await ask('For Nina', 'Nina');
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 40 * 24 * HOUR });
    assert.deepEqual(await told(), []);
  });

  test('goes with the account turned off, and with a new password', async () => {
    const { id } = (await ok('GET', '/users', maya)).find(({ name }) => name === 'Nina');
    const signIn = (password) => ok('POST', '/auth/login', {}, { email: 'nina@example.com', password });
    const reset = async () => {
      const { path: link } = await ok('POST', `/users/${id}/reset-link`, maya, {});
      await ok('POST', `/auth/links/${link.split('/').pop()}`, {}, { password: `${PASSWORD}!` });
    };
    const turnOff = () => ok('PATCH', `/users/${id}`, maya, { active: false });
    for (const [password, lose] of [[PASSWORD, reset], [`${PASSWORD}!`, turnOff]]) {
      nina = await signIn(password);
      hermes = await agentOfNina();
      await turnOn(nina, newPhone('nina'));
      await ask('For Nina', 'Nina');
      await lose();
      assert.deepEqual(await told(), []);
    }
  });

  test('is of whoever turned it on last, and a session has one', async () => {
    await ask('For Nina, before', 'Nina');
    const phone = await turnOn(maya, newPhone('shared'));
    await turnOn(nina, phone);
    await ask('For Maya', 'Maya');
    assert.deepEqual(await told(), []);
    await turnOn(nina, newPhone('new'));
    await ask('For Nina', 'Nina');
    assert.deepEqual(await told(), [['new', 'For Nina']]);
  });

  test('is told nothing by a copy of the database', async () => {
    await turnOn(maya, newPhone('maya'));
    await ask('Which day?', 'Maya');
    await stop();
    const original = dataDir;
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-push-copy-'));
    fs.copyFileSync(path.join(original, 'prism-2.db'), path.join(dataDir, 'prism-2.db'));
    fs.rmSync(original, { recursive: true });
    await start();
    assert.deepEqual(await told(), []);
    await turnOn(maya, newPhone('again'));
    await ask('Which hour?', 'Maya');
    assert.deepEqual(await told(), [['again', 'Which hour?']]);
  });

  test('is only one of Apple, with keys a browser could have made', async () => {
    const { endpoint, keys } = newPhone('x');
    const bad = [
      ...['https://web.push.apple.com.example.com/x', 'https://notpush.apple.com/x', 'http://web.push.apple.com/x', 'https://127.0.0.1/x', 'https://web.push.apple.com:81/x', 'https://a:b@web.push.apple.com/x', 'no', [endpoint], undefined]
        .map((address) => ({ endpoint: address, keys })),
      ...[undefined, null, {}, { ...keys, auth: 'short' }, { ...keys, auth: [keys.auth] }, { ...keys, p256dh: `${'!'.repeat(9000)}${keys.p256dh}` }, { ...keys, p256dh: Buffer.alloc(65, 4).toString('base64url') }]
        .map((given) => ({ endpoint, keys: given })),
    ];
    for (const phone of bad) assert.equal((await call('PUT', '/push', maya, phone)).status, 400, JSON.stringify(phone).slice(0, 200));
  });

  test('may be that of a viewer', async () => {
    const { id } = (await ok('GET', '/users', maya)).find(({ name }) => name === 'Nina');
    await ok('PATCH', `/users/${id}`, maya, { role: 'viewer' });
    await turnOn(nina, newPhone('nina'));
  });

  test('is set only from a session: no token may', async () => {
    const script = { Authorization: `Bearer ${(await ok('POST', '/tokens', maya, { name: 'script', access: 'full', days: 30 })).secret}` };
    for (const as of [hermes, script]) assert.equal((await call('PUT', '/push', as, newPhone('x'))).status, 403);
    assert.equal((await call('PUT', '/push', {}, newPhone('x'))).status, 401);
  });
});
