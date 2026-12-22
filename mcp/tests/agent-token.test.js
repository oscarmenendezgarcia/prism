/**
 * The agent token from PRISM_TOKEN or the file PRISM_TOKEN_FILE names (PB-27).
 *
 * Run: node --test mcp/tests/agent-token.test.js
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { readAgentToken } from '../agent-token.js';

const TOKEN = 'prism_0123456789abcdef0123456789abcdef';

describe('readAgentToken', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'prism-token-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  const file = (name, content, mode = 0o600) => {
    const path = join(dir, name);
    writeFileSync(path, content);
    chmodSync(path, mode);
    return path;
  };
  // No message may carry the token or any piece of it.
  const noSecretIn = (result) => {
    for (const said of [...result.warnings, result.problem ?? '']) assert.ok(!said.includes(TOKEN.slice(6, 14)), said);
  };

  it('reads the token from the file, without the newline', () => {
    const got = readAgentToken({ PRISM_TOKEN_FILE: file('ok.token', `${TOKEN}\n`) });
    assert.deepEqual(got, { token: TOKEN, source: 'PRISM_TOKEN_FILE', warnings: [], problem: null });
  });

  it('prefers PRISM_TOKEN, and says the file is not read', () => {
    const got = readAgentToken({ PRISM_TOKEN: 'prism_fromenv', PRISM_TOKEN_FILE: file('both.token', TOKEN) });
    assert.equal(got.token, 'prism_fromenv');
    assert.equal(got.source, 'PRISM_TOKEN');
    assert.match(got.warnings[0], /PRISM_TOKEN is used/);
  });

  it('gives no token, and no problem, when neither is set', () => {
    assert.deepEqual(readAgentToken({}), { token: null, source: null, warnings: [], problem: null });
    assert.deepEqual(readAgentToken({ PRISM_TOKEN: '  ', PRISM_TOKEN_FILE: '' }), { token: null, source: null, warnings: [], problem: null });
  });

  it('says so when the file is not there', () => {
    const path = join(dir, 'missing.token');
    const got = readAgentToken({ PRISM_TOKEN_FILE: path });
    assert.equal(got.token, null);
    assert.equal(got.problem, `PRISM_TOKEN_FILE ${path} does not exist.`);
  });

  it('warns, without the token, when others can read the file, and still uses it', { skip: process.platform === 'win32' }, () => {
    const path = file('open.token', TOKEN, 0o644);
    const got = readAgentToken({ PRISM_TOKEN_FILE: path });
    assert.equal(got.token, TOKEN);
    assert.equal(got.warnings.length, 1);
    assert.match(got.warnings[0], /can be read by other users \(mode 644\)/);
    assert.match(got.warnings[0], /chmod 600/);
    noSecretIn(got);
    assert.equal(readAgentToken({ PRISM_TOKEN_FILE: file('group.token', TOKEN, 0o640) }).warnings.length, 1);
  });

  it('refuses what is not a file with only a token in it, without showing what it holds', () => {
    const folder = join(dir, 'a-folder');
    mkdirSync(folder);
    assert.match(readAgentToken({ PRISM_TOKEN_FILE: folder }).problem, /is not a regular file/);
    assert.match(readAgentToken({ PRISM_TOKEN_FILE: file('empty.token', '\n') }).problem, /is empty/);
    const two = readAgentToken({ PRISM_TOKEN_FILE: file('two.token', `${TOKEN}\nPRISM_TOKEN=${TOKEN}\n`) });
    assert.equal(two.token, null);
    assert.match(two.problem, /more than one word/);
    noSecretIn(two);
    const big = readAgentToken({ PRISM_TOKEN_FILE: file('big.token', 'x'.repeat(5000)) });
    assert.match(big.problem, /only the token/);
  });
});
