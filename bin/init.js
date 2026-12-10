#!/usr/bin/env node
'use strict';

/**
 * bin/init.js — `prism init` implementation
 *
 * Idempotently provisions Prism end-to-end after `npm i -g prism-kanban`:
 *   1. ensureDataDir   — create <dataDir> tree + write default settings.json
 *   2. startServer     — spawn server.js detached + write <dataDir>/prism.pid (skipped with --no-start)
 *   3. waitForServer   — poll /api/v1/auth/status until 200 (6 s budget)
 *   4. registerMcp     — merge mcpServers.prism into ~/.claude.json (user scope, atomic),
 *                        with the agent token (--token / PRISM_TOKEN) and server URL (--url)
 *   5. verifyClaude    — run `claude mcp list` as advisory check
 *
 * Exit codes:
 *   0 — success (some steps may have printed warnings)
 *   1 — fatal error (ensureDataDir failed)
 *   2 — usage error (invalid --url)
 */

const path          = require('path');
const fs            = require('fs');
const os            = require('os');
const { spawn, spawnSync } = require('child_process');

const { resolveDataDir } = require(path.join(__dirname, '..', 'src', 'utils', 'dataDir.js'));
const { readSetupCode, setupUrl } = require(path.join(__dirname, '..', 'src', 'utils', 'setupCode.js'));

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_PORT            = Number(process.env.PORT || 3000);
const SERVER_BOOT_BUDGET_MS   = 6000;
const SERVER_POLL_INTERVAL_MS = 200;
const MCP_KEY                 = 'prism';

// Absolute path to the package root (works wherever npm installs the pkg)
const PACKAGE_ROOT = path.resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// Default settings template (data dir)
// ---------------------------------------------------------------------------

function defaultSettings() {
  return {
    ui: {
      theme: 'dark',
    },
  };
}

// ---------------------------------------------------------------------------
// T-201: Private helpers
// ---------------------------------------------------------------------------

/**
 * Returns true if the process identified by `pid` is alive.
 * Uses signal 0 (no-op) — throws if the process doesn't exist.
 * @param {number} pid
 * @returns {boolean}
 */
function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Write `obj` as pretty JSON to `filePath` atomically via a unique temp file.
 * A symlinked `filePath` keeps its link: the write goes to the real target.
 * A crash mid-write leaves at most a stray temp file — never a partial target.
 * @param {string} filePath
 * @param {object} obj
 * @param {number} [mode] - permission bits for the written file
 */
function atomicWriteJson(filePath, obj, mode) {
  let target;
  try {
    target = fs.realpathSync(filePath);
  } catch {
    target = filePath;
  }
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', { encoding: 'utf8', flag: 'wx', mode: mode === undefined ? 0o666 : mode });
    if (mode !== undefined) fs.chmodSync(tmp, mode);
    fs.renameSync(tmp, target);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* never created, or already renamed */ }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// T-202: startServer + waitForServer
// ---------------------------------------------------------------------------

/**
 * Spawns `node server.js` detached from the current process tree.
 * Skips the spawn when a PID file already points to a live process.
 *
 * @param {string} dataDir   - directory where prism.pid is stored
 * @param {number} port      - HTTP port the server will bind to
 * @returns {{ pid: number, started: boolean }}
 */
function startServer(dataDir, port) {
  const pidFile = path.join(dataDir, 'prism.pid');

  // Check whether a live server is already running
  if (fs.existsSync(pidFile)) {
    const raw = fs.readFileSync(pidFile, 'utf8').trim();
    const existingPid = parseInt(raw, 10);
    if (!isNaN(existingPid) && isPidAlive(existingPid)) {
      return { pid: existingPid, started: false };
    }
  }

  // Spawn detached — server outlives the CLI process
  const serverScript = path.join(PACKAGE_ROOT, 'server.js');
  const child = spawn(process.execPath, [serverScript], {
    detached: true,
    stdio:    'ignore',
    cwd:      PACKAGE_ROOT,
    env:      Object.assign({}, process.env, { PORT: String(port), DATA_DIR: path.resolve(dataDir) }),
  });
  child.unref();

  fs.writeFileSync(pidFile, String(child.pid) + '\n', 'utf8');
  return { pid: child.pid, started: true };
}

/**
 * Polls `GET http://127.0.0.1:<port>/api/v1/auth/status` every 200 ms until it
 * returns HTTP 200 or the budget is exhausted.
 *
 * @param {number} port
 * @param {number} [timeoutMs=6000]
 * @returns {Promise<void>} — resolves on first 200, rejects on timeout
 */
async function waitForServer(port, timeoutMs = SERVER_BOOT_BUDGET_MS) {
  const url      = `http://127.0.0.1:${port}/api/v1/auth/status`;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const res = await globalThis.fetch(url);
      // 401: it is up and requires a token this process does not have.
      if (res.status === 200 || res.status === 401) return;
    } catch {
      // Connection refused or not ready yet — keep polling
    }
    await new Promise(resolve => setTimeout(resolve, SERVER_POLL_INTERVAL_MS));
  }

  throw new Error(`server boot timeout after ${timeoutMs}ms — port ${port} unreachable`);
}

// ---------------------------------------------------------------------------
// T-203: registerMcp
// ---------------------------------------------------------------------------

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * The API base the MCP server calls (KANBAN_API_URL) for a Prism server URL:
 * "http://host:3000" and "http://host:3000/api/v1/" both give
 * "http://host:3000/api/v1". Throws on anything but an http(s) URL.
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
 * Reads a JSON config file whose root is an object and whose `mcpServers`,
 * if present, is an object. Returns `{}` when the file is absent or empty.
 * Throws when it holds malformed JSON or another shape.
 * @param {string} filePath
 * @returns {{ data: object, existed: boolean }}
 */
function readMcpConfigIfPresent(filePath) {
  if (!fs.existsSync(filePath)) return { data: {}, existed: false };
  const raw  = fs.readFileSync(filePath, 'utf8').trim();
  const data = raw.length > 0 ? JSON.parse(raw) : {};
  if (!isPlainObject(data) || (data.mcpServers !== undefined && !isPlainObject(data.mcpServers))) {
    throw new Error('unexpected shape');
  }
  return { data, existed: true };
}

/**
 * Removes `mcpServers.prism` from `~/.claude/settings.json`, where earlier
 * versions of `prism init` wrote it (Claude Code never read it there).
 * Leaves every other key intact, dropping `mcpServers` only if it ends up
 * empty; does nothing when the file is absent, malformed, or has no such entry.
 *
 * @param {string} homedir
 * @returns {boolean} true when the legacy entry was removed
 */
function removeLegacyMcpEntry(homedir) {
  const legacyPath = path.join(homedir, '.claude', 'settings.json');
  let legacy;
  try {
    legacy = readMcpConfigIfPresent(legacyPath);
  } catch {
    return false;
  }
  const servers = legacy.data.mcpServers;
  if (!servers || !Object.prototype.hasOwnProperty.call(servers, MCP_KEY)) return false;

  delete servers[MCP_KEY];
  if (Object.keys(servers).length === 0) delete legacy.data.mcpServers;
  atomicWriteJson(legacyPath, legacy.data, fs.statSync(legacyPath).mode & 0o777);
  return true;
}

/**
 * Merges `mcpServers.prism` into `~/.claude.json` (Claude Code's user-scope
 * MCP servers, the same place `claude mcp add --scope user` writes) atomically.
 * Preserves all existing top-level keys and sibling `mcpServers.*` entries.
 * The entry's `env` keeps what it already had; a given token or API URL is
 * written over it as PRISM_TOKEN / KANBAN_API_URL, so running init again
 * without them never drops a saved token.
 * Skips (without writing) when the file exists but is malformed JSON, its
 * root is not an object, or its `mcpServers` is not an object.
 * Then removes the legacy entry from `~/.claude/settings.json`, if any; a
 * failure there is logged and never undoes or fails the registration.
 *
 * @param {string} packageRoot  - absolute path to the installed package
 * @param {string} homedir      - user home directory (injectable for tests)
 * @param {{ token?: string, apiUrl?: string }} [connection]
 * @returns {{ action: 'created' | 'updated' | 'unchanged' | 'skipped', hasToken?: boolean }}
 */
function registerMcp(packageRoot, homedir, connection = {}) {
  const claudeJsonPath = path.join(homedir, '.claude.json');
  const mcpServerPath  = path.resolve(packageRoot, 'mcp', 'mcp-server.js');

  let config, fileExisted;
  try {
    ({ data: config, existed: fileExisted } = readMcpConfigIfPresent(claudeJsonPath));
  } catch {
    // Malformed — abort this step to avoid overwriting user data
    console.error(
      `[init] mcp        : ERROR — ${claudeJsonPath} is not valid JSON with an object root and object mcpServers.\n` +
      `                    Fix the file manually, then re-run prism init.`
    );
    return { action: 'skipped' };
  }

  const existing = config.mcpServers && config.mcpServers[MCP_KEY];
  const newEntry = { command: 'node', args: [mcpServerPath] };
  const env = Object.assign(
    {},
    existing && isPlainObject(existing.env) ? existing.env : {},
    connection.apiUrl ? { KANBAN_API_URL: connection.apiUrl } : {},
    connection.token  ? { PRISM_TOKEN: connection.token }     : {},
  );
  if (Object.keys(env).length > 0) newEntry.env = env;
  const hasToken = Boolean(env.PRISM_TOKEN);

  let action;
  if (
    existing &&
    existing.command === newEntry.command &&
    Array.isArray(existing.args) &&
    existing.args[0] === mcpServerPath &&
    JSON.stringify(existing.env || {}) === JSON.stringify(env)
  ) {
    action = 'unchanged';
  } else {
    // Merge: preserve all top-level keys + all other mcpServers entries
    config.mcpServers = Object.assign({}, config.mcpServers || {}, {
      [MCP_KEY]: newEntry,
    });
    // ~/.claude.json holds account data, and from now an agent token that lives
    // for months: never leave it readable by the rest of the machine, whatever
    // mode the file arrived with (Claude Code creates it at 0644).
    const incoming = fileExisted ? (fs.statSync(claudeJsonPath).mode & 0o777) : 0o600;
    const mode = hasToken ? (incoming & 0o600) : incoming;
    atomicWriteJson(claudeJsonPath, config, mode);
    action = fileExisted ? 'updated' : 'created';
  }

  try {
    removeLegacyMcpEntry(homedir);
  } catch (err) {
    console.error(`[init] mcp legacy : could not remove the old entry from ~/.claude/settings.json — ${err.message}`);
  }
  return { action, hasToken };
}

// ---------------------------------------------------------------------------
// T-205: verifyClaude
// ---------------------------------------------------------------------------

/**
 * Runs `claude mcp list` as an advisory check.
 * Never throws — ENOENT and non-zero exits are surfaced as warnings.
 *
 * @returns {{ available: boolean, output?: string, warning?: string }}
 */
function verifyClaude() {
  try {
    const result = spawnSync('claude', ['mcp', 'list'], { encoding: 'utf8' });

    if (result.error) {
      if (result.error.code === 'ENOENT') {
        return { available: false, warning: 'claude CLI not found' };
      }
      return { available: false, warning: result.error.message };
    }

    if (result.status !== 0) {
      return { available: true, warning: (result.stderr || '').trim() };
    }

    return { available: true, output: (result.stdout || '').trim() };
  } catch {
    return { available: false, warning: 'claude CLI not found' };
  }
}

// ---------------------------------------------------------------------------
// T-201 (step 1): ensureDataDir — extended from T-005
// ---------------------------------------------------------------------------

/**
 * Creates the data directory tree and writes a default settings.json when
 * absent (or when --force is passed).
 *
 * @param {object} flags
 * @param {string} [flags.dataDir]
 * @param {boolean} [flags.force]
 * @returns {{ dataDirPath: string, mode: string, settingsAction: string }}
 */
function ensureDataDir(flags = {}) {
  let dataDir, mode;

  if (flags.dataDir) {
    dataDir = flags.dataDir;
    mode    = 'env';
  } else {
    const resolved = resolveDataDir({
      env:         process.env,
      packageRoot: PACKAGE_ROOT,
      homedir:     os.homedir(),
    });
    dataDir = resolved.path;
    mode    = resolved.mode;
  }

  // This is fatal — let it throw
  fs.mkdirSync(dataDir, { recursive: true });

  const settingsPath = path.join(dataDir, 'settings.json');
  const exists       = fs.existsSync(settingsPath);
  let settingsAction;

  if (!exists || flags.force) {
    atomicWriteJson(settingsPath, defaultSettings());
    settingsAction = flags.force && exists ? 'overwritten' : 'created';
  } else {
    settingsAction = 'already exists — skipped';
  }

  return { dataDirPath: dataDir, mode, settingsAction };
}

// ---------------------------------------------------------------------------
// T-206: run() — orchestrate all steps
// ---------------------------------------------------------------------------

/**
 * @param {object}  flags
 * @param {string}  [flags.dataDir]    - override from --data-dir
 * @param {boolean} [flags.force]      - overwrite existing data-dir settings.json
 * @param {boolean} [flags.silent]     - suppress output
 * @param {number}  [flags.port]       - HTTP port (default PORT env / 3000)
 * @param {boolean} [flags.noStart]    - skip starting the server
 * @param {string}  [flags.token]      - agent token for the MCP server (fallback: env PRISM_TOKEN)
 * @param {string}  [flags.url]        - Prism server URL the MCP server calls
 * @param {string}  [flags.homedir]    - injectable home dir (for tests)
 * @param {string}  [flags.packageRoot] - injectable package root (for tests)
 */
async function run(flags = {}) {
  const log     = flags.silent ? () => {} : (msg) => console.log(msg);
  const port    = flags.port    ? Number(flags.port)  : DEFAULT_PORT;
  const homedir = flags.homedir || os.homedir();
  const pkgRoot = flags.packageRoot || PACKAGE_ROOT;

  const warnings = [];

  const token = flags.token || process.env.PRISM_TOKEN || undefined;
  let apiUrl;
  if (flags.url) {
    try {
      apiUrl = mcpApiUrl(flags.url);
    } catch {
      console.error(`[init] Error: --url must be the server's http(s) URL, e.g. http://localhost:3000 — got '${flags.url}'`);
      process.exitCode = 2;
      return;
    }
  } else if (port !== 3000) {
    // The MCP server falls back to :3000. Prism started elsewhere (`PORT=4000 prism
    // start`, `prism init --port 4000`) has to say so in the entry, or every call
    // the agent makes lands on a server that is not there.
    apiUrl = mcpApiUrl(`http://localhost:${port}`);
  }

  // ── Step 1: ensureDataDir (fatal on failure) ────────────────────────────
  let dataDirPath;
  try {
    const result = ensureDataDir(flags);
    dataDirPath  = result.dataDirPath;
    log(`[init] data dir   : ${result.dataDirPath} (mode=${result.mode})`);
    log(`[init] settings   : ${path.join(result.dataDirPath, 'settings.json')} (${result.settingsAction})`);
  } catch (err) {
    console.error(`[init] data dir   : FATAL — ${err.message}`);
    process.exitCode = 1;
    return;
  }

  // ── Step 2: startServer ─────────────────────────────────────────────────
  let serverStarted = false;
  if (flags.noStart) {
    log('[init] server     : not started (--no-start)');
  } else {
    try {
      const result = startServer(dataDirPath, port);
      serverStarted = result.started;
      if (result.started) {
        log(`[init] server     : started (pid=${result.pid}, port=${port})`);
      } else {
        log(`[init] server     : already running (pid=${result.pid})`);
      }
    } catch (err) {
      warnings.push(`server start: ${err.message}`);
      log(`[init] server     : WARNING — ${err.message}`);
    }
  }

  // ── Step 3: waitForServer ───────────────────────────────────────────────
  if (serverStarted) {
    try {
      await waitForServer(port);
      log(`[init] server     : ready on port ${port}`);
      const setupCode = readSetupCode(dataDirPath);
      if (setupCode) log(`[init] first account: ${setupUrl(setupCode, { loopback: true }, port)}`);
    } catch (err) {
      warnings.push(err.message);
      log(`[init] server     : WARNING — ${err.message}`);
      log(`[init]              Hint: set PORT=<n> if port ${port} is taken by another process.`);
    }
  }

  // ── Step 4: registerMcp ─────────────────────────────────────────────────
  try {
    const result = registerMcp(pkgRoot, homedir, { token, apiUrl });
    const claudeJsonPath = path.join(homedir, '.claude.json');
    if (result.action === 'skipped') {
      // The reason was already printed by registerMcp
      warnings.push(`mcp register: ${claudeJsonPath} left untouched`);
      log(`[init] mcp        : WARNING — not registered, ${claudeJsonPath} left untouched`);
    } else {
      log(`[init] mcp        : ${claudeJsonPath} (${result.action})`);
      if (apiUrl) log(`[init] mcp url    : ${apiUrl}`);
      if (result.hasToken) {
        log(`[init] agent token: ${token ? 'saved' : 'kept'} in ${claudeJsonPath}`);
      } else {
        warnings.push('mcp register: no agent token');
        log('[init] agent token: WARNING — none, so the agent cannot call Prism (every call gets 401).');
        log('[init]              Make one in Prism: user menu → API tokens → agent token,');
        log('[init]              then run: prism init --token <agent token>');
      }
    }
  } catch (err) {
    warnings.push(`mcp register: ${err.message}`);
    log(`[init] mcp        : WARNING — ${err.message}`);
  }

  // ── Step 5: verifyClaude ────────────────────────────────────────────────
  try {
    const result = verifyClaude();
    if (!result.available) {
      log(`[init] claude     : not found — skipping MCP verification`);
    } else if (result.warning) {
      warnings.push(`claude mcp list: ${result.warning}`);
      log(`[init] claude     : WARNING — ${result.warning}`);
    } else {
      log(`[init] claude     : MCP entry verified`);
    }
  } catch {
    // verifyClaude guarantees no-throw, but be defensive
    log(`[init] claude     : not found — skipping MCP verification`);
  }

  // ── Summary ─────────────────────────────────────────────────────────────
  if (warnings.length > 0) {
    log(`[init] Done with warnings: ${warnings.length}`);
  } else {
    log('[init] Done.');
  }
}

module.exports = {
  run,
  // Export helpers for unit testing
  isPidAlive,
  atomicWriteJson,
  startServer,
  waitForServer,
  registerMcp,
  mcpApiUrl,
  removeLegacyMcpEntry,
  verifyClaude,
  ensureDataDir,
};

// ---------------------------------------------------------------------------
// Direct invocation
// ---------------------------------------------------------------------------

if (require.main === module) {
  run({}).catch(err => {
    console.error(`[init] FATAL: ${err.message}`);
    process.exit(1);
  });
}
