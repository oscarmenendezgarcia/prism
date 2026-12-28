/**
 * Prism — how it asks GitHub: GET requests to its API and nothing else, so it never writes there,
 * and only to that address, whatever an issue says.
 *
 * Public repositories need no key, but GitHub answers 60 requests an hour without one, and one that
 * says «nothing changed» counts as any other. With a key there are 5000, and those are free.
 *
 * The key never leaves this file: no answer, error or log carries it.
 */

'use strict';

const API = 'https://api.github.com';
const TIMEOUT_MS = 10_000;
/** What GitHub asks to wait for when it wants fewer requests and does not say until when. */
const PAUSE_MS = 60_000;
const PAUSE_MAX_MS = 60 * 60_000;
const REDIRECTS = [301, 302, 307, 308];

/** The number of the last page of a list, from its Link header. 1 when it has no more. */
const lastPageOf = (link) => Number(/[?&]page=(\d+)[^>]*>;\s*rel="last"/.exec(link ?? '')?.[1] ?? 1);

/**
 * @param {{ key?: string, fetch?: typeof globalThis.fetch }} [options] - key: one that can read, for private repositories.
 */
function createGithub({ key = '', fetch = globalThis.fetch } = {}) {
  const secret = key.trim();
  // One that cannot go in a header would end, whole, in the error of whoever tries.
  const isUsable = /^[\x21-\x7e]*$/.test(secret);
  /** What is left of the hour, as GitHub last said. */
  let hour = null;
  let pausedUntil = 0;

  const ask = (url, etag) => fetch(url, {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'prism-kanban',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(secret && { Authorization: `Bearer ${secret}` }),
      ...(etag && { 'If-None-Match': etag }),
    },
  });

  function countHour(headers) {
    const [limit, remaining, reset] = ['limit', 'remaining', 'reset'].map((name) => Number(headers.get(`x-ratelimit-${name}`) ?? NaN));
    if ([limit, remaining, reset].every(Number.isFinite)) hour = { limit, remaining, resetsAt: reset * 1000 };
  }

  /** Whether GitHub refuses because of how many requests it got. If so, nothing is asked until it says. */
  function isOverLimit(res, message) {
    if (res.status !== 403 && res.status !== 429) return false;
    const wait = Number(res.headers.get('retry-after') ?? NaN);
    const isSpent = res.headers.get('x-ratelimit-remaining') === '0';
    if (res.status !== 429 && !isSpent && !Number.isFinite(wait) && !/rate limit/i.test(message)) return false;
    const now = Date.now();
    const until = Number.isFinite(wait) ? now + wait * 1000 : isSpent && hour ? hour.resetsAt : now + PAUSE_MS;
    pausedUntil = Math.min(Math.max(until, now + 1000), now + PAUSE_MAX_MS);
    return true;
  }

  const overLimit = () => ({ problem: { code: 'limit', until: new Date(pausedUntil).toISOString() } });

  /**
   * @param {string} path - Of the API, from its slash.
   * @param {string|null} [etag] - The version the caller has.
   * @returns {Promise<{ data: any, etag: string|null, lastPage: number }|{ isSame: true }|{ problem: { code: string, until?: string } }>}
   *   problem: `not-found` (or private, which GitHub does not tell apart), `no-access`, `key-refused`, `limit` or `unreachable`.
   */
  async function get(path, etag = null) {
    if (!isUsable) return { problem: { code: 'key-refused' } };
    if (Date.now() < pausedUntil) return overLimit();
    try {
      let res = await ask(`${API}${path}`, etag);
      // A repository that was renamed or moved: its new place, if it is in the API too.
      if (REDIRECTS.includes(res.status)) {
        const target = new URL(res.headers.get('location') ?? '', API);
        if (target.origin !== API) return { problem: { code: 'unreachable' } };
        res = await ask(target.href, etag);
      }
      countHour(res.headers);
      if (res.status === 304) return { isSame: true };
      const data = await res.json();
      if (res.ok) return { data, etag: res.headers.get('etag'), lastPage: lastPageOf(res.headers.get('link')) };
      if (isOverLimit(res, String(data?.message ?? ''))) return overLimit();
      const code = { 401: 'key-refused', 403: 'no-access', 404: 'not-found', 410: 'not-found' }[res.status] ?? 'unreachable';
      return { problem: { code } };
    } catch {
      return { problem: { code: 'unreachable' } };
    }
  }

  return {
    get,
    hasKey: secret !== '',
    /** Whether over half of the hour is left. The rest is for the issues that someone opens. */
    hasPlenty: () => Date.now() >= pausedUntil && (hour === null || Date.now() >= hour.resetsAt || hour.remaining > hour.limit / 2),
  };
}

/** With the key of whoever installs Prism, which is taken out of the environment: what Prism runs has no use for it. */
function githubFromEnv(env = process.env) {
  const { PRISM_GITHUB_TOKEN: key } = env;
  delete env.PRISM_GITHUB_TOKEN;
  return createGithub({ key });
}

module.exports = { createGithub, githubFromEnv };
