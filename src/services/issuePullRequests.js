/**
 * Prism — the pull request of an issue: what GitHub says of it, kept here so that a board full of
 * them asks GitHub for almost nothing.
 *
 * Nothing runs on a timer: it is read when someone looks, if what is kept is old enough. Whoever
 * opens an issue gets all of it; a board only what its cards show, one at a time, and never with
 * the half of the hour's requests that is for the issues someone opens. What could not be read
 * stays as it was, and says so. It changes nothing of the issue: a merge does not move it.
 */

'use strict';

const { cardOf, detailOf, githubPullRequest, keepCheckRuns, keepEvents, keepFiles, keepPull, keepStatuses, keepWorkflowRuns } = require('../utils/githubPullRequest');

const MINUTE = 60_000;
/** How many things GitHub gives at once, at most. */
const PAGE = 100;
/** How old what is kept may be before it is asked for again: while its tests run, while it is open, and once it is over. */
const AGES_WITH_KEY = { running: MINUTE / 2, open: 2 * MINUTE, over: 60 * MINUTE };
const AGES = { running: 3 * MINUTE, open: 15 * MINUTE, over: 60 * MINUTE };
/** After GitHub did not answer. */
const RETRY_MS = MINUTE;
/** How often the board looks for something old. */
const SWEEP_MS = MINUTE / 2;
/** What goes wrong with one pull request and not with the rest. */
const OWN_PROBLEMS = ['not-found', 'no-access'];
/** A card says nothing of an open one that was last read before this: it may be another thing by now. */
const CARD_MAX_AGE_MS = 120 * MINUTE;

const isOver = (card) => card.status === 'merged' || card.status === 'closed';
const logError = (err) => console.error('[pull-requests]', err);

/** What a query on tasks (`t`) reads to say it on the card. */
const PULL_REQUEST_COLUMNS = 'pr.card AS pr_card, pr.read_at AS pr_read_at';
const PULL_REQUEST_JOIN = 'LEFT JOIN pull_requests pr ON pr.url = t.pr_url';

/** @returns {{ status: string, failing: number, files: number }|null} */
function pullRequestOf(row) {
  if (row.pr_card == null) return null;
  const card = JSON.parse(row.pr_card);
  return isOver(card) || Date.now() - Date.parse(row.pr_read_at) < CARD_MAX_AGE_MS ? card : null;
}

/** All of it can be read again: what no issue points to goes away. */
function addPullRequestSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pull_requests (
      url       TEXT PRIMARY KEY,
      card      TEXT,
      parts     TEXT,
      read_at   TEXT,
      tried_at  TEXT NOT NULL,
      problem   TEXT
    );
    DELETE FROM pull_requests WHERE url NOT IN (SELECT pr_url FROM tasks WHERE pr_url IS NOT NULL);
  `);
}

/**
 * @param {object} deps
 * @param {import('better-sqlite3').Database} deps.db
 * @param {ReturnType<import('./github').createGithub>|null} deps.github - Null to ask for nothing, as in tests.
 */
function createIssuePullRequests({ db, github }) {
  const ages = github?.hasKey ? AGES_WITH_KEY : AGES;
  const stmts = {
    get: db.prepare('SELECT * FROM pull_requests WHERE url = ?'),
    save: db.prepare(`
      INSERT INTO pull_requests (url, card, parts, read_at, tried_at, problem) VALUES (@url, @card, @parts, @readAt, @triedAt, @problem)
      ON CONFLICT(url) DO UPDATE SET card = excluded.card, parts = excluded.parts, read_at = excluded.read_at,
        tried_at = excluded.tried_at, problem = excluded.problem`),
    // Those of unfinished issues first. One already merged has nothing new for a card.
    onBoard: db.prepare(`
      SELECT t.pr_url FROM tasks t ${PULL_REQUEST_JOIN}
       WHERE t.space_id = ? AND t.pr_url IS NOT NULL AND (pr.card IS NULL OR json_extract(pr.card, '$.status') != 'merged')
       GROUP BY t.pr_url ORDER BY MIN(t.column = 'done'), pr.tried_at`).pluck(),
  };

  /** @returns {{ parts: object|null, card: object|null, readAt: string|null, triedAt: string, problem: object|null }|null} */
  function kept(url) {
    const row = stmts.get.get(url);
    return row ? {
      parts: JSON.parse(row.parts), card: JSON.parse(row.card), readAt: row.read_at, triedAt: row.tried_at, problem: JSON.parse(row.problem),
    } : null;
  }

  /** Whether what only the detail says is still to be read, for the first time or of its last commit. */
  const isPartial = (parts) => !parts || parts.groups?.of !== parts.pull.data.head;

  /** @param {boolean} isWhole - For whoever opened the issue, and not for a card. */
  function isDue(entry, isWhole) {
    if (!entry) return true;
    const { card, parts, problem } = entry;
    const age = Date.now() - Date.parse(entry.triedAt);
    if (problem) return age > (['limit', 'unreachable'].includes(problem.code) ? RETRY_MS : isWhole ? ages.open : ages.over);
    if (isWhole && isPartial(parts)) return true;
    return age > (isOver(card) ? ages.over : card.status === 'running' ? ages.running : ages.open);
  }

  /**
   * Ask for a part of it, and keep that in `parts`. One the key cannot read is kept as unknown.
   *
   * @param {object} parts
   * @param {{ name: string, path: string, keep: Function, of?: string, isCut?: boolean }} part - of: the commit, or
   *   the moment, it is of. isCut: whether there is more before this page.
   * @returns {Promise<{ code: string }|undefined>} What went wrong, if there is no point in going on.
   */
  async function readPart(parts, { name, path, keep, of, isCut = false }) {
    const had = parts[name]?.path === path ? parts[name] : null;
    const { problem, isSame, data, etag, lastPage } = await github.get(path, had?.etag);
    if (problem && (name === 'pull' || problem.code !== 'no-access')) return problem;
    try {
      // A full page does not change when the next one begins, so it is asked for whole again.
      const isFull = Array.isArray(data) && data.length >= PAGE;
      parts[name] = isSame ? { ...had, of } : { path, of, etag: isFull ? null : etag, lastPage, isCut: isCut || lastPage > 1, data: problem ? null : keep(data) };
      return undefined;
    } catch {
      // It answered something else.
      return { code: 'unreachable' };
    }
  }

  /** The commits whose checks the key cannot read: not asked for again until Prism starts, maybe with another key. */
  const refused = new Set();

  /** The tests of its last commit: what GitHub checks, and what other services say of it. */
  async function readChecks(parts, repo) {
    const of = parts.pull.data.head;
    const read = (name, path, keep) => readPart(parts, { name, path: `${repo}${path}`, keep, of });
    if (!refused.has(of)) {
      const problem = await read('checks', `/commits/${of}/check-runs?per_page=${PAGE}`, keepCheckRuns);
      if (problem) return problem;
      if (parts.checks.data === null) refused.add(of);
    }
    // GitHub does not let every kind of key read the checks of a private repository.
    return (refused.has(of) ? await read('workflows', `/actions/runs?head_sha=${of}&per_page=${PAGE}`, keepWorkflowRuns) : undefined)
      ?? read('statuses', `/commits/${of}/status?per_page=${PAGE}`, keepStatuses);
  }

  /** What happened to it. Of one with a lot, the end, which is on the last page. */
  async function readEvents(parts, issue) {
    const first = `${issue}/timeline?per_page=${PAGE}&page=1`;
    const read = (path) => readPart(parts, { name: 'events', path, keep: keepEvents, of: parts.pull.data.updatedAt, isCut: path !== first });
    const problem = await read(parts.events?.path ?? first);
    return problem ?? (parts.events.lastPage > 1 ? read(first.replace(/1$/, parts.events.lastPage)) : undefined);
  }

  /** Bring `parts` up to date, and stop at the first thing that goes wrong. */
  async function readParts(parts, { owner, repo: name, number }, isWhole) {
    const repo = `/repos/${owner}/${name}`;
    const problem = await readPart(parts, { name: 'pull', path: `${repo}/pulls/${number}`, keep: keepPull });
    if (problem) return problem;
    const { state, head, files, updatedAt } = parts.pull.data;
    if (state !== 'open' && !isWhole) return undefined;
    return await readChecks(parts, repo)
      ?? (parts.events?.of === updatedAt ? undefined : await readEvents(parts, `${repo}/issues/${number}`))
      ?? (isWhole && isPartial(parts)
        ? readPart(parts, { name: 'groups', path: `${repo}/pulls/${number}/files?per_page=${PAGE}`, keep: (list) => keepFiles(list, files), of: head })
        : undefined);
  }

  async function readNow(url, address, isWhole) {
    const before = kept(url);
    const parts = { ...before?.parts };
    const problem = await readParts(parts, address, isWhole);
    // Prism stopped meanwhile.
    if (!db.open) return problem;
    const triedAt = new Date().toISOString();
    stmts.save.run({
      url, triedAt, readAt: problem ? before?.readAt ?? null : triedAt, problem: problem ? JSON.stringify(problem) : null,
      ...(parts.pull ? { parts: JSON.stringify(parts), card: JSON.stringify(cardOf(parts)) } : { parts: null, card: null }),
    });
    return problem;
  }

  const reading = new Map();
  /** Read it, once for all who ask at the same time. */
  async function read(url, address, isWhole) {
    const now = reading.get(url);
    if (now) {
      const problem = await now.done;
      return problem || now.isWhole || !isWhole ? problem : read(url, address, true);
    }
    const done = readNow(url, address, isWhole).finally(() => reading.delete(url));
    reading.set(url, { done, isWhole });
    return done;
  }

  async function sweep(spaceId) {
    for (const url of stmts.onBoard.all(spaceId)) {
      const address = githubPullRequest(url);
      if (!address || !isDue(kept(url), false)) continue;
      if (!github.hasPlenty()) return;
      const problem = await read(url, address, false);
      if (!db.open || (problem && !OWN_PROBLEMS.includes(problem.code))) return;
    }
  }

  let isSweeping = false;
  const nextSweep = new Map();
  /** Someone looks at the board of a space: read again, without waiting for it, what its cards say and is old. */
  function keepFresh(spaceId) {
    if (!github || isSweeping || Date.now() < (nextSweep.get(spaceId) ?? 0)) return;
    nextSweep.set(spaceId, Date.now() + SWEEP_MS);
    isSweeping = true;
    sweep(spaceId).catch(logError).finally(() => { isSweeping = false; });
  }

  /**
   * The pull request of an issue, for its detail. What is known is answered at once, and what is
   * new the next time; only the first time is GitHub waited for.
   *
   * @param {{ prUrl: string }} task
   * @returns {Promise<object>} What detailOf says when it was ever read, with `readAt`, and the
   *   `problem` of the last time: a code of github.js, or `not-github`.
   */
  async function ofIssue({ prUrl: url }) {
    const address = githubPullRequest(url);
    if (!address) return { url, number: null, readAt: null, problem: { code: 'not-github' } };
    const before = kept(url);
    if (github && isDue(before, true)) {
      const done = read(url, address, true);
      if (isPartial(before?.parts)) await done;
      else done.catch(logError);
    }
    const { parts, readAt, problem } = kept(url) ?? { readAt: null, problem: { code: 'unreachable' } };
    return { url, number: address.number, ...(parts && detailOf(parts)), readAt, problem };
  }

  return { keepFresh, ofIssue };
}

module.exports = { PULL_REQUEST_COLUMNS, PULL_REQUEST_JOIN, addPullRequestSchema, createIssuePullRequests, pullRequestOf };
