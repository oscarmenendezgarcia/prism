'use strict';

/**
 * Unit tests for registerMcp in bin/init.js: `prism init` registers the MCP
 * server in ~/.claude.json (Claude Code's user scope) and cleans up the entry
 * earlier versions left in ~/.claude/settings.json.
 */

const { describe, test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const { registerMcp, mcpApiUrl, run } = require('../bin/init.js');

const PACKAGE_ROOT   = '/opt/prism-kanban';
const MCP_SERVER     = path.resolve(PACKAGE_ROOT, 'mcp', 'mcp-server.js');
const PRISM_ENTRY    = { command: 'node', args: [MCP_SERVER] };

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function tempFilesIn(dir) {
  return fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'));
}

function writeJson(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2));
}

describe('registerMcp', () => {
  let home, claudeJson, legacySettings;

  beforeEach(() => {
    home           = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-init-home-'));
    claudeJson     = path.join(home, '.claude.json');
    legacySettings = path.join(home, '.claude', 'settings.json');
  });

  afterEach(() => {
    fs.rmSync(home, { recursive: true, force: true });
  });

  test('fresh HOME: creates ~/.claude.json with the prism entry, privately', () => {
    const result = registerMcp(PACKAGE_ROOT, home);

    assert.deepEqual(result, { action: 'created', hasToken: false });
    assert.deepEqual(readJson(claudeJson), { mcpServers: { prism: PRISM_ENTRY } });
    assert.equal(fs.statSync(claudeJson).mode & 0o777, 0o600);
    assert.deepEqual(tempFilesIn(home), [], 'no temp file left behind');
    assert.equal(fs.existsSync(legacySettings), false, 'must not create ~/.claude/settings.json');
  });

  test('existing ~/.claude.json: keeps other keys and other servers', () => {
    const other = { command: 'npx', args: ['-y', 'other-server'], env: { TOKEN: 'x' } };
    writeJson(claudeJson, {
      numStartups: 42,
      projects: { '/some/project': { allowedTools: ['Bash'] } },
      mcpServers: { other },
    });
    fs.chmodSync(claudeJson, 0o640);

    const result = registerMcp(PACKAGE_ROOT, home);

    assert.deepEqual(result, { action: 'updated', hasToken: false });
    assert.deepEqual(readJson(claudeJson), {
      numStartups: 42,
      projects: { '/some/project': { allowedTools: ['Bash'] } },
      mcpServers: { other, prism: PRISM_ENTRY },
    });
    assert.equal(fs.statSync(claudeJson).mode & 0o777, 0o640, 'keeps the file mode');
  });

  test('stale prism entry is updated; a current one is left unchanged', () => {
    writeJson(claudeJson, { mcpServers: { prism: { command: 'node', args: ['/old/mcp-server.js'] } } });

    assert.deepEqual(registerMcp(PACKAGE_ROOT, home), { action: 'updated', hasToken: false });
    assert.deepEqual(readJson(claudeJson).mcpServers.prism, PRISM_ENTRY);

    const before = fs.readFileSync(claudeJson, 'utf8');
    assert.deepEqual(registerMcp(PACKAGE_ROOT, home), { action: 'unchanged', hasToken: false });
    assert.equal(fs.readFileSync(claudeJson, 'utf8'), before);
  });

  test('a token in the file brings the mode down to 0600', () => {
    // Claude Code creates ~/.claude.json itself, at 0644 under a normal umask.
    // A 90-day agent token must not sit world-readable in it.
    writeJson(claudeJson, { numStartups: 7, mcpServers: { other: { command: 'x' } } });
    fs.chmodSync(claudeJson, 0o644);

    const result = registerMcp(PACKAGE_ROOT, home, { token: 'tok-1' });

    assert.deepEqual(result, { action: 'updated', hasToken: true });
    assert.equal(fs.statSync(claudeJson).mode & 0o777, 0o600);
    assert.deepEqual(readJson(claudeJson).mcpServers.other, { command: 'x' }, 'the rest is untouched');
  });

  test('without a token the file keeps the mode it had', () => {
    writeJson(claudeJson, { mcpServers: {} });
    fs.chmodSync(claudeJson, 0o644);

    assert.deepEqual(registerMcp(PACKAGE_ROOT, home), { action: 'updated', hasToken: false });
    assert.equal(fs.statSync(claudeJson).mode & 0o777, 0o644, 'no secret, no reason to change it');
  });

  for (const [name, content] of [
    ['malformed JSON',        '{ "numStartups": 1, '],
    ['an array root',         '[]'],
    ['a string mcpServers',   '{"numStartups":1,"mcpServers":"prism"}'],
  ]) {
    test(`~/.claude.json with ${name}: skips without writing anything`, (t) => {
      t.mock.method(console, 'error', () => {});
      fs.writeFileSync(claudeJson, content);
      writeJson(legacySettings, { mcpServers: { prism: { command: 'node', args: ['/old.js'] } } });

      const result = registerMcp(PACKAGE_ROOT, home);

      assert.deepEqual(result, { action: 'skipped' });
      assert.equal(fs.readFileSync(claudeJson, 'utf8'), content);
      assert.deepEqual(tempFilesIn(home), []);
      assert.ok(readJson(legacySettings).mcpServers.prism, 'legacy file untouched on abort');
      assert.match(console.error.mock.calls[0].arguments[0], /\.claude\.json is not valid JSON/);
    });
  }

  test('symlinked ~/.claude.json: keeps the link and writes the target', () => {
    const target = path.join(home, 'dotfiles', 'claude.json');
    writeJson(target, { numStartups: 3, mcpServers: { other: { command: 'x' } } });
    fs.symlinkSync(target, claudeJson);

    assert.deepEqual(registerMcp(PACKAGE_ROOT, home), { action: 'updated', hasToken: false });

    assert.ok(fs.lstatSync(claudeJson).isSymbolicLink(), 'the link survives');
    assert.deepEqual(readJson(target), {
      numStartups: 3,
      mcpServers: { other: { command: 'x' }, prism: PRISM_ENTRY },
    });
    assert.deepEqual(tempFilesIn(home), []);
    assert.deepEqual(tempFilesIn(path.dirname(target)), []);
  });

  test('a failed legacy cleanup is logged, removes its temp file and keeps the registration', (t) => {
    const errors = [];
    t.mock.method(console, 'error', (msg) => errors.push(msg));
    const rename = fs.renameSync;
    t.mock.method(fs, 'renameSync', (from, to) => {
      if (to.endsWith('settings.json')) throw new Error('disk full');
      return rename(from, to);
    });
    writeJson(legacySettings, { mcpServers: { prism: { command: 'node', args: ['/old.js'] } } });

    const result = registerMcp(PACKAGE_ROOT, home);

    assert.deepEqual(result, { action: 'created', hasToken: false });
    assert.deepEqual(readJson(claudeJson).mcpServers.prism, PRISM_ENTRY);
    assert.ok(readJson(legacySettings).mcpServers.prism, 'legacy file left as it was');
    assert.deepEqual(tempFilesIn(path.dirname(legacySettings)), [], 'temp file removed on failure');
    assert.equal(errors.length, 1);
    assert.match(errors[0], /could not remove the old entry .*disk full/);
  });

  test('legacy ~/.claude/settings.json: removes only mcpServers.prism', () => {
    const other = { command: 'node', args: ['/other.js'] };
    writeJson(legacySettings, {
      permissions: { allow: ['Bash(ls:*)'] },
      mcpServers: { prism: { command: 'node', args: ['/old/mcp-server.js'] }, other },
    });

    const result = registerMcp(PACKAGE_ROOT, home);

    assert.deepEqual(result, { action: 'created', hasToken: false });
    assert.deepEqual(readJson(legacySettings), {
      permissions: { allow: ['Bash(ls:*)'] },
      mcpServers: { other },
    });
    assert.deepEqual(readJson(claudeJson).mcpServers.prism, PRISM_ENTRY);
  });

  test('legacy settings.json without a prism entry is not rewritten', () => {
    fs.mkdirSync(path.dirname(legacySettings), { recursive: true });
    const content = '{"permissions":{"allow":[]}}';
    fs.writeFileSync(legacySettings, content);

    registerMcp(PACKAGE_ROOT, home);

    assert.equal(fs.readFileSync(legacySettings, 'utf8'), content);
  });

  test('legacy cleanup also runs when ~/.claude.json is already current', () => {
    writeJson(claudeJson, { mcpServers: { prism: PRISM_ENTRY } });
    writeJson(legacySettings, { mcpServers: { prism: PRISM_ENTRY } });

    assert.deepEqual(registerMcp(PACKAGE_ROOT, home), { action: 'unchanged', hasToken: false });
    assert.deepEqual(readJson(legacySettings), {}, 'an emptied mcpServers is dropped');
  });
});

describe('registerMcp with a token and URL', () => {
  let home, claudeJson;

  beforeEach(() => {
    home       = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-init-home-'));
    claudeJson = path.join(home, '.claude.json');
  });

  afterEach(() => {
    fs.rmSync(home, { recursive: true, force: true });
  });

  test('writes PRISM_TOKEN and KANBAN_API_URL into the entry env', () => {
    const result = registerMcp(PACKAGE_ROOT, home, { token: 'tok-1', apiUrl: 'http://prism.lan:3000/api/v1' });

    assert.deepEqual(result, { action: 'created', hasToken: true });
    assert.deepEqual(readJson(claudeJson).mcpServers.prism, {
      ...PRISM_ENTRY,
      env: { KANBAN_API_URL: 'http://prism.lan:3000/api/v1', PRISM_TOKEN: 'tok-1' },
    });
    assert.equal(fs.statSync(claudeJson).mode & 0o777, 0o600, 'the token stays private');
  });

  test('running again without a token keeps the saved token and other env keys', () => {
    writeJson(claudeJson, { mcpServers: { prism: { ...PRISM_ENTRY, env: { PRISM_TOKEN: 'tok-1', PRISM_ACTOR: 'bot' } } } });

    assert.deepEqual(registerMcp(PACKAGE_ROOT, home), { action: 'unchanged', hasToken: true });
    assert.deepEqual(readJson(claudeJson).mcpServers.prism.env, { PRISM_TOKEN: 'tok-1', PRISM_ACTOR: 'bot' });
  });

  test('a new token replaces the old one', () => {
    writeJson(claudeJson, { mcpServers: { prism: { ...PRISM_ENTRY, env: { PRISM_TOKEN: 'tok-1' } } } });

    assert.deepEqual(registerMcp(PACKAGE_ROOT, home, { token: 'tok-2' }), { action: 'updated', hasToken: true });
    assert.deepEqual(readJson(claudeJson).mcpServers.prism.env, { PRISM_TOKEN: 'tok-2' });
  });
});

describe('mcpApiUrl', () => {
  for (const [given, expected] of [
    ['http://localhost:3000',           'http://localhost:3000/api/v1'],
    ['http://localhost:3000/',          'http://localhost:3000/api/v1'],
    ['https://prism.example.com/api/v1/', 'https://prism.example.com/api/v1'],
    ['https://example.com/prism',       'https://example.com/prism/api/v1'],
  ]) {
    test(`${given} → ${expected}`, () => {
      assert.equal(mcpApiUrl(given), expected);
    });
  }

  test('rejects what is not an http(s) URL', () => {
    assert.throws(() => mcpApiUrl('localhost:3000'));
    assert.throws(() => mcpApiUrl('not a url'));
  });
});

describe('run', () => {
  test('a skipped MCP registration is reported as a warning', async (t) => {
    const home    = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-init-home-'));
    const dataDir = path.join(home, 'data');
    const savedPath = process.env.PATH;
    t.after(() => {
      process.env.PATH = savedPath;
      fs.rmSync(home, { recursive: true, force: true });
    });
    // Without PATH, the `claude mcp list` check finds no claude binary.
    process.env.PATH = '';
    const lines = [];
    t.mock.method(console, 'log', (msg) => lines.push(msg));
    t.mock.method(console, 'error', () => {});
    fs.writeFileSync(path.join(home, '.claude.json'), '[]');

    await run({ dataDir, noStart: true, homedir: home, packageRoot: PACKAGE_ROOT });

    assert.ok(lines.some((l) => /\[init\] mcp {8}: WARNING — not registered/.test(l)), lines.join('\n'));
    assert.ok(!lines.some((l) => /\(skipped\)|\(unchanged\)/.test(l)));
    assert.ok(lines.includes('[init] claude     : not found — skipping MCP verification'));
    assert.equal(lines.at(-1), '[init] Done with warnings: 1');
  });

  async function runInit(t, flags, env = {}) {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-init-home-'));
    const saved = { PATH: process.env.PATH, PRISM_TOKEN: process.env.PRISM_TOKEN };
    t.after(() => {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k]; else process.env[k] = v;
      }
      fs.rmSync(home, { recursive: true, force: true });
    });
    process.env.PATH = '';
    delete process.env.PRISM_TOKEN;
    Object.assign(process.env, env);
    const lines = [];
    t.mock.method(console, 'log', (msg) => lines.push(msg));
    t.mock.method(console, 'error', (msg) => lines.push(msg));
    await run({ dataDir: path.join(home, 'data'), noStart: true, homedir: home, packageRoot: PACKAGE_ROOT, ...flags });
    const claudeJson = path.join(home, '.claude.json');
    const entry = fs.existsSync(claudeJson) ? readJson(claudeJson).mcpServers.prism : undefined;
    return { lines, entry };
  }

  test('without a token: registers, and says how to get one', async (t) => {
    const { lines, entry } = await runInit(t, {});

    assert.deepEqual(entry, PRISM_ENTRY);
    const out = lines.join('\n');
    assert.match(out, /agent token: WARNING — none/);
    assert.match(out, /user menu → API tokens → agent token/);
    assert.match(out, /prism init --token <agent token>/);
    assert.equal(lines.at(-1), '[init] Done with warnings: 1');
  });

  test('--token and --url go into the entry, and the token is never printed', async (t) => {
    const { lines, entry } = await runInit(t, { token: 'secret-agent-token', url: 'http://prism.lan:4000' });

    assert.deepEqual(entry.env, { KANBAN_API_URL: 'http://prism.lan:4000/api/v1', PRISM_TOKEN: 'secret-agent-token' });
    const out = lines.join('\n');
    assert.ok(!out.includes('secret-agent-token'), out);
    assert.match(out, /agent token: saved in /);
    assert.match(out, /mcp url {4}: http:\/\/prism\.lan:4000\/api\/v1/);
    assert.equal(lines.at(-1), '[init] Done.');
  });

  test('PRISM_TOKEN in the environment is used when --token is absent', async (t) => {
    const { lines, entry } = await runInit(t, {}, { PRISM_TOKEN: 'env-token' });

    assert.equal(entry.env.PRISM_TOKEN, 'env-token');
    assert.ok(!lines.join('\n').includes('env-token'));
  });

  // The MCP server falls back to :3000, so a Prism started on another port has to
  // be named in the entry — this is the path init itself recommends ("set PORT=<n>").
  test('a server on another port is written into the entry as KANBAN_API_URL', async (t) => {
    const { lines, entry } = await runInit(t, { token: 'tok-port', port: 4000 });

    assert.deepEqual(entry.env, { KANBAN_API_URL: 'http://localhost:4000/api/v1', PRISM_TOKEN: 'tok-port' });
    assert.match(lines.join('\n'), /mcp url {4}: http:\/\/localhost:4000\/api\/v1/);
  });

  test('the default port writes no KANBAN_API_URL, since that is the server\u2019s own default', async (t) => {
    const { entry } = await runInit(t, { token: 'tok-3000' });

    assert.deepEqual(entry.env, { PRISM_TOKEN: 'tok-3000' });
  });

  test('an invalid --url stops before writing anything', async (t) => {
    t.after(() => { process.exitCode = undefined; });
    const { lines, entry } = await runInit(t, { token: 'secret-agent-token', url: 'localhost:3000' });

    assert.equal(process.exitCode, 2);
    assert.equal(entry, undefined);
    assert.match(lines.join('\n'), /--url must be/);
  });
});
