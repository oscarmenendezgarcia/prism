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

const { registerMcp } = require('../bin/init.js');

const PACKAGE_ROOT   = '/opt/prism-kanban';
const MCP_SERVER     = path.resolve(PACKAGE_ROOT, 'mcp', 'mcp-server.js');
const PRISM_ENTRY    = { command: 'node', args: [MCP_SERVER] };

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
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

    assert.deepEqual(result, { action: 'created' });
    assert.deepEqual(readJson(claudeJson), { mcpServers: { prism: PRISM_ENTRY } });
    assert.equal(fs.statSync(claudeJson).mode & 0o777, 0o600);
    assert.equal(fs.existsSync(claudeJson + '.tmp'), false, 'no temp file left behind');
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

    assert.deepEqual(result, { action: 'updated' });
    assert.deepEqual(readJson(claudeJson), {
      numStartups: 42,
      projects: { '/some/project': { allowedTools: ['Bash'] } },
      mcpServers: { other, prism: PRISM_ENTRY },
    });
    assert.equal(fs.statSync(claudeJson).mode & 0o777, 0o640, 'keeps the file mode');
  });

  test('stale prism entry is updated; a current one is left unchanged', () => {
    writeJson(claudeJson, { mcpServers: { prism: { command: 'node', args: ['/old/mcp-server.js'] } } });

    assert.deepEqual(registerMcp(PACKAGE_ROOT, home), { action: 'updated' });
    assert.deepEqual(readJson(claudeJson).mcpServers.prism, PRISM_ENTRY);

    const before = fs.readFileSync(claudeJson, 'utf8');
    assert.deepEqual(registerMcp(PACKAGE_ROOT, home), { action: 'unchanged' });
    assert.equal(fs.readFileSync(claudeJson, 'utf8'), before);
  });

  test('malformed ~/.claude.json: aborts without writing anything', (t) => {
    t.mock.method(console, 'error', () => {});
    fs.writeFileSync(claudeJson, '{ "numStartups": 1, ');
    writeJson(legacySettings, { mcpServers: { prism: { command: 'node', args: ['/old.js'] } } });

    const result = registerMcp(PACKAGE_ROOT, home);

    assert.deepEqual(result, { action: 'unchanged' });
    assert.equal(fs.readFileSync(claudeJson, 'utf8'), '{ "numStartups": 1, ');
    assert.equal(fs.existsSync(claudeJson + '.tmp'), false);
    assert.ok(readJson(legacySettings).mcpServers.prism, 'legacy file untouched on abort');
    assert.match(console.error.mock.calls[0].arguments[0], /\.claude\.json contains invalid JSON/);
  });

  test('legacy ~/.claude/settings.json: removes only mcpServers.prism', () => {
    const other = { command: 'node', args: ['/other.js'] };
    writeJson(legacySettings, {
      permissions: { allow: ['Bash(ls:*)'] },
      mcpServers: { prism: { command: 'node', args: ['/old/mcp-server.js'] }, other },
    });

    const result = registerMcp(PACKAGE_ROOT, home);

    assert.deepEqual(result, { action: 'created' });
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

    assert.deepEqual(registerMcp(PACKAGE_ROOT, home), { action: 'unchanged' });
    assert.deepEqual(readJson(legacySettings), { mcpServers: {} });
  });
});
