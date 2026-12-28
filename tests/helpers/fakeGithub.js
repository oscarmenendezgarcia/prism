'use strict';

/** A pull request as GitHub answers it, in every part Prism asks for. */
function pullRequest({ number = 7, checks = [], statuses = [], files = [], timeline = [], ...pull } = {}) {
  return {
    pull: {
      number, state: 'open', merged: false, draft: false, user: { login: 'nina' }, created_at: '2026-12-28T09:00:00Z', updated_at: '2026-12-28T09:00:00Z',
      head: { sha: 'aaa111', ref: 'feat/export' }, base: { ref: 'main' }, additions: 12, deletions: 3, changed_files: files.length, ...pull,
    },
    checks, statuses, files, timeline,
  };
}

const check = (name, conclusion = 'success', more = {}) => ({
  name, status: conclusion ? 'completed' : 'in_progress', conclusion, started_at: '2026-12-28T09:01:00Z', completed_at: conclusion && '2026-12-28T09:04:00Z', ...more,
});
const commit = (message, date) => ({ event: 'committed', message, committer: { date } });

/**
 * GitHub, without it: answers what `repos` says, counts what it is asked, and has the ETag of each answer.
 * `fail` answers everything while it is set: a function of the address, for a Response or an error to throw.
 */
function fakeGithub() {
  const github = { repos: {}, asked: [], remaining: 60, limit: 60, resetsAt: Date.now() + 3_600_000, fail: null };

  const headers = () => ({
    'x-ratelimit-limit': String(github.limit), 'x-ratelimit-remaining': String(github.remaining), 'x-ratelimit-reset': String(Math.round(github.resetsAt / 1000)),
  });
  github.answer = (status, body, more = {}) => new Response(status === 304 ? null : JSON.stringify(body), { status, headers: { ...headers(), ...more } });

  function bodyOf(path) {
    const [, repo, rest] = /^\/repos\/([^/]+\/[^/]+)(\/[^?]*)/.exec(path) ?? [];
    const [, kind, id, part = ''] = /^\/(pulls|issues|commits|actions)\/([^/]+)(.*)$/.exec(rest ?? '') ?? [];
    const known = github.repos[repo] ?? [];
    const found = kind === 'commits' ? known.find((pr) => pr.pull.head.sha === id) : known.find((pr) => String(pr.pull.number) === id);
    if (!found) return null;
    return {
      'pulls': found.pull, 'pulls/files': found.files, 'issues/timeline': found.timeline,
      'commits/check-runs': { check_runs: found.checks }, 'commits/status': { statuses: found.statuses },
    }[`${kind}${part}`];
  }

  github.fetch = async (url, options) => {
    const { pathname, search } = new URL(url);
    github.asked.push({ url, path: `${pathname}${search}`, ...options });
    if (github.fail) return github.fail(url, options);
    github.remaining -= 1;
    const body = bodyOf(pathname);
    if (!body) return github.answer(404, { message: 'Not Found' });
    const etag = `"${require('crypto').createHash('sha1').update(JSON.stringify(body)).digest('hex')}"`;
    return options.headers['If-None-Match'] === etag ? github.answer(304) : github.answer(200, body, { etag });
  };
  /** What it was asked since the last time this was called, by path. */
  github.takeAsked = () => github.asked.splice(0).map(({ path }) => path);
  return github;
}

module.exports = { check, commit, fakeGithub, pullRequest };
