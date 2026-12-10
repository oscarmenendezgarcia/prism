'use strict';

/**
 * bin/update.js — `prism update` subcommand handler
 *
 * Fetches the version of the installed channel's dist-tag from npm (`next`
 * for a prerelease such as 2.0.0-beta.1, `latest` otherwise), prompts for
 * confirmation (TTY), then installs exactly that version with
 * `npm install -g prism-kanban@<version>`. The version is the one that was
 * compared, not the tag: a tag may have moved between the check and the
 * install, and "never installs a lower version" is worth pinning for.
 * Stays on its channel — a release install is never carried onto a prerelease.
 *
 * Exit codes:
 *   0 — already up to date, updated successfully, or user cancelled
 *   1 — network error or npm install failure
 */

const path      = require('path');
const os        = require('os');
const readline  = require('readline');
const { spawnSync } = require('child_process');

const { distTagFor, fetchLatestVersion, isNewer, offeredTo } = require(path.join(__dirname, 'update-check.js'));
const { readPidFile, isPidAlive } = require(path.join(__dirname, 'stop.js'));
const { resolveDataDir } = require(path.join(__dirname, '..', 'src', 'utils', 'dataDir.js'));
const { version: installedVersion } = require(path.join(__dirname, '..', 'package.json'));

// ---------------------------------------------------------------------------
// Helpers (injectable for tests)
// ---------------------------------------------------------------------------

/**
 * Prompt the user for input via stdin.
 * Returns a Promise that resolves with the trimmed line.
 *
 * @param {string} question
 * @param {NodeJS.ReadableStream} [inputStream=process.stdin]
 * @returns {Promise<string>}
 */
function promptUser(question, inputStream = process.stdin) {
  return new Promise(resolve => {
    const rl = readline.createInterface({
      input:  inputStream,
      output: process.stdout,
      terminal: false,
    });

    rl.question(question, answer => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/**
 * When the installed channel has nothing newer, say what the other channel has.
 *
 * `prism update` never crosses channels: a release install is not pushed onto a
 * prerelease, and a beta is not pulled back to a release — 2.0 starts on a clean
 * database, so that step is a person's, taken by hand with npm. But answering
 * only "already up to date" while 2.0.0-beta.1 waits on `next` reads as "nothing
 * is coming", which is how an install base hears the opposite of the truth. So
 * the other version is named, with the command to ask for it, and not installed.
 *
 * @param {string} installed
 * @param {'latest'|'next'} distTag - the channel the install lives on
 * @param {Function} fetchFn
 */
async function mentionOtherChannel(installed, distTag, fetchFn) {
  const other = distTag === 'next' ? 'latest' : 'next';
  let version;
  try {
    version = await fetchLatestVersion(2500, fetchFn, other);
  } catch {
    return; // the pointer is a courtesy; the answer above already stands
  }
  if (!version || !isNewer(installed, version)) return;
  process.stdout.write(
    `v${version} is on the ${other} channel, for those who want it:\n` +
    `     npm install -g prism-kanban@${other}\n`
  );
}

/**
 * Is a Prism server running on this data directory? `npm install -g` replaces
 * better-sqlite3's native module under its feet, and afterwards the old code
 * keeps serving, so `prism --version` still shows what it replaced.
 *
 * @param {Function} [readPid]  - injectable (dataDir) => pid | null
 * @param {Function} [alive]    - injectable (pid) => boolean
 * @returns {number|null} the live pid, or null
 */
function runningServerPid(readPid = readPidFile, alive = isPidAlive) {
  try {
    const { path: dataDir } = resolveDataDir({
      env:         process.env,
      packageRoot: path.resolve(__dirname, '..'),
      homedir:     os.homedir(),
    });
    const pid = readPid(dataDir);
    return pid && alive(pid) ? pid : null;
  } catch {
    return null; // a missing pid file is the normal case, not an error to report
  }
}

// ---------------------------------------------------------------------------
// Main run function
// ---------------------------------------------------------------------------

/**
 * @param {{
 *   silent?:            boolean,
 *   _installedVersion?: string,
 *   _fetchFn?:          Function,
 *   _spawnSync?:        Function,
 *   _isTTY?:            boolean,
 *   _inputStream?:      NodeJS.ReadableStream,
 *   _exit?:             Function,
 * }} [flags]
 */
async function run(flags = {}) {
  const fetchFn    = flags._fetchFn    || globalThis.fetch;
  const spawnSyncFn = flags._spawnSync || spawnSync;
  const exitFn     = flags._exit       || (code => process.exit(code));
  const isTTY      = flags._isTTY !== undefined ? flags._isTTY : Boolean(process.stdout.isTTY);
  const inputStream = flags._inputStream || process.stdin;
  const installed   = flags._installedVersion || installedVersion;
  const distTag     = distTagFor(installed);

  // 1. Fetch the channel's version (longer timeout for interactive command)
  let latestVersion;
  try {
    latestVersion = await fetchLatestVersion(5000, fetchFn, distTag);
  } catch {
    process.stderr.write('Error: could not fetch the latest version from npm. Check your connection.\n');
    return exitFn(1);
  }

  // 2. Already up to date? (also when the tag points below the installed version,
  // or points at a prerelease this install has no business taking)
  if (!offeredTo(installed, distTag, latestVersion)) {
    process.stdout.write(`prism is already up to date (v${installed})\n`);
    await mentionOtherChannel(installed, distTag, fetchFn);
    return exitFn(0);
  }

  // 3. Prompt for confirmation
  process.stdout.write(`Update prism-kanban v${installed} → v${latestVersion}? [y/N] `);

  let answer;
  if (!isTTY) {
    // Non-TTY (CI) — auto-confirm
    process.stdout.write('y\n'); // echo for visibility in CI logs
    answer = 'y';
  } else {
    answer = await promptUser('', inputStream);
  }

  const confirmed = answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes';

  if (!confirmed) {
    process.stdout.write('Cancelled.\n');
    return exitFn(0);
  }

  // 4. Run npm install -g prism-kanban@<the version just compared>
  const running = (flags._runningServerPid || runningServerPid)();
  if (running) {
    process.stderr.write(
      `Note: Prism is running (pid ${running}). Stop it first, or the old code keeps\n` +
      `      serving after the install: prism stop && npm install -g prism-kanban@${latestVersion} && prism start\n`
    );
  }
  const result = spawnSyncFn('npm', ['install', '-g', `prism-kanban@${latestVersion}`], {
    stdio: 'inherit',
    shell: false,
  });

  if (result.status !== 0) {
    const code = result.status !== null ? result.status : 'unknown';
    process.stderr.write(`Error: npm install failed (exit code ${code})\n`);
    return exitFn(1);
  }

  // 5. Success
  process.stdout.write(`✓ Updated to v${latestVersion}\n`);
  return exitFn(0);
}

module.exports = { run };
