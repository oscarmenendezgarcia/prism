#!/usr/bin/env node
'use strict';

/**
 * bin/init.js — `prism init` implementation
 *
 * Idempotently provisions Prism end-to-end after `npm i -g prism-kanban`:
 *   1. ensureDataDir   — create <dataDir> tree + write default settings.json
 *   2. startServer     — spawn server.js detached + write <dataDir>/prism.pid (skipped with --no-start)
 *   3. waitForServer   — poll /api/v1/auth/status until 200 (6 s budget)
 *   4. a hint: each agent is connected on its own, with `prism init --harness <h> --token-file <f>`
 *
 * With --harness or --token-file it only connects one agent (bin/connect.js): the Prism MCP server
 * where that agent's harness reads it for that agent alone, with the path of its token file.
 * It never writes a token into a configuration (PB-15), so --token is refused.
 *
 * Exit codes:
 *   0 — success (some steps may have printed warnings)
 *   1 — fatal error (ensureDataDir failed, the port is taken, or a 1.x runs in this data directory)
 *   2 — usage error (invalid --url)
 */

const path          = require('path');
const fs            = require('fs');
const os            = require('os');
const { spawn } = require('child_process');

const { resolveDataDir } = require(path.join(__dirname, '..', 'src', 'utils', 'dataDir.js'));
const { readSetupCode, setupUrl } = require(path.join(__dirname, '..', 'src', 'utils', 'setupCode.js'));
const { locateDatabase, startsFromScratch } = require(path.join(__dirname, '..', 'src', 'utils', 'databaseFile.js'));
const { resolveAccess } = require(path.join(__dirname, '..', 'src', 'utils', 'access.js'));
const { isPortTaken, portTakenMessage } = require(path.join(__dirname, '..', 'src', 'utils', 'port.js'));
const connect = require(path.join(__dirname, 'connect.js'));

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_PORT            = Number(process.env.PORT || 3000);
const SERVER_BOOT_BUDGET_MS   = 6000;
const SERVER_POLL_INTERVAL_MS = 200;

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
 * @param {string} dataDir
 * @returns {number|null} The live process that prism.pid points to.
 */
function runningPid(dataDir) {
  const pidFile = path.join(dataDir, 'prism.pid');
  if (!fs.existsSync(pidFile)) return null;
  const pid = parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
  return isPidAlive(pid) ? pid : null;
}

/**
 * Spawns `node server.js` detached from the current process tree.
 * Skips the spawn when a PID file already points to a live process.
 *
 * @param {string} dataDir   - directory where prism.pid is stored
 * @param {number} port      - HTTP port the server will bind to
 * @returns {{ pid: number, started: boolean }}
 */
function startServer(dataDir, port) {
  const existingPid = runningPid(dataDir);
  if (existingPid) return { pid: existingPid, started: false };

  // Spawn detached — server outlives the CLI process
  const serverScript = path.join(PACKAGE_ROOT, 'server.js');
  const child = spawn(process.execPath, [serverScript], {
    detached: true,
    stdio:    'ignore',
    cwd:      PACKAGE_ROOT,
    env:      Object.assign({}, process.env, { PORT: String(port), DATA_DIR: path.resolve(dataDir) }),
  });
  child.unref();

  fs.writeFileSync(path.join(dataDir, 'prism.pid'), String(child.pid) + '\n', 'utf8');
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
 * @param {string}  [flags.harness]    - connect one agent of this harness instead (bin/connect.js)
 * @param {string}  [flags.tokenFile]  - that agent's token file
 * @param {string}  [flags.token]      - refused: a token never goes into a configuration
 * @param {string}  [flags.homedir]    - injectable home dir (for tests)
 * @param {string}  [flags.packageRoot] - injectable package root (for tests)
 */
async function run(flags = {}) {
  const log     = flags.silent ? () => {} : (msg) => console.log(msg);
  const port    = flags.port    ? Number(flags.port)  : DEFAULT_PORT;

  if (flags.token) {
    console.error('[init] Error: --token is no longer taken: it wrote the token into ~/.claude.json, shared by every Claude Code session of this user.');
    console.error('[init]        Save the agent token to a file only you can read, e.g. (umask 077; cat > ~/.config/prism/<agent>.token),');
    console.error('[init]        then run: prism init --harness claude|hermes|pi|codex --token-file <that file>');
    process.exitCode = 2;
    return;
  }
  if (flags.harness || flags.tokenFile) {
    connect.run({ ...flags, port: flags.port });
    return;
  }
  if (flags.url) log('[init] --url only applies with --harness: ignored.');

  const warnings = [];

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
  let oldFile = null;
  if (flags.noStart) {
    log('[init] server     : not started (--no-start)');
  } else {
    try {
      oldFile = locateDatabase(dataDirPath).oldFile;
      const pid = runningPid(dataDirPath);
      // Prism 2 has not started here yet, so what runs is the 1.x.
      if (pid && oldFile) {
        console.error(`[init] server     : a Prism 1.x is running here (pid=${pid}). Stop it with \`prism stop\` and run this again, or start Prism 2 next to it with \`prism start --port <n>\`.`);
        process.exitCode = 1;
        return;
      }
      if (!pid && await isPortTaken(port, resolveAccess({}).host)) {
        console.error(`[init] server     : ${portTakenMessage(port)}`);
        process.exitCode = 1;
        return;
      }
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
      if (oldFile) log(`[init] data       : ${startsFromScratch(oldFile)}`);
      const setupCode = readSetupCode(dataDirPath);
      if (setupCode) log(`[init] first account: ${setupUrl(setupCode, { loopback: true }, port)}`);
    } catch (err) {
      warnings.push(err.message);
      log(`[init] server     : WARNING — ${err.message}`);
      log(`[init]              Hint: set PORT=<n> if port ${port} is taken by another process.`);
    }
  }

  // ── Step 4: each agent connects on its own ──────────────────────────────
  log(`[init] agents     : connect each one with its own token file:`);
  log(`[init]              prism init --harness claude|hermes|pi|codex --token-file <file>${port !== 3000 ? ` --url http://localhost:${port}` : ''}`);
  log('[init]              (or the line that Prism gives: account menu → Agents & API → Connect an agent)');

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
  mcpApiUrl: connect.mcpApiUrl,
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
