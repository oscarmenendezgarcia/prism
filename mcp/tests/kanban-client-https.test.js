/**
 * The MCP server's client and the protocol of KANBAN_API_URL: an https Prism is asked over TLS,
 * with its certificate checked, and the token never travels over plain http.
 *
 * The client reads its address when it loads, and Node its certificates when it starts, so each
 * case runs the client in a process of its own.
 *
 * Run: node --test mcp/tests/kanban-client-https.test.js
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

const CLIENT = new URL('../kanban-client.js', import.meta.url).href;
const TOKEN = 'prism_test';

let dir;
let cert;
let secure;
let plain;
/** What each server was asked: [path, the Authorization header]. */
const asked = { secure: [], plain: [] };

const listen = (server, host = '127.0.0.1') => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, host, () => resolve(server.address().port));
});

/** `listSpaces()` of a client started with that address, and no TLS or proxy setting of this shell. */
function listSpaces(apiUrl, env = {}) {
  const { NODE_TLS_REJECT_UNAUTHORIZED, NODE_EXTRA_CA_CERTS, NODE_USE_ENV_PROXY, ...clean } = process.env;
  return new Promise((resolve, reject) => {
    const code = `const { listSpaces } = await import(${JSON.stringify(CLIENT)}); console.log(JSON.stringify(await listSpaces()));`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...clean, KANBAN_API_URL: apiUrl, PRISM_TOKEN: TOKEN, ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => {
      if (status === 0) resolve(JSON.parse(stdout));
      else reject(new Error(`the client ended with ${status}: ${stderr}`));
    });
  });
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-https-'));
  cert = path.join(dir, 'cert.pem');
  const key = path.join(dir, 'key.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert], { stdio: 'pipe' });
  const answer = (log) => (req, res) => {
    log.push([req.url, req.headers.authorization]);
    res.end('[{"id":"web"}]');
  };
  secure = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, answer(asked.secure));
  plain = http.createServer(answer(asked.plain));
  await listen(secure);
  await listen(plain);
});

after(() => {
  for (const server of [secure, plain]) { server.closeAllConnections(); server.close(); }
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('the protocol of KANBAN_API_URL', () => {
  it('https goes over TLS, with the token and the path of the base', async () => {
    const spaces = await listSpaces(`https://127.0.0.1:${secure.address().port}/api/v1/`, { NODE_EXTRA_CA_CERTS: cert });
    assert.deepEqual(spaces, [{ id: 'web' }]);
    assert.deepEqual(asked.secure.at(-1), ['/api/v1/spaces', `Bearer ${TOKEN}`]);
  });

  it('a certificate nobody vouches for is an error, and the server gets nothing', async () => {
    const already = asked.secure.length;
    const result = await listSpaces(`https://127.0.0.1:${secure.address().port}/api/v1`);
    assert.equal(result.code, 'REQUEST_ERROR');
    assert.match(result.message, /certificate/);
    assert.equal(asked.secure.length, already);
  });

  it('an https address never falls back to http', async () => {
    const result = await listSpaces(`https://127.0.0.1:${plain.address().port}/api/v1`);
    assert.equal(result.error, true);
    assert.deepEqual(asked.plain, []);
  });

  it('http still works, also at an IPv6 address', async (t) => {
    assert.deepEqual(await listSpaces(`http://127.0.0.1:${plain.address().port}/api/v1`), [{ id: 'web' }]);

    const v6 = http.createServer((req, res) => res.end('[]'));
    let port;
    try { port = await listen(v6, '::1'); } catch { t.diagnostic('no IPv6 here'); return; }
    try {
      assert.deepEqual(await listSpaces(`http://[::1]:${port}/api/v1`), []);
    } finally {
      v6.closeAllConnections();
      v6.close();
    }
  });

  it('anything else is refused, without repeating the address, which can hold a password', async () => {
    for (const address of ['ftp://ana:pa55@prism.lan', 'pa55']) {
      const result = await listSpaces(address);
      assert.equal(result.code, 'INVALID_URL');
      assert.ok(!result.message.includes('pa55'));
    }
  });
});
