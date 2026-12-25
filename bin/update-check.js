'use strict';

/**
 * bin/update-check.js — Non-blocking version check module
 *
 * Compares the installed version of prism-kanban against the npm registry
 * and prints a notice to stderr if a newer version is available.
 *
 * The channel follows the installed version: a prerelease (2.0.0-beta.1) takes
 * the newest of the npm dist-tags `next` and `latest`, since a beta may be on
 * both, and any other version checks `latest`.
 *
 * Public API:
 *   scheduleUpdateCheck(flags)                 — fire-and-forget, never await
 *   distTagFor(version)                        — the channel: 'next' for a prerelease, else 'latest'
 *   fetchLatestVersion(timeoutMs?, fetchFn?, distTag?) — the version of one dist-tag
 *   fetchChannelVersion(version, timeoutMs?, fetchFn?) — the newest an install may take
 *   isNewer(installed, candidate)              — semver comparison, prerelease included
 *   getCachePath()                             — returns absolute path to cache file
 */

const fs   = require('fs');
const os   = require('os');
const path = require('path');

const { version: installedVersion } = require(path.join(__dirname, '..', 'package.json'));

// ---------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 h

/**
 * Returns the absolute path to the update cache file.
 * Respects PRISM_UPDATE_CACHE env var override (used in tests).
 */
function getCachePath() {
  if (process.env.PRISM_UPDATE_CACHE) {
    return process.env.PRISM_UPDATE_CACHE;
  }
  const base = process.env.XDG_DATA_HOME
    ? path.join(process.env.XDG_DATA_HOME, 'prism')
    : path.join(os.homedir(), '.local', 'share', 'prism');
  return path.join(base, 'update-cache.json');
}

/**
 * Read and parse the cache file. Returns null on any error.
 * @param {string} cachePath
 * @returns {{ checkedAt: number, latestVersion: string, distTag?: string } | null}
 */
function readCache(cachePath) {
  try {
    const raw = fs.readFileSync(cachePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Returns true if the cache exists, is younger than CACHE_TTL_MS and was
 * written for the same dist-tag (a beta install must not reuse `latest`).
 * @param {{ checkedAt: number, latestVersion: string, distTag?: string } | null} cache
 * @param {string} distTag
 */
function isCacheValid(cache, distTag) {
  if (!cache || typeof cache.checkedAt !== 'number' || typeof cache.latestVersion !== 'string') {
    return false;
  }
  if (cache.distTag !== distTag) return false;
  return (Date.now() - cache.checkedAt) < CACHE_TTL_MS;
}

/**
 * Write the cache file. Failures are silently ignored.
 * @param {string} cachePath
 * @param {string} latestVersion
 * @param {string} distTag
 */
function writeCache(cachePath, latestVersion, distTag) {
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const data = JSON.stringify({ checkedAt: Date.now(), latestVersion, distTag });
    fs.writeFileSync(cachePath, data, 'utf8');
  } catch {
    // Cache write failure is never fatal
  }
}

// ---------------------------------------------------------------------------
// Network
// ---------------------------------------------------------------------------

const NPM_REGISTRY_URL = 'https://registry.npmjs.org/prism-kanban';

/**
 * The npm dist-tag an installed version updates from: prereleases (any
 * version with a `-` suffix) follow `next`, releases follow `latest`.
 * @param {string} version
 * @returns {'next'|'latest'}
 */
function distTagFor(version) {
  return isPrerelease(version) ? 'next' : 'latest';
}

/**
 * @param {string} version
 * @returns {boolean} whether it carries a `-` prerelease suffix
 */
function isPrerelease(version) {
  return parseVersion(version).prerelease.length > 0;
}

/**
 * The one rule of the channels: a prerelease is only ever offered to someone
 * already on one. npm's `latest` is a pointer a person moves by hand, and while
 * 2.0 is in beta it points to a beta: whoever has a release stays on releases.
 * (1.7.1 runs its own code, and does offer whatever `latest` points to.)
 *
 * @param {string} installed
 * @param {'latest'|'next'} distTag - the channel the install updates from
 * @param {string} candidate
 * @returns {boolean}
 */
function offeredTo(installed, distTag, candidate) {
  if (!isNewer(installed, candidate)) return false;
  return distTag === 'next' || !isPrerelease(candidate);
}

/**
 * Fetch the version a dist-tag points to from the npm registry.
 * Rejects on timeout or network error.
 *
 * @param {number} [timeoutMs=2500]
 * @param {Function} [fetchFn=globalThis.fetch] — injectable for tests
 * @param {string} [distTag='latest']
 * @returns {Promise<string>} resolved semver string
 */
async function fetchLatestVersion(timeoutMs = 2500, fetchFn = globalThis.fetch, distTag = 'latest') {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
  });

  const fetchPromise = fetchFn(`${NPM_REGISTRY_URL}/${distTag}`, {
    headers: { Accept: 'application/json' },
  }).then(res => res.json()).then(json => {
    if (typeof json.version !== 'string') {
      throw new Error('unexpected registry response');
    }
    return json.version;
  });

  // Cleared so a finished check does not hold the process open until the timeout.
  return Promise.race([fetchPromise, timeoutPromise]).finally(() => clearTimeout(timer));
}

/**
 * The newest version on the channel of an install. A prerelease looks at `latest`
 * too: a beta published only there, or the release that ends the betas, would
 * otherwise never be announced to who has a beta. One tag that fails is ignored.
 *
 * @param {string} installed
 * @param {number} [timeoutMs]
 * @param {Function} [fetchFn]
 * @returns {Promise<string>}
 */
async function fetchChannelVersion(installed, timeoutMs, fetchFn) {
  const tags = isPrerelease(installed) ? ['next', 'latest'] : ['latest'];
  const results = await Promise.allSettled(tags.map(tag => fetchLatestVersion(timeoutMs, fetchFn, tag)));
  const versions = results.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (versions.length === 0) throw results[0].reason;
  return versions.reduce((a, b) => (isNewer(a, b) ? b : a));
}

// ---------------------------------------------------------------------------
// Version comparison
// ---------------------------------------------------------------------------

/**
 * Splits "2.0.0-beta.1+build" into numeric core [2, 0, 0] and prerelease
 * identifiers ['beta', '1']. Build metadata is ignored, as semver says.
 * @param {string} version
 */
function parseVersion(version) {
  const [main, ...rest] = String(version).replace(/\+.*$/, '').split('-');
  return {
    core:       main.split('.').map(Number),
    prerelease: rest.length > 0 ? rest.join('-').split('.') : [],
  };
}

/**
 * Semver precedence: negative when a < b, positive when a > b, 0 when equal.
 * A prerelease ranks below its release (2.0.0-beta.1 < 2.0.0); prerelease
 * identifiers compare numerically when both are numbers, numbers rank below
 * words, words compare in ASCII order, and a longer list wins a tie.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareVersions(a, b) {
  const va = parseVersion(a);
  const vb = parseVersion(b);

  for (let i = 0; i < 3; i++) {
    const diff = (va.core[i] || 0) - (vb.core[i] || 0);
    if (diff !== 0) return diff;
  }

  if (va.prerelease.length === 0 || vb.prerelease.length === 0) {
    return vb.prerelease.length - va.prerelease.length;
  }

  const length = Math.max(va.prerelease.length, vb.prerelease.length);
  for (let i = 0; i < length; i++) {
    const x = va.prerelease[i];
    const y = vb.prerelease[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const xNum = /^\d+$/.test(x);
    const yNum = /^\d+$/.test(y);
    if (xNum && yNum) return Number(x) - Number(y);
    if (xNum) return -1;
    if (yNum) return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/**
 * Returns true when `candidate` is strictly greater than `installed`.
 *
 * @param {string} installed
 * @param {string} candidate
 * @returns {boolean}
 */
function isNewer(installed, candidate) {
  return compareVersions(candidate, installed) > 0;
}

// ---------------------------------------------------------------------------
// Notice
// ---------------------------------------------------------------------------

/**
 * Print the update notice to stderr.
 * Exported for use in update.js if needed, but primarily used internally.
 *
 * @param {string} installed
 * @param {string} latest
 */
function printUpdateNotice(installed, latest) {
  process.stderr.write(
    `\n✦ Update available: v${installed} → v${latest}. Run: prism update\n`
  );
}

// ---------------------------------------------------------------------------
// Core check logic (internal, async)
// ---------------------------------------------------------------------------

/**
 * Perform the full check: read cache → fetch if stale → compare → print.
 * All errors are swallowed — this must never crash the CLI.
 *
 * @param {{ fetchFn?: Function, installedVersion?: string }} [opts]
 */
async function runUpdateCheck(opts = {}) {
  const cachePath = getCachePath();
  const fetchFn   = opts.fetchFn || globalThis.fetch;
  const installed = opts.installedVersion || installedVersion;
  const distTag   = distTagFor(installed);

  try {
    const cache = readCache(cachePath);

    let latestVersion;

    if (isCacheValid(cache, distTag)) {
      latestVersion = cache.latestVersion;
    } else {
      // Stale or missing — fetch from npm
      try {
        latestVersion = await fetchChannelVersion(installed, 2500, fetchFn);
        writeCache(cachePath, latestVersion, distTag);
      } catch {
        // Network timeout or offline — fail silently
        return;
      }
    }

    if (offeredTo(installed, distTag, latestVersion)) {
      printUpdateNotice(installed, latestVersion);
    }
  } catch {
    // Unexpected error — always fail silently in background check
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Fire-and-forget version check. Never await this.
 * The caller proceeds immediately; the check resolves on the next event loop tick.
 *
 * @param {{ noUpdateCheck?: boolean, silent?: boolean, _fetchFn?: Function }} [flags]
 */
function scheduleUpdateCheck(flags = {}) {
  if (flags.noUpdateCheck || flags.silent) return;
  // Intentionally not awaited
  runUpdateCheck({ fetchFn: flags._fetchFn });
}

module.exports = {
  scheduleUpdateCheck,
  distTagFor,
  fetchLatestVersion,
  fetchChannelVersion,
  isNewer,
  isPrerelease,
  offeredTo,
  getCachePath,
  // Exported for tests
  runUpdateCheck,
  compareVersions,
  isCacheValid,
  printUpdateNotice,
  writeCache,
  readCache,
};
