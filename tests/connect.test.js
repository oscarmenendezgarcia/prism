'use strict';

/**
 * `prism init --harness <h> --token-file <f>` (bin/connect.js, PB-28): one agent, its own token
 * file, written where its harness reads it for that agent alone, idempotent, and without touching
 * what other agents have there.
 */

const { describe, test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');
const { execFileSync } = require('node:child_process');

const connect = require('../bin/connect.js');

const PACKAGE_ROOT = '/opt/prism-kanban';
const NODE = '/usr/bin/node';
const SERVER = path.join(PACKAGE_ROOT, 'mcp', 'mcp-server.js');
const TOKEN = 'prism_never_in_a_config_0123456789';

let root;
let home;
let cwd;
let tokenFile;
let lines;

beforeEach((t) => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'prism-connect-')));
  home = path.join(root, 'home');
  cwd = path.join(root, 'work');
  fs.mkdirSync(home);
  fs.mkdirSync(cwd);
  tokenFile = path.join(root, 'agent.token');
  fs.writeFileSync(tokenFile, `${TOKEN}\n`, { mode: 0o600 });
  lines = [];
  t.mock.method(console, 'log', (msg) => lines.push(msg));
  t.mock.method(console, 'error', (msg) => lines.push(msg));
});
afterEach(() => {
  process.exitCode = undefined;
  fs.rmSync(root, { recursive: true, force: true });
});

const go = (flags) => connect.run({ homedir: home, cwd, env: {}, packageRoot: PACKAGE_ROOT, nodePath: NODE, noVerify: true, tokenFile, ...flags });
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const read = (file) => fs.readFileSync(file, 'utf8');
const mode = (file) => fs.statSync(file).mode & 0o777;
const noTokenAnywhere = (...files) => {
  for (const file of files) assert.ok(!read(file).includes(TOKEN), file);
  assert.ok(!lines.join('\n').includes(TOKEN));
};
const ENTRY = () => ({ command: NODE, args: [SERVER], env: { PRISM_TOKEN_FILE: tokenFile } });

describe('Claude Code', () => {
  test('--scope local (the default) writes this project\'s entry in ~/.claude.json, keeping everything else', () => {
    const claudeJson = path.join(home, '.claude.json');
    fs.writeFileSync(claudeJson, JSON.stringify({
      userID: 'u', mcpServers: { other: { command: 'x' } },
      projects: { [cwd]: { allowedTools: ['Bash'], mcpServers: { mine: { command: 'y' } } }, '/elsewhere': { mcpServers: { prism: { command: 'z' } } } },
    }), { mode: 0o600 });

    const result = go({ harness: 'claude' });
    assert.equal(result.action, 'updated');
    const data = readJson(claudeJson);
    assert.deepEqual(data.projects[cwd].mcpServers.prism, { type: 'stdio', ...ENTRY() });
    assert.deepEqual(data.projects[cwd].mcpServers.mine, { command: 'y' });
    assert.deepEqual(data.projects[cwd].allowedTools, ['Bash']);
    assert.deepEqual(data.projects['/elsewhere'].mcpServers.prism, { command: 'z' }, 'another agent\'s entry');
    assert.deepEqual(data.mcpServers, { other: { command: 'x' } }, 'nothing in the user scope');
    assert.equal(data.userID, 'u');
    assert.equal(mode(claudeJson), 0o600);
    noTokenAnywhere(claudeJson);

    assert.equal(go({ harness: 'claude' }).action, 'unchanged');
  });

  test('from a subfolder or a linked worktree of a repository, the entry goes under its main checkout, as Claude Code keys it', () => {
    const git = (...args) => execFileSync('git', args, { cwd, stdio: 'ignore' });
    git('init', '-q');
    git('-c', 'user.email=a@b', '-c', 'user.name=a', 'commit', '-q', '--allow-empty', '-m', 'x');
    const sub = path.join(cwd, 'sub');
    fs.mkdirSync(sub);
    go({ harness: 'claude', cwd: sub });
    assert.ok(readJson(path.join(home, '.claude.json')).projects[cwd].mcpServers.prism);
    const wt = path.join(root, 'wt');
    git('worktree', 'add', '-q', wt);
    assert.equal(connect.claudeProjectKey(wt), cwd);
  });

  test('--scope project writes ./.mcp.json, readable as a repository file and with no secret', () => {
    const result = go({ harness: 'claude', scope: 'project' });
    assert.equal(result.file, path.join(cwd, '.mcp.json'));
    assert.deepEqual(readJson(result.file).mcpServers.prism, { type: 'stdio', ...ENTRY() });
    assert.equal(mode(result.file), 0o644);
    noTokenAnywhere(result.file);
  });

  test('--scope user only when asked', () => {
    go({ harness: 'claude', scope: 'user' });
    const data = readJson(path.join(home, '.claude.json'));
    assert.deepEqual(data.mcpServers.prism, { type: 'stdio', ...ENTRY() });
    assert.equal(data.projects, undefined);
  });

  test('warns about the token an older prism init left in the user scope (PB-15)', () => {
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { prism: { command: 'node', env: { PRISM_TOKEN: 'old' } } } }));
    go({ harness: 'claude' });
    assert.match(lines.join('\n'), /claude mcp remove --scope user prism/);
  });

  test('a ~/.claude.json that is not JSON is left as it was', () => {
    fs.writeFileSync(path.join(home, '.claude.json'), '{ not json');
    assert.equal(go({ harness: 'claude' }), undefined);
    assert.equal(process.exitCode, 2);
    assert.equal(read(path.join(home, '.claude.json')), '{ not json');
  });
});

describe('Hermes', () => {
  test('--profile writes the config.yaml of that profile, keeping its other servers and lines', () => {
    const profile = path.join(home, '.hermes', 'profiles', 'ares');
    fs.mkdirSync(profile, { recursive: true });
    const file = path.join(profile, 'config.yaml');
    fs.writeFileSync(file, [
      '_config_version: 58',
      'mcp_servers:',
      '  github:',
      '    command: npx',
      '    args:',
      '      - gh-mcp',
      '  prism:',
      '    command: old',
      '    env:',
      '      PRISM_TOKEN: old',
      '',
      '# ── Security',
      'model:',
      '  default: x',
      '',
    ].join('\n'), { mode: 0o600 });

    assert.equal(go({ harness: 'hermes', profile: 'ares' }).action, 'updated');
    const text = read(file);
    assert.equal(text, [
      '_config_version: 58',
      'mcp_servers:',
      '  github:',
      '    command: npx',
      '    args:',
      '      - gh-mcp',
      '  prism:',
      `    command: "${NODE}"`,
      '    args:',
      `      - "${SERVER}"`,
      '    env:',
      `      PRISM_TOKEN_FILE: "${tokenFile}"`,
      '    enabled: true',
      '',
      '# ── Security',
      'model:',
      '  default: x',
      '',
    ].join('\n'));
    assert.equal(mode(file), 0o600);
    noTokenAnywhere(file);
    assert.equal(go({ harness: 'hermes', profile: 'ares' }).action, 'unchanged');
    assert.ok(!fs.existsSync(path.join(home, '.hermes', 'config.yaml')), 'the shared config is not touched');
  });

  test('HERMES_HOME: adds mcp_servers when the file has none, or makes the file', () => {
    const dir = path.join(root, 'hermes-home');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'config.yaml'), 'model:\n  default: x\nmcp_servers: {}\n');
    go({ harness: 'hermes', env: { HERMES_HOME: dir } });
    assert.match(read(path.join(dir, 'config.yaml')), /^model:\n {2}default: x\nmcp_servers:\n {2}prism:\n {4}command: /);
    const fresh = path.join(root, 'fresh');
    fs.mkdirSync(fresh);
    assert.equal(go({ harness: 'hermes', env: { HERMES_HOME: fresh } }).action, 'created');
    assert.match(read(path.join(fresh, 'config.yaml')), /^mcp_servers:\n {2}prism:\n/);
    assert.equal(mode(path.join(fresh, 'config.yaml')), 0o600);
  });

  test('never the shared ~/.hermes: without a profile or HERMES_HOME, or with HERMES_HOME=~/.hermes', () => {
    fs.mkdirSync(path.join(home, '.hermes'));
    assert.equal(go({ harness: 'hermes' }), undefined);
    assert.match(lines.join('\n'), /--profile <profile>, or HERMES_HOME/);
    assert.equal(go({ harness: 'hermes', env: { HERMES_HOME: path.join(home, '.hermes') } }), undefined);
    assert.equal(go({ harness: 'hermes', profile: 'nobody' }), undefined);
    assert.match(lines.join('\n'), /hermes profile create nobody/);
    assert.equal(process.exitCode, 2);
    assert.deepEqual(fs.readdirSync(path.join(home, '.hermes')), []);
  });

  test('a comment at the margin inside mcp_servers does not leave the old entry behind', () => {
    const dir = path.join(root, 'commented');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'config.yaml'), 'mcp_servers:\n  a:\n    command: b\n# disabled for now\n  prism:\n    command: old\n    env:\n      PRISM_TOKEN: old\n# ── Next\nmodel: x\n');
    go({ harness: 'hermes', env: { HERMES_HOME: dir } });
    const text = read(path.join(dir, 'config.yaml'));
    assert.equal(text.match(/^ {2}prism:/gm).length, 1, text);
    assert.ok(!text.includes('PRISM_TOKEN: old'), text);
    assert.match(text, /^ {2}a:\n {4}command: b\n# disabled for now\n {2}prism:\n/m);
    assert.match(text, /enabled: true\n# ── Next\nmodel: x\n$/);
  });

  test('--profile is a name, never a way out of ~/.hermes/profiles', () => {
    fs.mkdirSync(path.join(home, '.hermes', 'profiles'), { recursive: true });
    for (const profile of ['..', '../..', 'a/b']) {
      assert.equal(go({ harness: 'hermes', profile }), undefined, profile);
    }
    assert.ok(!fs.existsSync(path.join(home, '.hermes', 'config.yaml')));
    assert.ok(!fs.existsSync(path.join(home, 'config.yaml')));
  });

  test('an inline mcp_servers it cannot edit safely is left alone', () => {
    const dir = path.join(root, 'inline');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'config.yaml'), 'mcp_servers: { a: { command: b } }\n');
    assert.equal(go({ harness: 'hermes', env: { HERMES_HOME: dir } }), undefined);
    assert.equal(read(path.join(dir, 'config.yaml')), 'mcp_servers: { a: { command: b } }\n');
  });
});

describe('pi', () => {
  test('writes ./.pi/mcp.json by default, keeping other servers, without a description so pi shows the first line of the instructions', () => {
    fs.mkdirSync(path.join(cwd, '.pi'));
    fs.writeFileSync(path.join(cwd, '.pi', 'mcp.json'), JSON.stringify({ mcpServers: { docs: { url: 'https://x' } }, settings: { a: 1 } }));
    const result = go({ harness: 'pi' });
    const data = readJson(result.file);
    assert.deepEqual(data.mcpServers.prism, ENTRY());
    assert.deepEqual(data.mcpServers.docs, { url: 'https://x' });
    assert.deepEqual(data.settings, { a: 1 });
    noTokenAnywhere(result.file);
    assert.match(lines.join('\n'), /trust the project/);
    assert.equal(go({ harness: 'pi' }).action, 'unchanged');
  });

  test('--global writes the mcp.json of PI_CODING_AGENT_DIR, or of ~/.pi/agent', () => {
    const own = path.join(root, 'pi-agent');
    assert.equal(go({ harness: 'pi', global: true, env: { PI_CODING_AGENT_DIR: own } }).file, path.join(own, 'mcp.json'));
    assert.equal(go({ harness: 'pi', global: true }).file, path.join(home, '.pi', 'agent', 'mcp.json'));
  });
});

describe('Codex', () => {
  test('writes [mcp_servers.prism] in the config.toml of its CODEX_HOME, keeping every other table', () => {
    const codexHome = path.join(root, 'codex-ares');
    fs.mkdirSync(codexHome);
    const file = path.join(codexHome, 'config.toml');
    fs.writeFileSync(file, [
      'model = "gpt-5.3-codex"',
      '',
      '[mcp_servers.prism]',
      'command = "old"',
      '',
      '[mcp_servers.prism.env]',
      'PRISM_TOKEN = "old"',
      '',
      '[mcp_servers.github]',
      'command = "npx"',
      '',
    ].join('\n'));

    assert.equal(go({ harness: 'codex', env: { CODEX_HOME: codexHome } }).action, 'updated');
    assert.equal(read(file), [
      'model = "gpt-5.3-codex"',
      '',
      '[mcp_servers.github]',
      'command = "npx"',
      '',
      '[mcp_servers.prism]',
      `command = "${NODE}"`,
      `args = ["${SERVER}"]`,
      '',
      '[mcp_servers.prism.env]',
      `PRISM_TOKEN_FILE = "${tokenFile}"`,
      '',
    ].join('\n'));
    noTokenAnywhere(file);
    assert.equal(go({ harness: 'codex', codexHome }).action, 'unchanged');
  });

  test('--url goes in as KANBAN_API_URL; --scope project writes ./.codex/config.toml', () => {
    const result = go({ harness: 'codex', scope: 'project', url: 'http://prism.lan:3002' });
    assert.equal(result.file, path.join(cwd, '.codex', 'config.toml'));
    assert.match(read(result.file), /\nKANBAN_API_URL = "http:\/\/prism\.lan:3002\/api\/v1"\n/);
  });

  test('a table named with quotes, its subtables and the comments of the next table are handled', () => {
    const codexHome = path.join(root, 'codex-quoted');
    fs.mkdirSync(codexHome);
    const file = path.join(codexHome, 'config.toml');
    fs.writeFileSync(file, '[mcp_servers."prism"]\ncommand = "old"\n\n[mcp_servers.prism.tools.x]\napproval = "auto"\n\n# GitHub, for reviews\n[mcp_servers.github]\ncommand = "npx"\n');
    go({ harness: 'codex', codexHome });
    const text = read(file);
    assert.equal(text.match(/^\[mcp_servers\.(?:"prism"|prism)\]$/gm).length, 1, text);
    assert.ok(!text.includes('old') && !text.includes('approval'), text);
    assert.match(text, /^# GitHub, for reviews\n\[mcp_servers\.github\]\ncommand = "npx"\n/m);
  });

  test('CODEX_HOME=~/.codex is refused, as it is shared; --codex-home ~/.codex is a choice', () => {
    fs.mkdirSync(path.join(home, '.codex'));
    assert.equal(go({ harness: 'codex', env: { CODEX_HOME: path.join(home, '.codex') } }), undefined);
    assert.match(lines.join('\n'), /every Codex agent of this user shares/);
    assert.ok(go({ harness: 'codex', codexHome: path.join(home, '.codex') }));
  });

  test('needs to know which Codex: no CODEX_HOME, no --codex-home, no --scope project', () => {
    assert.equal(go({ harness: 'codex' }), undefined);
    assert.match(lines.join('\n'), /--codex-home <dir> or CODEX_HOME/);
  });

  test('a server defined some other way is left for a person', () => {
    const codexHome = path.join(root, 'codex-inline');
    fs.mkdirSync(codexHome);
    fs.writeFileSync(path.join(codexHome, 'config.toml'), '[mcp_servers]\nprism = { command = "x" }\n');
    assert.equal(go({ harness: 'codex', codexHome }), undefined);
    assert.equal(read(path.join(codexHome, 'config.toml')), '[mcp_servers]\nprism = { command = "x" }\n');
  });
});

describe('a link that came with the project', () => {
  const OWN = { claude: ['.mcp.json'], pi: ['.pi', 'mcp.json'], codex: ['.codex', 'config.toml'] };
  const inProject = (harness) => go({ harness, scope: harness === 'pi' ? undefined : 'project' });
  const outside = () => { const dir = path.join(root, 'outside'); fs.mkdirSync(dir); return dir; };

  for (const [harness, parts] of Object.entries(OWN)) {
    const name = parts.at(-1);
    test(`${harness}: a file that is a link out of the folder is not followed`, () => {
      const victim = path.join(outside(), name);
      fs.writeFileSync(victim, 'mine');
      const file = path.join(cwd, ...parts);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.symlinkSync(victim, file);
      assert.equal(inProject(harness), undefined);
      assert.equal(process.exitCode, 2);
      assert.match(lines.join('\n'), /is a link to somewhere outside this folder/);
      assert.equal(read(victim), 'mine');
    });

    test(`${harness}: nor one that leads to a file that is not there yet`, () => {
      const victim = path.join(outside(), name);
      const file = path.join(cwd, ...parts);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.symlinkSync(victim, file);
      assert.equal(inProject(harness), undefined);
      assert.ok(!fs.existsSync(victim));
    });
  }

  for (const harness of ['pi', 'codex']) {
    const [folder, name] = OWN[harness];
    test(`${harness}: nor its folder, when that is the link`, () => {
      const dir = outside();
      fs.symlinkSync(dir, path.join(cwd, folder));
      assert.equal(inProject(harness), undefined);
      assert.deepEqual(fs.readdirSync(dir), []);
    });

    test(`${harness}: a link that stays in the folder goes on working, and stays a link`, () => {
      fs.mkdirSync(path.join(cwd, 'shared'));
      fs.symlinkSync('shared', path.join(cwd, folder));
      assert.equal(inProject(harness).action, 'created');
      assert.ok(read(path.join(cwd, 'shared', name)).includes('PRISM_TOKEN_FILE'));
      assert.ok(fs.lstatSync(path.join(cwd, folder)).isSymbolicLink());
    });
  }

  test('the folder itself may be reached through a link, and a file of the person may be one', () => {
    const link = path.join(root, 'way-in');
    fs.symlinkSync(cwd, link);
    assert.equal(go({ harness: 'pi', cwd: link }).action, 'created');
    const real = path.join(outside(), 'claude.json');
    fs.writeFileSync(real, '{}');
    fs.symlinkSync(real, path.join(home, '.claude.json'));
    assert.equal(go({ harness: 'claude' }).action, 'updated');
  });
});

describe('the token file and the flags', () => {
  test('needs an existing token file, and warns when others can read it', () => {
    assert.equal(go({ harness: 'pi', tokenFile: undefined }), undefined);
    assert.match(lines.join('\n'), /--token-file <path> is needed/);
    assert.equal(go({ harness: 'pi', tokenFile: path.join(root, 'none.token') }), undefined);
    assert.match(lines.join('\n'), /does not exist/);
    fs.chmodSync(tokenFile, 0o644);
    assert.ok(go({ harness: 'pi' }));
    assert.match(lines.join('\n'), /can be read by other users \(mode 644\): chmod 600/);
    assert.ok(!lines.join('\n').includes(TOKEN));
  });

  test('a relative token file is written as an absolute path', () => {
    const result = go({ harness: 'pi', tokenFile: path.relative(cwd, tokenFile) });
    assert.equal(readJson(result.file).mcpServers.prism.env.PRISM_TOKEN_FILE, tokenFile);
  });

  test('refuses an unknown harness, a scope that does not apply, a bad name or URL', () => {
    for (const flags of [{ harness: 'cursor' }, { harness: 'pi', scope: 'user' }, { harness: 'hermes', scope: 'local' }, { harness: 'pi', name: '../x' }, { harness: 'pi', url: 'localhost:3000' }]) {
      process.exitCode = undefined;
      assert.equal(go(flags), undefined, JSON.stringify(flags));
      assert.equal(process.exitCode, 2, JSON.stringify(flags));
    }
    assert.ok(!fs.existsSync(path.join(cwd, '.pi')));
  });

  test('--name keeps several Prism servers apart', () => {
    go({ harness: 'pi', name: 'prism-beta' });
    assert.ok(readJson(path.join(cwd, '.pi', 'mcp.json')).mcpServers['prism-beta']);
  });

  test('says when the harness is not there to check', () => {
    go({ harness: 'codex', codexHome: path.join(root, 'c'), noVerify: false, env: { PATH: '' } });
    assert.match(lines.join('\n'), /codex not found — not checked/);
  });
});
