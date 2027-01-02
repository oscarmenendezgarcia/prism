'use strict';

/**
 * bin/connect.js — `prism init --harness <claude|hermes|pi|codex> --token-file <path>`
 *
 * Connects ONE agent to Prism: writes the Prism MCP server where that agent's harness reads its
 * MCP servers for that agent alone, with the path of its token file (PRISM_TOKEN_FILE), never
 * the token. Each writer keeps every other server and every other key of the file, and writing
 * the same entry again changes nothing.
 *
 *   claude  --scope local (default)  ~/.claude.json → projects[<this project>].mcpServers
 *           --scope project          ./.mcp.json (meant for the repository: no secret in it)
 *           --scope user             ~/.claude.json → mcpServers (every session of this user)
 *   hermes  --profile <p>            ~/.hermes/profiles/<p>/config.yaml → mcp_servers
 *           or HERMES_HOME           $HERMES_HOME/config.yaml; never the shared ~/.hermes
 *   pi      (default)                ./.pi/mcp.json (pi reads it once the project is trusted)
 *           --global                 $PI_CODING_AGENT_DIR/mcp.json (default ~/.pi/agent)
 *   codex   --codex-home <d> or CODEX_HOME   <d>/config.toml → [mcp_servers.<name>]
 *           --scope project          ./.codex/config.toml
 *
 * The entry of that name is replaced whole: settings added to it by hand (a timeout, a list of
 * tools, enabled: false) go. Then it asks the harness itself to list the server, as advice: a
 * failure there never undoes what was written.
 */

const fs   = require('fs');
const os   = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HARNESSES    = ['claude', 'hermes', 'pi', 'codex'];
const DEFAULT_NAME = 'prism';
const NAME_RE      = /^[A-Za-z0-9_-]{1,64}$/;
/** What the MCP server calls without KANBAN_API_URL. */
const DEFAULT_API_URL = 'http://localhost:3000/api/v1';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * The API base the MCP server calls (KANBAN_API_URL) for a Prism server URL:
 * "http://host:3000" and "http://host:3000/api/v1/" both give "http://host:3000/api/v1".
 * Throws on anything but an http(s) URL.
 * @param {string} serverUrl
 * @returns {string}
 */
function mcpApiUrl(serverUrl) {
  const url = new URL(serverUrl);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`not an http(s) URL: ${serverUrl}`);
  }
  const base = (url.origin + url.pathname).replace(/\/+$/, '');
  return base.endsWith('/api/v1') ? base : `${base}/api/v1`;
}

/**
 * Refuses a file that a link of this folder takes out of it. What is in a project came with its
 * repository: a `.codex/config.toml` or a `.pi` that is a link would choose which file of this
 * person is changed.
 */
function refuseWayOut(filePath, folder) {
  const root = fs.realpathSync(folder);
  let at = root;
  for (const part of path.relative(path.resolve(folder), path.resolve(filePath)).split(path.sep)) {
    at = path.join(at, part);
    let isLink;
    try { isLink = fs.lstatSync(at).isSymbolicLink(); } catch { return; } // From here on, it is made.
    if (!isLink) continue;
    let real = null;
    try { real = fs.realpathSync(at); } catch { /* it leads nowhere: writing would make what it names */ }
    if (!real?.startsWith(root + path.sep)) {
      throw new Error(`${at} is a link to somewhere outside this folder, and Prism does not follow it. If you trust it, replace it with a file of its own, then run this again.`);
    }
    at = real;
  }
}

/**
 * Writes `text` to `filePath` through a temp file and a rename. A symlinked file keeps its link.
 * An existing file keeps its mode; a new one gets `newMode`.
 */
function atomicWrite(filePath, text, newMode = 0o600) {
  let target;
  try {
    target = fs.realpathSync(filePath);
  } catch {
    target = filePath;
  }
  let mode = newMode;
  try { mode = fs.statSync(target).mode & 0o777; } catch { /* new file */ }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, text, { encoding: 'utf8', flag: 'wx', mode });
    fs.chmodSync(tmp, mode);
    fs.renameSync(tmp, target);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* never created, or already renamed */ }
    throw err;
  }
}

function readText(filePath) {
  try {
    return { text: fs.readFileSync(filePath, 'utf8'), existed: true };
  } catch (err) {
    if (err.code === 'ENOENT') return { text: '', existed: false };
    throw err;
  }
}

/** Throws unless a file can be written there: it is replaced, so what counts is its folder, or the one it would be made in. */
function checkWritable(filePath) {
  let dir = path.dirname(fs.existsSync(filePath) ? fs.realpathSync(filePath) : filePath);
  while (!fs.existsSync(dir)) dir = path.dirname(dir);
  try {
    fs.accessSync(dir, fs.constants.W_OK);
  } catch {
    throw new Error(`${filePath} cannot be written: ${dir} does not let you.`);
  }
}

/** Writes the new text only when it differs. With `dry`, only makes sure that it could. */
function writeIfChanged(filePath, before, after, newMode, dry) {
  if (before.existed && before.text === after) return 'unchanged';
  if (dry) checkWritable(filePath);
  else atomicWrite(filePath, after, newMode);
  return before.existed ? 'updated' : 'created';
}

/** The server entry every harness gets: the same process, with the path of the token file. */
function serverEntry({ packageRoot, tokenFile, apiUrl, nodePath }) {
  const env = { PRISM_TOKEN_FILE: tokenFile };
  if (apiUrl) env.KANBAN_API_URL = apiUrl;
  return { command: nodePath, args: [path.join(packageRoot, 'mcp', 'mcp-server.js')], env };
}

// ---------------------------------------------------------------------------
// JSON files: Claude Code and pi
// ---------------------------------------------------------------------------

function parseJsonObject(filePath, text) {
  const raw = text.trim();
  const data = raw ? JSON.parse(raw) : {};
  if (!isPlainObject(data)) throw new Error(`${filePath} does not hold a JSON object: fix it by hand, then run this again.`);
  return data;
}

/**
 * Sets servers[name] = entry in the `mcpServers` object `pick(data)` gives.
 * @returns {{ file: string, action: string, was: string|null }} As every writer: `was`, the Prism it called before.
 */
function writeJsonServer(filePath, name, entry, { pick = (data) => data, newMode = 0o600, dry } = {}) {
  const before = readText(filePath);
  let data;
  try {
    data = parseJsonObject(filePath, before.text);
  } catch (err) {
    throw new Error(err instanceof SyntaxError ? `${filePath} is not valid JSON: fix it by hand, then run this again.` : err.message);
  }
  const holder = pick(data);
  const old = holder.mcpServers?.[name];
  if (holder.mcpServers !== undefined && !isPlainObject(holder.mcpServers)) {
    throw new Error(`${filePath}: its mcpServers is not an object; fix it by hand, then run this again.`);
  }
  holder.mcpServers = Object.assign({}, holder.mcpServers, { [name]: entry });
  return {
    file: filePath, action: writeIfChanged(filePath, before, JSON.stringify(data, null, 2) + '\n', newMode, dry),
    was: old ? old.env?.KANBAN_API_URL ?? old.url ?? DEFAULT_API_URL : null,
  };
}

/**
 * The key Claude Code gives a folder in ~/.claude.json `projects`: the folder of the main checkout
 * of its git repository (also from a subfolder or a linked worktree), else the folder itself,
 * links resolved. Seen with Claude Code 2.1: `claude mcp add --scope local` from a subfolder or a
 * worktree writes under the main checkout.
 */
function claudeProjectKey(cwd) {
  const git = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd, encoding: 'utf8' });
  if (!git.error && git.status === 0) {
    const common = git.stdout.trim();
    if (path.basename(common) === '.git') return fs.realpathSync(path.dirname(common));
  }
  return fs.realpathSync(cwd);
}

function writeClaude({ scope = 'local', home, cwd, name, entry, dry }) {
  const stdio = { type: 'stdio', ...entry };
  if (scope === 'project') {
    // Meant to be committed: it holds a path, never a token.
    const file = path.join(cwd, '.mcp.json');
    refuseWayOut(file, cwd);
    return writeJsonServer(file, name, stdio, { dry, newMode: 0o644 });
  }
  const file = path.join(home, '.claude.json');
  if (scope === 'user') return writeJsonServer(file, name, stdio, { dry });
  const key = claudeProjectKey(cwd);
  const written = writeJsonServer(file, name, stdio, {
    dry,
    pick: (data) => {
      if (data.projects !== undefined && !isPlainObject(data.projects)) throw new Error(`${file}: its projects is not an object; fix it by hand.`);
      data.projects = data.projects ?? {};
      if (data.projects[key] !== undefined && !isPlainObject(data.projects[key])) throw new Error(`${file}: its entry for ${key} is not an object; fix it by hand.`);
      data.projects[key] = data.projects[key] ?? {};
      return data.projects[key];
    },
  });
  return { ...written, where: key };
}

/**
 * A user-scope entry of this name with a token in it: what `prism init --token` wrote before
 * (PB-15). Every Claude Code session of the user would send that token.
 */
function claudeSharedToken(home, name) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(home, '.claude.json'), 'utf8'));
    return Boolean(data?.mcpServers?.[name]?.env?.PRISM_TOKEN);
  } catch {
    return false;
  }
}

function writePi({ global: inGlobal, cwd, piDir, name, entry, dry }) {
  const file = inGlobal ? path.join(piDir, 'mcp.json') : path.join(cwd, '.pi', 'mcp.json');
  if (!inGlobal) refuseWayOut(file, cwd);
  return writeJsonServer(file, name, entry, { dry });
}

// ---------------------------------------------------------------------------
// Hermes: config.yaml, edited by lines (no YAML library in this package)
// ---------------------------------------------------------------------------

const q = (value) => JSON.stringify(String(value)); // a double-quoted string, valid YAML and TOML
const indentOf = (line) => line.length - line.trimStart().length;
const isBlankOrComment = (line) => line.trim() === '' || line.trim().startsWith('#');

function yamlEntry(name, entry, indent) {
  const sp = (n) => ' '.repeat(n);
  return [
    `${sp(indent)}${name}:`,
    `${sp(indent + 2)}command: ${q(entry.command)}`,
    `${sp(indent + 2)}args:`,
    ...entry.args.map((arg) => `${sp(indent + 4)}- ${q(arg)}`),
    `${sp(indent + 2)}env:`,
    ...Object.entries(entry.env).map(([k, v]) => `${sp(indent + 4)}${k}: ${q(v)}`),
    `${sp(indent + 2)}enabled: true`,
  ];
}

/** The Prism that the lines of a server name, in YAML or TOML; null without lines, as there is no such server. */
function apiUrlIn(lines) {
  if (!lines.length) return null;
  return /^[^#]*\bKANBAN_API_URL["']?\s*[:=]\s*["']?([^"'\s#,}]+)/m.exec(lines.join('\n'))?.[1] ?? DEFAULT_API_URL;
}

/**
 * Puts the entry under the top-level `mcp_servers:` of a Hermes config.yaml, in place of the one
 * of the same name, leaving every other line as it was. Throws on shapes it cannot edit safely.
 * @param {(old: string[]) => void} [onOld] - Given the lines of the one it replaces.
 * @returns {string}
 */
function setYamlServer(text, name, entry, onOld = () => {}) {
  const lines = text === '' ? [] : text.replace(/\n$/, '').split('\n');
  let top = lines.findIndex((line) => /^mcp_servers\s*:/.test(line));
  if (top === -1) {
    while (lines.length && lines.at(-1).trim() === '') lines.pop();
    return [...lines, ...(lines.length ? [''] : []), 'mcp_servers:', ...yamlEntry(name, entry, 2), ''].join('\n');
  }
  const inline = lines[top].replace(/^mcp_servers\s*:/, '').replace(/\s+#.*$/, '').trim();
  if (inline === '{}' || inline === 'null' || inline === '~') lines[top] = 'mcp_servers:';
  else if (inline) throw new Error('its mcp_servers is written on one line: edit it by hand, or move it to lines of its own.');

  // The block: indented lines after it, up to the next key at the left margin. Comments at the
  // margin inside it (`# disabled` before an entry) are part of it; those at its end are not.
  let end = top + 1;
  while (end < lines.length && (isBlankOrComment(lines[end]) || indentOf(lines[end]) > 0)) end++;
  while (end > top + 1 && (lines[end - 1].trim() === '' || (indentOf(lines[end - 1]) === 0 && isBlankOrComment(lines[end - 1])))) end--;
  const children = lines.slice(top + 1, end).filter((line) => !isBlankOrComment(line));
  const childIndent = children.length ? indentOf(children[0]) : 2;

  const head = new RegExp(`^\\s{${childIndent}}(?:${name}|"${name}"|'${name}')\\s*:`);
  const start = lines.findIndex((line, i) => i > top && i < end && head.test(line));
  const block = yamlEntry(name, entry, childIndent);
  if (start === -1) {
    lines.splice(end, 0, ...block);
  } else {
    let stop = start + 1;
    while (stop < end && (isBlankOrComment(lines[stop]) || indentOf(lines[stop]) > childIndent)) stop++;
    while (stop > start + 1 && isBlankOrComment(lines[stop - 1])) stop--;
    onOld(lines.splice(start, stop - start, ...block));
  }
  return lines.join('\n') + '\n';
}

function hermesHome({ profile, env, home }) {
  const shared = path.join(home, '.hermes');
  if (profile) {
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(profile)) throw new Error(`--profile must be the name of a Hermes profile (lowercase letters, digits, - or _) — got '${profile}'`);
    const dir = path.join(shared, 'profiles', profile);
    if (!fs.existsSync(dir)) throw new Error(`there is no Hermes profile '${profile}' (${dir}). Make it with: hermes profile create ${profile}`);
    return dir;
  }
  const fromEnv = env.HERMES_HOME?.trim();
  if (!fromEnv) {
    throw new Error('say which Hermes agent: --profile <profile>, or HERMES_HOME. ~/.hermes/config.yaml is shared by every Hermes agent of this user, and each agent needs its own token.');
  }
  const dir = path.resolve(fromEnv);
  let same = false;
  try { same = fs.realpathSync(dir) === fs.realpathSync(shared); } catch { /* one of them is not there */ }
  if (same) throw new Error('HERMES_HOME is ~/.hermes, which every Hermes agent of this user shares. Use a profile of its own: --profile <profile>.');
  return dir;
}

function writeHermes({ hermesDir, name, entry, dry }) {
  const file = path.join(hermesDir, 'config.yaml');
  const before = readText(file);
  let after;
  let old = [];
  try {
    after = setYamlServer(before.text, name, entry, (lines) => { old = lines; });
  } catch (err) {
    throw new Error(`${file}: ${err.message}`);
  }
  return { file, action: writeIfChanged(file, before, after, 0o600, dry), was: apiUrlIn(old) };
}

// ---------------------------------------------------------------------------
// Codex: config.toml, edited by lines (no TOML library in this package)
// ---------------------------------------------------------------------------

/** The table a line opens, its dotted name without spaces or quotes; null if it opens none. */
function tomlHeader(line) {
  const header = /^\s*\[\[?\s*([A-Za-z0-9_."' -]+?)\s*\]\]?\s*(?:#.*)?$/.exec(line);
  return header ? header[1].split('.').map((part) => part.trim().replace(/^["']|["']$/g, '')).join('.') : null;
}

/**
 * Puts [mcp_servers.<name>] and [mcp_servers.<name>.env] at the end of a Codex config.toml,
 * dropping the tables of that name it had and leaving every other line as it was.
 * @param {(old: string[]) => void} [onOld] - Given the lines of the one it replaces.
 * @returns {string}
 */
function setTomlServer(text, name, entry, onOld = () => {}) {
  const table = `mcp_servers.${name}`;
  const lines = text === '' ? [] : text.replace(/\n$/, '').split('\n');
  // Defined in another way (`[mcp_servers]` with `prism = {…}`, or a dotted key): not ours to rewrite.
  let current = '';
  for (const line of lines) {
    const header = tomlHeader(line);
    if (header !== null) { current = header; continue; }
    // Keys inside its own tables are what this rewrites.
    if (current === table || current.startsWith(`${table}.`)) continue;
    const key = /^\s*([A-Za-z0-9_."'-]+)\s*=/.exec(line)?.[1]?.replace(/["']/g, '');
    if (!key) continue;
    const full = current ? `${current}.${key}` : key;
    if (full === table || full.startsWith(`${table}.`)) {
      throw new Error(`it defines ${table} with keys outside its own table: edit it by hand.`);
    }
  }
  const kept = [];
  let skipping = false;
  let skipped = [];
  const old = [];
  for (const line of lines) {
    const t = tomlHeader(line);
    if (t !== null) {
      const ours = t === table || t.startsWith(`${table}.`);
      // Comments and blank lines right before the next table belong to it: keep them.
      if (skipping && !ours) {
        let from = skipped.length;
        while (from > 0 && isBlankOrComment(skipped[from - 1])) from--;
        while (from < skipped.length && skipped[from].trim() === '') from++;
        kept.push(...skipped.slice(from));
      }
      skipping = ours;
      skipped = [];
    }
    if (skipping) { skipped.push(line); old.push(line); }
    else kept.push(line);
  }
  onOld(old);
  while (kept.length && kept.at(-1).trim() === '') kept.pop();
  const block = [
    `[${table}]`,
    `command = ${q(entry.command)}`,
    `args = [${entry.args.map(q).join(', ')}]`,
    '',
    `[${table}.env]`,
    ...Object.entries(entry.env).map(([k, v]) => `${k} = ${q(v)}`),
  ];
  return [...kept, ...(kept.length ? [''] : []), ...block, ''].join('\n');
}

function codexConfig({ scope, codexHome, env, cwd, home }) {
  if (scope === 'project') {
    const file = path.join(cwd, '.codex', 'config.toml');
    refuseWayOut(file, cwd);
    return file;
  }
  const fromEnv = env.CODEX_HOME?.trim();
  if (!codexHome && fromEnv) {
    let shared = false;
    try { shared = fs.realpathSync(path.resolve(fromEnv)) === fs.realpathSync(path.join(home, '.codex')); } catch { /* not there */ }
    if (shared) throw new Error('CODEX_HOME is ~/.codex, which every Codex agent of this user shares. Give this agent its own, or pass --codex-home ~/.codex if this user runs only one.');
  }
  const dir = codexHome || fromEnv;
  if (!dir) {
    throw new Error('say which Codex agent: --codex-home <dir> or CODEX_HOME (its config.toml), or --scope project for .codex/config.toml in this folder. ~/.codex is shared by every Codex agent of this user; pass --codex-home ~/.codex only if this user runs one.');
  }
  return path.join(path.resolve(dir), 'config.toml');
}

function writeCodex({ file, name, entry, dry }) {
  const before = readText(file);
  let after;
  let old = [];
  try {
    after = setTomlServer(before.text, name, entry, (lines) => { old = lines; });
  } catch (err) {
    throw new Error(`${file}: ${err.message}`);
  }
  return { file, action: writeIfChanged(file, before, after, 0o600, dry), was: apiUrlIn(old) };
}

// ---------------------------------------------------------------------------
// The token file: checked, never read
// ---------------------------------------------------------------------------

function checkTokenFile(tokenFile, cwd) {
  if (!tokenFile) {
    throw new Error('--token-file <path> is needed: a file that holds the agent\'s token and nothing else, readable only by you. ' +
      'Make the token in Prism (account menu → Agents & API) and save it, e.g.: (umask 077; cat > ~/.config/prism/<agent>.token)');
  }
  const file = path.resolve(cwd, tokenFile);
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    throw new Error(`--token-file ${file} does not exist.`);
  }
  if (!stat.isFile()) throw new Error(`--token-file ${file} is not a regular file.`);
  const warnings = [];
  if (process.platform !== 'win32' && (stat.mode & 0o077) !== 0) {
    warnings.push(`${file} can be read by other users (mode ${(stat.mode & 0o777).toString(8)}): chmod 600 ${file}`);
  }
  return { file, warnings };
}

// ---------------------------------------------------------------------------
// Checking with the harness itself
// ---------------------------------------------------------------------------

/** The harness's own listing of its servers, as advice. Never throws. */
function verifyWithHarness(harness, { name, cwd, env, hermesDir, codexFile }) {
  const commands = {
    claude: ['claude', ['mcp', 'get', name], {}],
    hermes: ['hermes', ['mcp', 'test', name], { HERMES_HOME: hermesDir }],
    pi:     ['pi', ['mcp', 'list'], {}],
    codex:  ['codex', ['mcp', 'list'], { CODEX_HOME: codexFile && path.dirname(codexFile) }],
  };
  const [cmd, args, extra] = commands[harness];
  const childEnv = { ...env };
  for (const [k, v] of Object.entries(extra)) if (v) childEnv[k] = v;
  const run = spawnSync(cmd, args, { cwd, env: childEnv, encoding: 'utf8', timeout: 90_000, input: '' });
  const said = `${cmd} ${args.join(' ')}`;
  if (run.error?.code === 'ENOENT') return { ok: null, said, output: `${cmd} not found` };
  if (run.error) return { ok: false, said, output: run.error.message };
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim();
  return { ok: run.status === 0 && output.includes(name), said, output };
}

// ---------------------------------------------------------------------------
// run
// ---------------------------------------------------------------------------

/**
 * @param {object} flags
 * @param {string} flags.harness      claude | hermes | pi | codex
 * @param {string} flags.tokenFile    the agent's token file
 * @param {string} [flags.url]        Prism server URL
 * @param {number|string} [flags.port] Prism's port on this machine, when not --url
 * @param {string} [flags.scope]      claude: local | project | user; codex: project
 * @param {string} [flags.profile]    hermes profile
 * @param {boolean} [flags.global]    pi: the agent's own pi folder instead of the project
 * @param {string} [flags.codexHome]  codex: its CODEX_HOME
 * @param {string} [flags.name]       server name (default prism)
 * @param {boolean} [flags.noVerify]  skip the check with the harness
 * @param {boolean} [flags.silent]
 * Injectable for tests: homedir, cwd, env, packageRoot, nodePath.
 * @returns {{ file: string, action: string } | undefined}
 */
function run(flags = {}) {
  const log   = flags.silent ? () => {} : (msg) => console.log(msg);
  const fail  = (msg) => { console.error(`[init] Error: ${msg}`); process.exitCode = 2; };
  const home  = flags.homedir || os.homedir();
  const cwd   = flags.cwd || process.cwd();
  const env   = flags.env || process.env;
  const name  = flags.name || DEFAULT_NAME;
  const harness = flags.harness || 'claude';

  if (!HARNESSES.includes(harness)) return fail(`--harness must be one of ${HARNESSES.join(', ')} — got '${harness}'`);
  if (!NAME_RE.test(name)) return fail(`--name must be letters, digits, - or _ — got '${name}'`);
  const scopes = { claude: ['local', 'project', 'user'], codex: ['project'] }[harness] ?? [];
  if (flags.scope && !scopes.includes(flags.scope)) {
    return fail(`--scope ${flags.scope} does not apply to ${harness}${scopes.length ? ` (it takes ${scopes.join(', ')})` : ''}`);
  }

  let apiUrl;
  try {
    if (flags.url) apiUrl = mcpApiUrl(flags.url);
    else if (flags.port && Number(flags.port) !== 3000) apiUrl = mcpApiUrl(`http://localhost:${Number(flags.port)}`);
  } catch {
    return fail(`--url must be the server's http(s) URL, e.g. http://localhost:3000 — got '${flags.url}'`);
  }

  let token;
  try {
    token = checkTokenFile(flags.tokenFile, cwd);
  } catch (err) {
    return fail(err.message);
  }

  const entry = serverEntry({
    packageRoot: flags.packageRoot || path.resolve(__dirname, '..'),
    tokenFile: token.file,
    apiUrl,
    nodePath: flags.nodePath || process.execPath,
  });

  let result;
  const where = {};
  try {
    if (harness === 'claude') {
      result = writeClaude({ scope: flags.scope, home, cwd, name, entry });
    } else if (harness === 'hermes') {
      where.hermesDir = hermesHome({ profile: flags.profile, env, home });
      result = writeHermes({ hermesDir: where.hermesDir, name, entry });
    } else if (harness === 'pi') {
      const piDir = env.PI_CODING_AGENT_DIR?.trim() || path.join(home, '.pi', 'agent');
      result = writePi({ global: flags.global, cwd, piDir, name, entry });
    } else {
      const codexFile = codexConfig({ scope: flags.scope, codexHome: flags.codexHome, env, cwd, home });
      // Its own CODEX_HOME for the check; a project file is read by whatever Codex runs there.
      if (flags.scope !== 'project') where.codexFile = codexFile;
      result = writeCodex({ file: codexFile, name, entry });
    }
  } catch (err) {
    return fail(err.message);
  }

  log(`[init] ${harness.padEnd(10)} : ${result.file} (${result.action})${result.where ? ` — for ${result.where}` : ''}`);
  log(`[init] token file : ${token.file} (its path, never the token)`);
  if (apiUrl) log(`[init] mcp url    : ${apiUrl}`);
  for (const warning of token.warnings) log(`[init] WARNING    : ${warning}`);
  if (harness === 'claude' && flags.scope !== 'user' && claudeSharedToken(home, name)) {
    log(`[init] WARNING    : ~/.claude.json also has a user-scope '${name}' server with a token in it, which every Claude Code session of this user sends. Remove it: claude mcp remove --scope user ${name}`);
  }
  if (harness === 'pi' && !flags.global) log('[init] pi         : pi reads .pi/mcp.json once you start pi in this folder and trust the project.');
  if (harness === 'hermes' || harness === 'pi') {
    log('[init] rules      : this harness does not put all of Prism\'s rules in the agent\'s context; the agent reads them with the kanban_agent_rules tool.');
  }

  if (!flags.noVerify) {
    const check = verifyWithHarness(harness, { name, cwd, env, ...where });
    if (check.ok === null) log(`[init] check      : ${check.output} — not checked`);
    else if (check.ok) log(`[init] check      : ${check.said} lists '${name}'`);
    else log(`[init] check      : WARNING — ${check.said} did not confirm it:\n${check.output.split('\n').slice(-8).map((l) => `               ${l}`).join('\n')}`);
  }
  log('[init] Done. Start a new session of the agent to use it.');
  return result;
}

module.exports = {
  run,
  atomicWrite,
  DEFAULT_NAME,
  HARNESSES,
  mcpApiUrl,
  serverEntry,
  claudeProjectKey,
  writeClaude,
  writePi,
  writeHermes,
  writeCodex,
  setYamlServer,
  setTomlServer,
  hermesHome,
  codexConfig,
  checkTokenFile,
};
