/**
 * Prism - HTTP Server (entry point)
 *
 * ADR-001: Native Node.js http module, no frameworks.
 * ADR-002: Direct disk persistence via JSON files in ./data/.
 * ADR-1 (Spaces): Directory-per-space model, eager migration at startup,
 *   nested REST routes with legacy backward-compatibility shim.
 *
 * Usage: node server.js
 * Port: 3000 (or PORT env var). Listens on 127.0.0.1 unless PRISM_HOST says otherwise.
 *
 * Module layout:
 *   src/services/store.js          — SQLite Store (better-sqlite3), all CRUD ops (ADR-1 sqlite-migration)
 *   src/services/spaceManager.js   — space CRUD backed by Store
 *   src/services/taskRunner.js — task run lifecycle
 *   src/services/agentResolver.js  — agent file resolution for pipeline
 *   src/services/templateManager.js — pipeline template CRUD
 *   src/routes/index.js            — URL pattern matching and handler dispatch
 *   src/handlers/tasks.js          — per-space task router factory
 *   src/handlers/static.js         — static file serving
 *   src/handlers/settings.js       — GET/PUT /api/v1/settings
 *   src/handlers/config.js         — GET/PUT /api/v1/config/files/*
 *   src/handlers/agents.js         — GET /api/v1/agents[/:id]
 *   src/handlers/prompt.js         — POST /api/v1/agent/prompt + cleanup
 *   src/handlers/agentRuns.js      — GET/POST/PATCH /api/v1/agent-runs[/:id]
 *   src/handlers/pipeline.js       — POST/GET/DELETE /api/v1/runs[/:id]
 *   src/utils/http.js              — sendJSON / sendError / parseBody
 *   src/constants.js               — COLUMNS shared constant
 */

'use strict';

const http = require('http');
const path = require('path');
const fs   = require('fs');
const os   = require('os');

const { createStore }        = require('./src/services/store');
const { githubFromEnv }      = require('./src/services/github');
const { createSpaceManager } = require('./src/services/spaceManager');
const taskRunner             = require('./src/services/taskRunner');
const { createApp }          = require('./src/handlers/tasks');
const { createRouter }       = require('./src/routes');
const { resolveDataDir }     = require('./src/utils/dataDir');
const { resolveAccess, allowRequest } = require('./src/utils/access');
const { portTakenMessage }   = require('./src/utils/port');
const { createAuth }         = require('./src/handlers/auth');
const { withRequest }        = require('./src/utils/requestActor');
const { loadOrCreateSetupCode, removeSetupCode, setupUrl } = require('./src/utils/setupCode');

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_PORT = parseInt(process.env.PORT || '3000', 10);

/** How long a request may take to arrive: a video of 200 MB at 1 Mb/s, and some more. */
const UPLOAD_TIMEOUT_MS = 30 * 60 * 1000;

const _dataDirResult = resolveDataDir({
  env:         process.env,
  packageRoot: __dirname,
  homedir:     os.homedir(),
});
const DEFAULT_DATA_DIR = _dataDirResult.path;

// ---------------------------------------------------------------------------
// Server factory — exported for use by tests and direct invocation
// ---------------------------------------------------------------------------

/**
 * Open the data, and build what answers the requests from it.
 *
 * @param {object} args
 * @param {string} args.dataDir
 * @param {{ host: string, loopback: boolean }} args.access
 * @param {object} args.options - As for startServer.
 * @returns {{ store: object, setupCode: string|null, handle: Function }}
 */
function openBoard({ dataDir, access, options }) {
  // Ensure the data directory exists before opening the SQLite store.
  fs.mkdirSync(dataDir, { recursive: true });

  // Step 1: Open SQLite store (creates schema on first run).
  const store = createStore(dataDir, { github: options.github });
  store.artifacts.dropUnfinished();
  store.webhooks.start();
  store.push.start();

  // Step 2: Create SpaceManager bound to the store and ensure default space.
  const spaceManager = createSpaceManager(store);
  spaceManager.ensureAllSpaces();

  // Step 2b: Pick up the runs of the previous server.
  taskRunner.init(dataDir, store);

  // Step 3: Build a Map-based cache of createApp instances by spaceId.
  /** @type {Map<string, ReturnType<import('./src/handlers/tasks').createApp>>} */
  const appCache = new Map();

  function getApp(spaceId) {
    if (!appCache.has(spaceId)) {
      const app = createApp(spaceId, store);
      appCache.set(spaceId, app);
    }
    return appCache.get(spaceId);
  }

  function evictApp(spaceId) {
    appCache.delete(spaceId);
  }

  // Step 4: Build the main request handler via the router factory.
  const mainRouter = createRouter({ dataDir, store, spaceManager, getApp, evictApp });

  // Step 5: Accounts.
  // Whoever arrives first must not become the admin, and a proxy on this machine looks like
  // a local visitor. So the first account always asks a code only this server's owner can see.
  const usesAccounts = options.auth !== false;
  const setupCode = usesAccounts && !store.accounts.hasUsers() ? loadOrCreateSetupCode(dataDir) : null;
  const auth = createAuth({
    store,
    required: usesAccounts,
    setupCode,
    onSetUp: () => removeSetupCode(dataDir),
    onLostAccess: (userId) => { void taskRunner.stopRunsStartedBy(userId); },
    trustProxy: !!process.env.PRISM_TRUST_PROXY,
  });

  if (process.env.PRISM_TOKEN && !options.silent) {
    console.warn('[startup] PRISM_TOKEN no longer gives access to this server. Remove it, and sign in with an account.');
  }

  // Whatever a request changes knows who asks: the history reads it (utils/requestActor.js).
  const handle = (req, res) => withRequest(req, () => {
    if (!allowRequest(access, req, res)) return;
    if (!auth.admit(req, res)) return;
    auth.handle(req, res).then((handled) => (handled ? undefined : mainRouter(req, res))).catch((err) => {
      console.error('Unhandled error in router:', err);
      // It was answered already, whole or halfway: a second answer would throw, and stop the server.
      if (res.headersSent) {
        if (!res.writableEnded) res.destroy();
        return;
      }
      const payload = JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } });
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload) });
      res.end(payload);
    });
  });

  return { store, setupCode, handle };
}

/**
 * Create and start an HTTP server. It opens the data, and has it in `_store`, once it is listening.
 *
 * @param {object}  [options]
 * @param {number}  [options.port]      - Port to listen on. Pass 0 for OS-assigned port.
 * @param {string}  [options.dataDir]   - Absolute path to data directory.
 * @param {boolean} [options.silent]    - Suppress startup log.
 * @param {string}  [options.agentsDir] - Absolute path to agents dir (overrides env/default).
 * @param {string}  [options.host]      - Address to listen on (overrides PRISM_HOST, default 127.0.0.1).
 * @param {boolean} [options.auth]      - False to skip accounts. Only for tests: no flag or env var reaches it.
 * @param {object}  [options.github]    - Who asks GitHub for pull requests (services/github.js). Without it, nobody does.
 * @returns {import('http').Server}
 */
function startServer(options = {}) {
  // Resolve the data directory for this invocation.
  // If options.dataDir is provided (e.g. from CLI --data-dir flag or tests),
  // honour it directly. Otherwise use the module-level resolved default.
  let dataDir, dataDirMode;
  if (options.dataDir) {
    dataDir     = options.dataDir;
    dataDirMode = 'env';
  } else {
    const resolved = resolveDataDir({
      env:         process.env,
      packageRoot: __dirname,
      homedir:     os.homedir(),
    });
    dataDir     = resolved.path;
    dataDirMode = resolved.mode;
  }

  const port = options.port !== undefined ? options.port : DEFAULT_PORT;

  const access = resolveAccess({ host: options.host });
  const server = http.createServer({ requestTimeout: UPLOAD_TIMEOUT_MS });
  server._access = access;

  server.once('error', (err) => {
    console.error(`[startup] ${err.code === 'EADDRINUSE' ? portTakenMessage(port) : `Prism cannot listen on ${access.host}:${port}: ${err.message}`}`);
    process.exit(1);
  });

  // The data waits for the port: a server that cannot have it, because another Prism does, opens nothing.
  server.listen(port, access.host, () => {
    if (!options.silent) console.log(`[startup] data dir: ${dataDir} (mode=${dataDirMode})`);
    let board;
    try {
      board = openBoard({ dataDir, access, options });
    } catch (err) {
      console.error('[startup] Prism cannot open its data, and does not start:', err);
      process.exit(1);
    }
    const { store, setupCode, handle } = board;
    server.on('request', handle);
    // For callers (the direct-invocation bootstrap, and tests that need to close it), once it listens.
    server._store = store;

    const boundPort = server.address().port;

    // Agents and card moves default to localhost:3000. On another port or address they
    // would miss this server, or send their credentials to whatever listens there. Port 0
    // is tests, where several servers share one process.
    if (!process.env.KANBAN_API_URL && port !== 0) {
      const wildcard = ['0.0.0.0', '::'].includes(access.host);
      const urlHost  = wildcard ? '127.0.0.1' : access.host.includes(':') ? `[${access.host}]` : access.host;
      process.env.KANBAN_API_URL = `http://${urlHost}:${boundPort}/api/v1`;
    }

    if (options.silent) return;
    if (setupCode) console.log(`[startup] Create the first account: ${setupUrl(setupCode, access, boundPort)}`);
    console.log(access.loopback ? `Prism running at http://localhost:${boundPort}` : `Prism listening on ${access.host}:${boundPort}`);
  });

  return server;
}

module.exports = { startServer, runServer };

// ---------------------------------------------------------------------------
// Direct invocation bootstrap
// ---------------------------------------------------------------------------

/**
 * Run a server until told to stop, letting active runs finish first.
 *
 * @param {object} [options] - As for startServer.
 */
function runServer(options) {
  const { getActiveProcessCount } = taskRunner;
  const server = startServer(options);

  // Graceful shutdown: wait up to 30s for active pipeline runs to finish
  // before closing the server. This prevents SIGPIPE killing child processes.
  function gracefulShutdown(signal) {
    console.log(`\n[server] ${signal} received — starting graceful shutdown...`);
    server.close(() => {
      console.log('[server] HTTP server closed.');
    });

    try { server._store?.close(); } catch { /* ignore — may already be closed */ }
    console.log('[server] SQLite store closed.');

    const active = typeof getActiveProcessCount === 'function' ? getActiveProcessCount() : 0;
    if (active === 0) {
      console.log('[server] No active pipeline runs. Exiting.');
      process.exit(0);
      return;
    }

    console.log(`[server] Waiting for ${active} active pipeline run(s) to finish (max 30s)...`);
    const deadline = setTimeout(() => {
      console.warn('[server] Deadline reached — forcing exit.');
      process.exit(1);
    }, 30_000);
    deadline.unref();

    const poll = setInterval(() => {
      const remaining = typeof getActiveProcessCount === 'function' ? getActiveProcessCount() : 0;
      if (remaining === 0) {
        clearInterval(poll);
        console.log('[server] All pipeline runs finished. Exiting.');
        process.exit(0);
      }
    }, 500);
  }

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT',  () => gracefulShutdown('SIGINT'));
}

if (require.main === module) runServer({ github: githubFromEnv() });
