#!/usr/bin/env node
'use strict';

/**
 * bin/cli.js — prism CLI entry point
 *
 * Subcommands:
 *   prism start   [--port <n>] [--host <addr>] [--data-dir <path>] [--silent]
 *   prism stop    [--data-dir <path>] [--force]
 *   prism init    [--data-dir <path>] [--force] [--no-start]
 *   prism init    --harness <claude|hermes|pi|codex> --token-file <path> [--url <server url>] [...]
 *   prism connect "<link>" [--profile <p>]
 *   prism update  [--no-update-check]
 *   prism doctor  [--data-dir <path>] [--json]
 *   prism doctor  --url <server url> --token-file <path> [--json]
 *   prism reset-password <email> [--data-dir <path>]
 *   prism --version
 *   prism --help
 *
 * Exit codes:
 *   0  — success
 *   1  — runtime error
 *   2  — usage error (unknown subcommand / bad flags)
 */

const path    = require('path');
const { version, description } = require(path.join(__dirname, '..', 'package.json'));

// ---------------------------------------------------------------------------
// Usage text
// ---------------------------------------------------------------------------

const USAGE = `
prism — ${description}

Usage:
  prism start   [--port <n>] [--host <addr>] [--data-dir <path>] [--silent]
  prism stop    [--data-dir <path>] [--force]
  prism init    [--data-dir <path>] [--force] [--no-start]
  prism init    --harness <claude|hermes|pi|codex> --token-file <path> [--url <server url>]
  prism connect "<link>"
  prism update
  prism doctor  [--data-dir <path>] [--json]
  prism doctor  --url <server url> --token-file <path> [--json]
  prism reset-password <email> [--data-dir <path>]
  prism --version
  prism --help

Options shared across subcommands:
  --data-dir <path>     Override the data directory (env: DATA_DIR)
  --silent              Suppress informational output
  --force               (stop) Send SIGKILL immediately; (init) overwrite existing settings.json
  --no-update-check     Skip the startup version check (env: PRISM_NO_UPDATE_CHECK)

prism init:
  Creates the data directory and starts the server.
  --no-start            Set everything up without starting the server

prism connect "<link>":
  Connects the agent of this folder with the line that Prism gives: account menu →
  Agents & API → Connect an agent. Finds Claude Code, Codex, pi and Hermes, keeps the
  key of each in a file only you can read, and never prints it. The link works once.
  --profile <p>         Hermes: which of its profiles, when there are several

prism init --harness <h> --token-file <path>:
  Connects ONE agent, by hand: writes the Prism MCP server where its harness reads it for
  that agent alone, with the path of its token file (never the token). Make the
  agent token in Prism (account menu → Agents & API) and save it to a
  file only you can read: (umask 077; cat > ~/.config/prism/<agent>.token)
  --harness claude      --scope local (default: this project, in ~/.claude.json),
                        project (./.mcp.json) or user (every session of this user)
  --harness hermes      --profile <p> (~/.hermes/profiles/<p>/config.yaml) or
                        HERMES_HOME; never the shared ~/.hermes/config.yaml
  --harness pi          ./.pi/mcp.json, or --global: $PI_CODING_AGENT_DIR/mcp.json
  --harness codex       --codex-home <dir> or CODEX_HOME (its config.toml), or
                        --scope project (./.codex/config.toml)
  --url <server url>    Prism server the MCP server calls (default http://localhost:3000)
  --name <name>         Server name (default prism)
  --no-verify           Do not ask the harness to list the server afterwards

prism start options:
  --port <n>            Port to listen on (default 3000, env: PORT)
  --host <addr>         Address to listen on (default 127.0.0.1, env: PRISM_HOST).
                        Anywhere else, making the first account asks for a code
                        printed when the server starts.

prism stop:
  Reads <dataDir>/prism.pid, sends SIGTERM, and waits up to 35s for the
  process to exit. Use --force to send SIGKILL immediately (bypasses graceful
  shutdown — use when the server is hung).

prism doctor:
  Checks Node.js version, git, better-sqlite3, Claude CLI,
  data-dir writability, and server status. Exit 0 unless a check fails, 1 if
  any does. A missing Claude CLI is only a warning unless PRISM_EXECUTOR=1.
  --json                Print machine-readable JSON instead of text

prism doctor --url <server url> --token-file <path>:
  Checks the connection of an agent instead, from the machine it runs on: whether
  that Prism answers, whether the token is valid and whose it is, when it expires
  and which spaces it reaches. Never prints the token. Without the flags it takes
  what the MCP server does: KANBAN_API_URL, and PRISM_TOKEN or PRISM_TOKEN_FILE
  (unless --data-dir asks for this machine).

prism reset-password:
  Prints a link to set a new password, valid for a day. For when the only admin
  has forgotten theirs. Run it on the server, as the user that runs Prism.

prism update:
  Installs the newest version globally. A beta takes the next beta or the release,
  whichever is newer; a release never takes a beta. Never downgrades.
  Prompts for confirmation (auto-confirms in non-TTY/CI environments).
`.trim();

// ---------------------------------------------------------------------------
// Minimal argv parser — no third-party deps
// ---------------------------------------------------------------------------

/**
 * Parse process.argv into { subcommand, flags }.
 * Supports:
 *   --flag value
 *   --flag=value
 *   --boolean-flag
 */
function parseArgv(argv) {
  const args = argv.slice(2); // strip node + script path
  const flags = {};
  let subcommand = null;

  let i = 0;
  while (i < args.length) {
    const arg = args[i];

    if (arg === '--version' || arg === '-v') {
      flags.version = true;
    } else if (arg === '--help' || arg === '-h') {
      flags.help = true;
    } else if (arg === '--silent') {
      flags.silent = true;
    } else if (arg === '--no-update-check') {
      flags.noUpdateCheck = true;
    } else if (arg === '--force') {
      flags.force = true;
    } else if (arg === '--no-start') {
      flags.noStart = true;
    } else if (arg.startsWith('--port=')) {
      flags.port = arg.slice('--port='.length);
    } else if (arg === '--port') {
      flags.port = args[++i];
    } else if (arg.startsWith('--host=')) {
      flags.host = arg.slice('--host='.length);
    } else if (arg === '--host') {
      flags.host = args[++i];
    } else if (arg.startsWith('--token=')) {
      flags.token = arg.slice('--token='.length);
    } else if (arg === '--token') {
      flags.token = args[++i];
    } else if (arg.startsWith('--harness=')) {
      flags.harness = arg.slice('--harness='.length);
    } else if (arg === '--harness') {
      flags.harness = args[++i];
    } else if (arg.startsWith('--token-file=')) {
      flags.tokenFile = arg.slice('--token-file='.length);
    } else if (arg === '--token-file') {
      flags.tokenFile = args[++i];
    } else if (arg.startsWith('--scope=')) {
      flags.scope = arg.slice('--scope='.length);
    } else if (arg === '--scope') {
      flags.scope = args[++i];
    } else if (arg.startsWith('--profile=')) {
      flags.profile = arg.slice('--profile='.length);
    } else if (arg === '--profile') {
      flags.profile = args[++i];
    } else if (arg.startsWith('--codex-home=')) {
      flags.codexHome = arg.slice('--codex-home='.length);
    } else if (arg === '--codex-home') {
      flags.codexHome = args[++i];
    } else if (arg.startsWith('--name=')) {
      flags.name = arg.slice('--name='.length);
    } else if (arg === '--name') {
      flags.name = args[++i];
    } else if (arg === '--global') {
      flags.global = true;
    } else if (arg === '--no-verify') {
      flags.noVerify = true;
    } else if (arg.startsWith('--url=')) {
      flags.url = arg.slice('--url='.length);
    } else if (arg === '--url') {
      flags.url = args[++i];
    } else if (arg.startsWith('--data-dir=')) {
      flags.dataDir = arg.slice('--data-dir='.length);
    } else if (arg === '--data-dir') {
      flags.dataDir = args[++i];
    } else if (arg === '--json') {
      flags.json = true;
    } else if (!arg.startsWith('-') && subcommand === null) {
      subcommand = arg;
    } else if (!arg.startsWith('-') && flags.positional === undefined) {
      flags.positional = arg;
    } else if (arg.startsWith('-')) {
      // Unknown flag — warn but do not hard-fail here; subcommand handler decides
      process.stderr.write(`Warning: unknown flag '${arg}'\n`);
    }

    i++;
  }

  return { subcommand, flags };
}

// ---------------------------------------------------------------------------
// Subcommand handlers
// ---------------------------------------------------------------------------

function runStart(flags) {
  // Propagate --data-dir into env so resolveDataDir() sees it inside server.js
  if (flags.dataDir) {
    process.env.DATA_DIR = flags.dataDir;
  }

  const port = flags.port !== undefined ? parseInt(flags.port, 10) : undefined;

  if (port !== undefined && isNaN(port)) {
    process.stderr.write(`Error: --port must be a number, got '${flags.port}'\n`);
    process.exit(2);
  }

  const { startServer }              = require(path.join(__dirname, '..', 'server.js'));
  const { getActiveProcessCount }    = require(path.join(__dirname, '..', 'src', 'services', 'taskRunner.js'));
  const { githubFromEnv }            = require(path.join(__dirname, '..', 'src', 'services', 'github.js'));

  const server = startServer({
    port:    port,
    host:    flags.host,
    silent:  flags.silent || false,
    github:  githubFromEnv(),
  });

  // Graceful shutdown
  function gracefulShutdown(signal) {
    if (!flags.silent) {
      console.log(`\n[server] ${signal} received — starting graceful shutdown...`);
    }
    server.close(() => {
      if (!flags.silent) console.log('[server] HTTP server closed.');
    });

    const store = server._store;
    try { if (store) store.close(); } catch { /* ignore */ }

    const active = typeof getActiveProcessCount === 'function' ? getActiveProcessCount() : 0;
    if (active === 0) {
      process.exit(0);
      return;
    }

    if (!flags.silent) {
      console.log(`[server] Waiting for ${active} active pipeline run(s) to finish (max 30s)...`);
    }

    const deadline = setTimeout(() => {
      console.warn('[server] Deadline reached — forcing exit.');
      process.exit(1);
    }, 30_000);
    deadline.unref();

    const poll = setInterval(() => {
      const remaining = typeof getActiveProcessCount === 'function' ? getActiveProcessCount() : 0;
      if (remaining === 0) {
        clearInterval(poll);
        process.exit(0);
      }
    }, 500);
  }

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT',  () => gracefulShutdown('SIGINT'));
}

function runInit(flags) {
  require(path.join(__dirname, 'init.js')).run(flags);
}

function runConnect(flags) {
  // npx runs this on computers that never had Prism.
  if (Number(process.versions.node.split('.')[0]) < 22) {
    process.stderr.write(`Prism needs Node.js 22 or newer, and this is ${process.version}. Nothing was used up: update it and run this again.\n`);
    process.exitCode = 1;
    return;
  }
  require(path.join(__dirname, 'join.js')).run(flags).then((code) => { process.exitCode = code; }, (err) => {
    // Never the whole error: it can carry what was sent.
    process.stderr.write(`Error: ${err.message}\n`);
    process.exitCode = 1;
  });
}

function runStop(flags) {
  require(path.join(__dirname, 'stop.js')).run(flags).catch(err => {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  });
}

function runUpdate(flags) {
  require(path.join(__dirname, 'update.js')).run(flags);
}

function runDoctor(flags) {
  require(path.join(__dirname, 'doctor.js')).run(flags);
}

function runResetPassword(flags) {
  require(path.join(__dirname, 'reset-password.js')).run(flags);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

(function main() {
  const { subcommand, flags } = parseArgv(process.argv);

  // Apply env var equivalent for --no-update-check
  if (process.env.PRISM_NO_UPDATE_CHECK) {
    flags.noUpdateCheck = true;
  }

  if (flags.version) {
    process.stdout.write(`${version}\n`);
    process.exit(0);
  }

  if (flags.help || subcommand === 'help') {
    process.stdout.write(USAGE + '\n');
    process.exit(0);
  }

  // Fire-and-forget version check — must not block the main command
  // `connect` comes from npx, which has just brought the newest.
  if (subcommand !== 'connect') require(path.join(__dirname, 'update-check.js')).scheduleUpdateCheck(flags);

  switch (subcommand) {
    case 'start':
      runStart(flags);
      break;

    case 'stop':
      runStop(flags);
      break;

    case 'init':
      runInit(flags);
      break;

    case 'connect':
      runConnect(flags);
      break;

    case 'update':
      runUpdate(flags);
      break;

    case 'reset-password':
      runResetPassword(flags);
      break;

    case 'doctor':
      runDoctor(flags);
      break;

    case null:
      // No subcommand — print help and exit cleanly
      process.stdout.write(USAGE + '\n');
      process.exit(0);
      break;

    default:
      process.stderr.write(`Error: unknown subcommand '${subcommand}'\n\n`);
      process.stderr.write(USAGE + '\n');
      process.exit(2);
  }
})();
