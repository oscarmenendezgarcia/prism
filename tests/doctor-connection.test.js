'use strict';

/**
 * tests/doctor-connection.test.js — `prism doctor` for an agent: the Prism it connects to and its
 * token, against a real server with accounts, through the real CLI.
 *
 * Run with: node --test tests/doctor-connection.test.js
 */

const { describe, test, before, after } = require('node:test');
const assert    = require('node:assert/strict');
const fs        = require('fs');
const http      = require('http');
const os        = require('os');
const path      = require('path');
const { spawn } = require('child_process');

const { startServer }     = require('../server');
const { checkConnection } = require('../src/utils/doctor/connection');

const CLI = path.join(__dirname, '..', 'bin', 'cli.js');
const DAY_MS = 24 * 60 * 60 * 1000;

let dir;
let server;
let base;
let accounts;
let member;
let tokenSeq = 0;

/** A token of the member, saved in a 600 file. */
function makeToken(options = {}) {
  const made = accounts.createApiToken({ userId: member.id, name: 't', access: 'full', kind: 'agent', harness: 'codex', days: 90, ...options });
  return { ...made, file: saveToken(made.secret) };
}

function saveToken(text) {
  const file = path.join(dir, `agent-${++tokenSeq}.token`);
  fs.writeFileSync(file, `${text}\n`, { mode: 0o600 });
  return file;
}

/** Runs the CLI without blocking: the server it asks lives in this process. */
function doctor(args, env = {}) {
  const { KANBAN_API_URL, PRISM_TOKEN, PRISM_TOKEN_FILE, ...clean } = process.env;
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, 'doctor', ...args], { env: { ...clean, PRISM_NO_UPDATE_CHECK: '1', NO_COLOR: '1', ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

async function doctorJson(args, env) {
  const run = await doctor([...args, '--json'], env);
  const { ok, target, checks } = JSON.parse(run.stdout);
  return { ...run, ok, target, names: checks.map((c) => c.name), check: (name) => checks.find((c) => c.name === name) };
}

/** A server that answers every request in the same way. */
async function fakeServer(respond) {
  const seen = [];
  const fake = http.createServer((req, res) => { seen.push(req.headers); respond(res); });
  await new Promise((resolve) => fake.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${fake.address().port}`, seen, close: () => new Promise((resolve) => { fake.closeAllConnections(); fake.close(resolve); }) };
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-doctor-agent-'));
  server = startServer({ port: 0, dataDir: path.join(dir, 'data'), silent: true });
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  accounts = server._store.accounts;
  const post = async (url, body, cookie) => {
    const res = await fetch(`${base}/api/v1${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: JSON.stringify(body) });
    assert.ok(res.ok, `${url}: HTTP ${res.status}`);
    return { json: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  };
  const setupCode = fs.readFileSync(path.join(dir, 'data', 'setup-code'), 'utf8').trim();
  const admin = await post('/auth/setup', { name: 'Ana', email: 'ana@example.com', password: 'correct horse battery', setupCode });
  member = admin.json.user;
  await post('/spaces', { name: 'Web', key: 'WEB' }, admin.cookie);
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  server._store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('prism doctor with a connection', () => {
  test('a good token: whose it is, when it expires and its spaces, and nothing of this machine', async () => {
    const token = makeToken();
    const run = await doctorJson(['--url', base, '--token-file', token.file]);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.equal(run.target, 'connection');
    assert.deepEqual(run.names, ['node-version', 'prism-server', 'token-source', 'token', 'token-expiry', 'spaces']);
    assert.match(run.check('token').message, /Codex · Ana/);
    assert.match(run.check('token-expiry').message, new RegExp(`${token.expiresAt.slice(0, 10)} \\(in (89|90) days\\)`));
    assert.match(run.check('spaces').message, /^all, \d+: .*Web/);
  });

  test('the same from the variables of the MCP server, with the API base as the URL', async () => {
    const { file } = makeToken();
    const run = await doctorJson([], { KANBAN_API_URL: `${base}/api/v1`, PRISM_TOKEN_FILE: file });
    assert.equal(run.status, 0, run.stdout);
    assert.equal(run.check('token').status, 'pass');
  });

  test('taken from the variables, the text says so; --data-dir checks this machine all the same', async () => {
    const env = { KANBAN_API_URL: base, PRISM_TOKEN_FILE: makeToken().file };
    assert.match((await doctor([], env)).stdout, /from KANBAN_API_URL, PRISM_TOKEN_FILE; for this machine, unset them or pass --data-dir/);
    const local = await doctorJson(['--data-dir', path.join(dir, 'local')], env);
    assert.equal(local.target, 'machine');
    assert.ok(local.names.includes('data-dir-writable'));
    assert.ok(!local.names.includes('prism-server'));
  });

  test('--token-file wins over PRISM_TOKEN', async () => {
    const run = await doctorJson(['--url', base, '--token-file', makeToken().file], { PRISM_TOKEN: 'prism_other' });
    assert.equal(run.check('token').status, 'pass', run.stdout);
  });

  test('the text says what it checked and never shows the token', async () => {
    const token = makeToken();
    const run = await doctor(['--url', base, '--token-file', token.file]);
    assert.match(run.stdout, /connection of an agent/);
    assert.match(run.stdout, /6\/6 checks passed\./);
    assert.ok(!(run.stdout + run.stderr).includes(token.secret));
  });

  test('a token for some spaces names only those', async () => {
    const web = server._store.listSpaces().find((space) => space.name === 'Web');
    const run = await doctorJson(['--url', base, '--token-file', makeToken({ spaceIds: [web.id] }).file]);
    assert.equal(run.check('spaces').message, '1: Web');
  });

  test('a revoked token and an expired one fail, and stop there', async () => {
    const revoked = makeToken();
    accounts.deleteApiToken(revoked.id, member.id);
    const expired = makeToken({ days: -1 });
    for (const { file } of [revoked, expired]) {
      const run = await doctorJson(['--url', base, '--token-file', file]);
      assert.equal(run.status, 1);
      assert.equal(run.check('token').status, 'fail');
      assert.match(run.check('token').message, /HTTP 401/);
      assert.equal(run.check('spaces'), undefined);
    }
  });

  test('a token about to expire, one that never does and a personal one', async () => {
    const soon = await doctorJson(['--url', base, '--token-file', makeToken({ days: 5 }).file]);
    assert.equal(soon.check('token-expiry').status, 'warn');
    assert.equal(soon.status, 0);

    const never = await doctorJson(['--url', base, '--token-file', makeToken({ days: null }).file]);
    assert.deepEqual([never.check('token-expiry').status, never.check('token-expiry').message], ['pass', 'does not expire']);

    const personal = await doctorJson(['--url', base, '--token-file', makeToken({ kind: 'personal' }).file]);
    assert.equal(personal.check('token').status, 'warn');
    assert.match(personal.check('token').message, /not an agent token/);
  });

  test('no token: the server is checked, and a warning says how to give one', async () => {
    const run = await doctorJson(['--url', base]);
    assert.equal(run.status, 0);
    assert.equal(run.check('prism-server').status, 'pass');
    assert.equal(run.check('token-source').status, 'warn');
    assert.equal(run.check('token'), undefined);
  });

  test('a token file that is missing or that others can read', async () => {
    const missing = await doctorJson(['--url', base, '--token-file', path.join(dir, 'nope')]);
    assert.equal(missing.status, 1);
    assert.match(missing.check('token-source').message, /nope does not exist/);

    const { file } = makeToken();
    fs.chmodSync(file, 0o644);
    const open = await doctorJson(['--url', base, '--token-file', file]);
    assert.equal(open.check('token-source').status, 'warn');
    assert.match(open.check('token-source').message, /chmod 600/);
    assert.equal(open.check('token').status, 'pass');
  });

  test('a token no header can carry is refused without showing it', async () => {
    const run = await doctor(['--url', base, '--json'], { PRISM_TOKEN: 'prism_sécrèt\nx' });
    assert.equal(run.status, 1);
    assert.match(run.stdout, /is not a token/);
    assert.ok(!(run.stdout + run.stderr).includes('prism_s'), run.stdout + run.stderr);
  });

  test('a flag without its value or with --data-dir, or a URL that is not one, is a usage error that quotes nothing', async () => {
    for (const args of [['--url'], ['--token-file'], ['--url', base, '--data-dir', dir], ['--url', 'ftp://ana:pa55@prism.lan']]) {
      const run = await doctor(args);
      assert.equal(run.status, 2, args.join(' '));
      assert.ok(!run.stderr.includes('pa55'));
    }
  });
});

describe('what is at the URL is not a Prism that works', () => {
  test('nothing listening', async () => {
    const gone = await fakeServer((res) => res.end());
    await gone.close();
    const run = await doctorJson(['--url', gone.url, '--token-file', makeToken().file]);
    assert.equal(run.status, 1);
    assert.match(run.check('prism-server').message, /nothing is listening/);
    assert.equal(run.check('token'), undefined);
  });

  test('another program, or a redirect, never gets the token', async () => {
    const { file } = makeToken();
    const other = await fakeServer((res) => { res.setHeader('Content-Type', 'text/html'); res.end('<h1>Hi</h1>'); });
    const moved = await fakeServer((res) => { res.writeHead(302, { Location: 'https://prism.example.com/' }); res.end(); });
    try {
      assert.match((await doctorJson(['--url', other.url, '--token-file', file])).check('prism-server').message, /not as Prism \(HTTP 200\)/);
      assert.match((await doctorJson(['--url', moved.url, '--token-file', file])).check('prism-server').message, /redirects to https:\/\/prism\.example\.com\//);
      assert.ok([...other.seen, ...moved.seen].every((headers) => headers.authorization === undefined));
    } finally {
      await other.close();
      await moved.close();
    }
  });
});

describe('checkConnection, for what a real server here does not give', () => {
  const credential = { token: 'prism_x', source: 'PRISM_TOKEN', warnings: [], problem: null };
  const agent = { harness: 'codex', harnessLabel: 'Codex', label: null, spaceIds: null };

  /** A Prism that says this of whoever has the token. */
  const prism = (user, spaces = [{ id: 'a', name: 'A' }]) => async (url, { headers }) => {
    if (url.endsWith('/spaces')) return Response.json(spaces);
    return Response.json({ needsSetup: false, user: headers.Authorization ? user : null });
  };
  const check = async (fetch, name, now) => (await checkConnection({ apiUrl: 'http://p/api/v1', credential }, { fetch, now })).find((c) => c.name === name);

  test('an older Prism, which does not say when the token expires', async () => {
    const found = await check(prism({ name: 'Ana', role: 'member', agent }), 'token-expiry');
    assert.equal(found.status, 'warn');
    assert.match(found.message, /older/);
  });

  test('the last day, and the edge of the warning', async () => {
    const now = Date.parse('2026-12-25T10:00:00.000Z');
    const at = (ms) => prism({ name: 'Ana', role: 'member', agent, tokenExpiresAt: new Date(now + ms).toISOString() });
    assert.match((await check(at(DAY_MS / 2), 'token-expiry', now)).message, /less than a day/);
    assert.match((await check(at(DAY_MS), 'token-expiry', now)).message, /in 1 day\)/);
    assert.equal((await check(at(14 * DAY_MS - 1), 'token-expiry', now)).status, 'warn');
    assert.equal((await check(at(14 * DAY_MS), 'token-expiry', now)).status, 'pass');
  });

  test('a viewer\'s token only reads', async () => {
    assert.match((await check(prism({ name: 'Ana', role: 'viewer', agent, tokenExpiresAt: null }), 'token')).message, /only read/);
  });

  test('no spaces: a new Prism is a warning; a token made for spaces that are gone fails', async () => {
    assert.equal((await check(prism({ name: 'Ana', role: 'member', agent, tokenExpiresAt: null }, []), 'spaces')).status, 'warn');
    assert.equal((await check(prism({ name: 'Ana', role: 'member', agent: { ...agent, spaceIds: ['x'] }, tokenExpiresAt: null }, []), 'spaces')).status, 'fail');
  });

  test('many spaces: the first ones, and how many more', async () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ id: String(i), name: `S${i}` }));
    assert.match((await check(prism({ name: 'Ana', role: 'member', agent, tokenExpiresAt: null }, many), 'spaces')).message, /^all, 11: S0, .*S7 and 3 more$/);
  });

  test('a server that never answers, and a failure that quotes the header', async () => {
    const slow = async () => { throw new DOMException('aborted', 'TimeoutError'); };
    assert.match((await check(slow, 'prism-server')).message, /no answer in 5s/);
    const endless = async () => ({ status: 200, headers: new Headers(), json: async () => slow() });
    assert.match((await check(endless, 'prism-server')).message, /no answer in 5s/);
    const leaky = async () => { throw new TypeError('"Bearer prism_x" is an invalid header value'); };
    assert.ok(!(await check(leaky, 'prism-server')).message.includes('prism_x'));
  });
});
