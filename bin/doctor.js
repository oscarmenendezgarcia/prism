#!/usr/bin/env node
'use strict';

/**
 * bin/doctor.js — `prism doctor` runner and output formatters.
 *
 * Without a connection it checks this machine as a server: every check in CHECKS. Given one
 * (--url or --token-file, or KANBAN_API_URL, PRISM_TOKEN or PRISM_TOKEN_FILE, what the MCP
 * server reads) it checks instead what an agent needs to reach that Prism, and nothing local:
 * the machine of an agent has no data directory. --data-dir is about this machine, so with it
 * the variables do not count. Then it formats the output as human-readable text (default) or
 * machine-readable JSON (--json).
 *
 * Exit codes:
 *   0 — no check failed (warnings do not count)
 *   1 — one or more checks failed (or uncaught internal error)
 *   2 — usage error (a flag without its value or that does not go with
 *       another, or a URL that is not one)
 */

const path = require('path');
const os   = require('os');

const { resolveDataDir } = require(path.join(__dirname, '..', 'src', 'utils', 'dataDir.js'));
const { CHECKS, checkNodeVersion } = require(path.join(__dirname, '..', 'src', 'utils', 'doctor', 'checks.js'));
const { checkConnection } = require(path.join(__dirname, '..', 'src', 'utils', 'doctor', 'connection.js'));
const { mcpApiUrl }       = require(path.join(__dirname, 'connect.js'));

const PACKAGE_ROOT = path.resolve(__dirname, '..');
const DEFAULT_SERVER_URL = 'http://localhost:3000';

// ---------------------------------------------------------------------------
// ANSI color helpers
// ---------------------------------------------------------------------------

const ANSI_GREEN  = '\x1b[32m';
const ANSI_YELLOW = '\x1b[33m';
const ANSI_RED    = '\x1b[31m';
const ANSI_RESET  = '\x1b[0m';

/**
 * Returns true when the process stdout is a real TTY and NO_COLOR is unset.
 * Called lazily so tests can override process.stdout.isTTY before invocation.
 */
function shouldColorize() {
  return Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
}

function green(str)  { return shouldColorize() ? `${ANSI_GREEN}${str}${ANSI_RESET}`  : str; }
function yellow(str) { return shouldColorize() ? `${ANSI_YELLOW}${str}${ANSI_RESET}` : str; }
function red(str)    { return shouldColorize() ? `${ANSI_RED}${str}${ANSI_RESET}`    : str; }

const STATUS_ICONS = { pass: () => green('✓'), warn: () => yellow('!'), fail: () => red('✗') };

// ---------------------------------------------------------------------------
// Text formatter
// ---------------------------------------------------------------------------

/** Text a server sent, such as the name of a space, could drive the terminal it is printed on. */
const printable = (text) => text.replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ');

// Width of the check name column (pad right so messages align)
const NAME_COL_WIDTH = 26;

/**
 * Format an array of check results as human-readable text.
 *
 * @param {{ name: string, status: 'pass'|'warn'|'fail', message: string }[]} results
 * @param {string} [title]
 * @returns {string}
 */
function formatText(results, title = 'environment check') {
  const lines = [`prism doctor — ${title}`, ''];

  for (const r of results) {
    const icon    = (STATUS_ICONS[r.status] || STATUS_ICONS.fail)();
    const padded  = r.name.padEnd(NAME_COL_WIDTH);
    lines.push(`  ${icon} ${padded} ${printable(r.message)}`);
  }

  const passed   = results.filter(r => r.status === 'pass').length;
  const warnings = results.filter(r => r.status === 'warn').length;
  const failed   = results.length - passed - warnings;

  const outcomes = [];
  if (warnings > 0) outcomes.push(`${warnings} warning${warnings === 1 ? '' : 's'}`);
  if (failed > 0)   outcomes.push(`${failed} failed`);

  lines.push('');
  if (outcomes.length === 0) {
    lines.push(`${passed}/${results.length} checks passed.`);
  } else {
    lines.push(`${passed}/${results.length} checks passed — ${outcomes.join(', ')}.`);
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// JSON formatter
// ---------------------------------------------------------------------------

/**
 * Serialize results to the documented JSON schema.
 *
 * @param {boolean} ok
 * @param {{ name: string, status: string, message: string, details?: object }[]} results
 * @param {'machine'|'connection'} [target] - What was checked.
 * @returns {string}
 */
function formatJson(ok, results, target = 'machine') {
  return JSON.stringify({ ok, target, checks: results });
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

/** The variables the MCP server reads its connection from. */
const CONNECTION_VARS = ['KANBAN_API_URL', 'PRISM_TOKEN', 'PRISM_TOKEN_FILE'];

/**
 * The connection to check, from the flags or from what the MCP server reads; null for none.
 * Each flag wins over its variable, and --token-file over PRISM_TOKEN too.
 *
 * @returns {Promise<{ apiUrl: string, credential: object, title: string } | null>}
 * @throws {Error} When a flag has no value or does not go with another, or the URL is not one.
 */
async function connectionFrom(flags, env) {
  const fromFlag = 'url' in flags;
  if ('tokenFile' in flags && !flags.tokenFile) throw new Error('--token-file needs the path of a file.');
  const asked = fromFlag || Boolean(flags.tokenFile);
  if (asked && flags.dataDir) throw new Error('--data-dir checks this machine, and --url or --token-file a connection: use one or the other.');
  const vars = CONNECTION_VARS.filter((name) => env[name]);
  if (!asked && (flags.dataDir || !vars.length)) return null;

  let apiUrl;
  try {
    apiUrl = mcpApiUrl(fromFlag ? flags.url : env.KANBAN_API_URL || DEFAULT_SERVER_URL);
  } catch {
    // Not quoted: a URL can carry a password.
    throw new Error(`${fromFlag ? '--url' : 'KANBAN_API_URL'} must be the server's http(s) URL, e.g. ${DEFAULT_SERVER_URL}`);
  }
  // The same reader as the MCP server's, an ES module.
  const { readAgentToken } = await import('../mcp/agent-token.js');
  const credential = readAgentToken(flags.tokenFile ? { PRISM_TOKEN_FILE: path.resolve(flags.tokenFile) } : env);
  // Nobody asked for it by name: say why this is not the check of this machine.
  const title = `connection of an agent${asked ? '' : ` (from ${vars.join(', ')}; for this machine, unset them or pass --data-dir)`}`;
  return { apiUrl, credential, title };
}

/** What this machine needs to run Prism. */
function checkThisMachine(flags) {
  const dataDir = flags.dataDir || resolveDataDir({
    env:         process.env,
    packageRoot: PACKAGE_ROOT,
    homedir:     os.homedir(),
  }).path;
  const ctx = { env: process.env, packageRoot: PACKAGE_ROOT, dataDir };
  return CHECKS.map(fn => fn(ctx));
}

/**
 * Run the checks and print results.
 *
 * @param {object}  flags
 * @param {boolean} [flags.json]      — machine-readable output
 * @param {string}  [flags.dataDir]   — explicit data directory override
 * @param {string}  [flags.url]       — the Prism an agent connects to
 * @param {string}  [flags.tokenFile] — the file with that agent's token
 */
async function run(flags = {}) {
  let connection;
  try {
    connection = await connectionFrom(flags, process.env);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(2);
  }

  try {
    const results = connection
      ? [checkNodeVersion({}), ...await checkConnection(connection)]
      : checkThisMachine(flags);
    const ok = results.every(r => r.status !== 'fail');

    // ── Format and output ─────────────────────────────────────────────────────
    if (flags.json) {
      process.stdout.write(formatJson(ok, results, connection ? 'connection' : 'machine') + '\n');
    } else {
      process.stdout.write(formatText(results, connection?.title) + '\n');
    }

    process.exit(ok ? 0 : 1);
  } catch (err) {
    process.stderr.write(`[doctor] FATAL: ${err.message}\n${err.stack}\n`);
    process.exit(1);
  }
}

module.exports = { run, formatText, formatJson };

// ---------------------------------------------------------------------------
// Direct invocation
// ---------------------------------------------------------------------------

if (require.main === module) {
  run({});
}
