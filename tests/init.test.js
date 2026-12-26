'use strict';

/**
 * `prism init` sets up the server and never writes a token into a configuration (PB-15):
 * agents are connected one by one with --harness (tests/connect.test.js).
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const { mcpApiUrl, run } = require('../bin/init.js');

describe('mcpApiUrl', () => {
  for (const [given, expected] of [
    ['http://localhost:3000', 'http://localhost:3000/api/v1'],
    ['http://prism.lan:4000/', 'http://prism.lan:4000/api/v1'],
    ['https://prism.example.com/api/v1/', 'https://prism.example.com/api/v1'],
    ['http://host/prism', 'http://host/prism/api/v1'],
  ]) {
    test(`${given} → ${expected}`, () => {
      assert.equal(mcpApiUrl(given), expected);
    });
  }

  test('rejects what is not an http(s) URL', () => {
    assert.throws(() => mcpApiUrl('localhost:3000'));
    assert.throws(() => mcpApiUrl('ftp://host'));
  });
});

describe('run', () => {
  async function runInit(t, flags) {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-init-home-'));
    t.after(() => {
      process.exitCode = undefined;
      fs.rmSync(home, { recursive: true, force: true });
    });
    const lines = [];
    t.mock.method(console, 'log', (msg) => lines.push(msg));
    t.mock.method(console, 'error', (msg) => lines.push(msg));
    await run({ dataDir: path.join(home, 'data'), noStart: true, homedir: home, ...flags });
    return { lines, home };
  }

  test('sets up the data dir, writes no MCP configuration, and says how to connect each agent', async (t) => {
    const { lines, home } = await runInit(t, {});
    assert.ok(fs.existsSync(path.join(home, 'data', 'settings.json')));
    assert.ok(!fs.existsSync(path.join(home, '.claude.json')));
    const out = lines.join('\n');
    assert.match(out, /prism init --harness claude\|hermes\|pi\|codex --token-file <file>/);
    assert.equal(lines.at(-1), '[init] Done.');
  });

  test('a server on another port is named in the hint', async (t) => {
    const { lines } = await runInit(t, { port: 4000 });
    assert.match(lines.join('\n'), /--token-file <file> --url http:\/\/localhost:4000/);
  });

  test('--token is refused, never printed, and nothing is written (PB-15)', async (t) => {
    const { lines, home } = await runInit(t, { token: 'secret-agent-token' });
    assert.equal(process.exitCode, 2);
    assert.ok(!fs.existsSync(path.join(home, '.claude.json')));
    assert.ok(!fs.existsSync(path.join(home, 'data')));
    const out = lines.join('\n');
    assert.ok(!out.includes('secret-agent-token'), out);
    assert.match(out, /--token-file/);
  });

  test('--harness connects one agent and does not set up a server', async (t) => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-init-cwd-'));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    const tokenFile = path.join(cwd, 'agent.token');
    fs.writeFileSync(tokenFile, 'prism_x\n', { mode: 0o600 });
    const { home } = await runInit(t, { harness: 'pi', tokenFile, cwd, noVerify: true, env: {} });
    assert.equal(process.exitCode, undefined);
    assert.ok(!fs.existsSync(path.join(home, 'data')));
    const entry = JSON.parse(fs.readFileSync(path.join(cwd, '.pi', 'mcp.json'), 'utf8')).mcpServers.prism;
    assert.deepEqual(entry.env, { PRISM_TOKEN_FILE: tokenFile });
  });
});
