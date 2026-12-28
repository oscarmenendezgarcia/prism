'use strict';

/**
 * The pull request of an issue: what Prism asks GitHub and when, what it keeps, what it says of it
 * on a card and in the detail, and what it does when GitHub does not answer.
 *
 * Run with: node --test tests/pull-requests.test.js
 */

const { describe, it, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createStore } = require('../src/services/store');
const { createGithub, githubFromEnv } = require('../src/services/github');
const { githubPullRequest } = require('../src/utils/githubPullRequest');
const { check, commit, fakeGithub, pullRequest } = require('./helpers/fakeGithub');
const { startTestServer } = require('./helpers/server');

const MINUTE = 60_000;
const URL_7 = 'https://github.com/acme/web/pull/7';
// Not written whole: what looks like a key is taken out of the files of some tools.
const KEY = ['github', 'pat', '11SECRET'].join('_');

describe('the address of a pull request', () => {
  it('is only of GitHub, and gives its names and its number', () => {
    assert.deepEqual(githubPullRequest('https://github.com/acme/my.web/pull/12/files?w=1#x'), { owner: 'acme', repo: 'my.web', number: 12 });
    assert.deepEqual(githubPullRequest('http://www.github.com/acme/web/pull/12'), { owner: 'acme', repo: 'web', number: 12 });
  });

  for (const url of [
    null, '', 'not an address', 'https://gitlab.com/acme/web/-/merge_requests/3', 'https://github.com.evil.test/acme/web/pull/1',
    'https://github.com@evil.test/acme/web/pull/1', 'https://evil.test/github.com/acme/web/pull/1', 'https://github.com/acme/web/issues/1',
    'https://github.com/acme/../pull/1', 'https://github.com/acme/%2e%2e/pull/1', 'https://github.com/acme/web%2Fx/pull/1', 'https://github.com/acme/web/pull/0',
    'https://github.com/acme/web/pull/1x', 'https://github.com/acme/web?/pull/1',
  ]) it(`is not «${url}»`, () => assert.equal(githubPullRequest(url), null));
});

describe('a pull request', () => {
  let github;
  let store;
  const open = (url = URL_7) => store.pullRequests.ofIssue({ prUrl: url });
  const later = (ms) => mock.timers.tick(ms);
  /** What is asked without waiting for it is over. */
  const settle = async () => { for (let i = 0; i < 200; i += 1) await Promise.resolve(); await new Promise((done) => { setImmediate(done); }); };
  const start = (options) => {
    github = fakeGithub();
    store = createStore(':memory:', { github: createGithub({ fetch: github.fetch, ...options }) });
  };

  beforeEach(() => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-28T10:00:00Z') });
    start();
  });
  afterEach(() => {
    store.close();
    mock.timers.reset();
  });

  const statusWith = async (parts) => {
    github.repos['acme/web'] = [pullRequest(parts)];
    return (await open()).status;
  };

  it('says how it is going, from its state, its tests and its reviews', async () => {
    const at = '2026-12-28T09:10:00Z';
    const review = (login, state) => ({ event: 'reviewed', user: { login }, state, submitted_at: at, body: '' });
    const cases = {
      ready: { checks: [check('Tests'), check('Deploy', 'skipped')] },
      running: { checks: [check('Tests'), check('Lint', null)] },
      failing: { checks: [check('Tests', 'failure'), check('Lint', null)] },
      open: { checks: [] },
      draft: { draft: true, checks: [check('Tests')] },
      changes: { checks: [check('Tests')], timeline: [review('leo', 'approved'), review('ana', 'changes_requested'), review('ana', 'commented')] },
      merged: { state: 'closed', merged: true, checks: [check('Tests', 'failure')] },
      closed: { state: 'closed' },
    };
    for (const [expected, parts] of Object.entries(cases)) {
      store.close();
      start();
      assert.equal(await statusWith(parts), expected);
    }
  });

  it('is ready again once whoever asked for changes approves it', async () => {
    const review = (state, at) => ({ event: 'reviewed', user: { login: 'ana' }, state, submitted_at: at, body: '' });
    assert.equal(await statusWith({ checks: [check('Tests')], timeline: [review('changes_requested', '2026-12-28T09:10:00Z'), review('approved', '2026-12-28T09:20:00Z')] }), 'ready');
  });

  it('counts what other services say of the commit, and only the last run of each test', async () => {
    assert.equal(await statusWith({
      checks: [check('Tests', 'failure', { started_at: '2026-12-28T09:01:00Z' }), check('Tests', 'success', { started_at: '2026-12-28T09:05:00Z' })],
      statuses: [{ context: 'ci/other', state: 'failure', updated_at: '2026-12-28T09:03:00Z' }],
    }), 'failing');
    assert.equal((await open()).failing, 1);
  });

  it('does not hide a test that failed behind another of the same name', async () => {
    const of = (suite, conclusion, startedAt) => check('test', conclusion, { check_suite: { id: suite }, started_at: startedAt });
    assert.equal(await statusWith({ checks: [of(1, 'failure', '2026-12-28T09:01:00Z'), of(2, 'success', '2026-12-28T09:05:00Z')] }), 'failing');
  });

  it('is not ready while there may be something it did not read', async () => {
    const pr = pullRequest({ checks: [check('Tests')] });
    github.repos['acme/web'] = [pr];
    const { fetch } = github;
    for (const part of ['/check-runs', '/timeline']) {
      store.close();
      store = createStore(':memory:', {
        github: createGithub({ fetch: async (url, options) => {
          const res = await fetch(url, options);
          if (url.includes(part)) res.headers.set('link', '<https://api.github.com/x?per_page=100&page=2>; rel="last"');
          return res;
        } }),
      });
      const { status, hasChecks } = await open();
      assert.deepEqual([status, hasChecks], ['open', part === '/timeline' ? true : null]);
    }
  });

  it('sees what comes after a full page, which does not change', async () => {
    const pr = pullRequest({ timeline: Array.from({ length: 100 }, (_, i) => commit(`c${i}`, '2026-12-28T09:01:00Z')) });
    github.repos['acme/web'] = [pr];
    await open();
    pr.pull.updated_at = '2026-12-28T10:10:00Z';
    github.takeAsked();
    later(20 * MINUTE);
    await open();
    await settle();
    assert.equal(github.asked.find(({ path }) => path.includes('/timeline')).headers['If-None-Match'], undefined);
  });

  it('tells its size by kind, and what happened, the last first', async () => {
    const file = (filename, additions, deletions = 0) => ({ filename, additions, deletions, patch: '@@' });
    github.repos['acme/web'] = [pullRequest({
      state: 'closed', merged: true, additions: 39, deletions: 5, checks: [check('Tests')],
      files: [file('src/export.js', 20, 4), file('tests/export.test.js', 12), file('web/Button.spec.tsx', 4), file('README.md', 2, 1), file('docs/x.png', 1)],
      timeline: [
        commit('first\n\nbody', '2026-12-28T08:59:00Z'), commit('second', '2026-12-28T09:02:00Z'),
        { event: 'commented', user: { login: 'leo' }, created_at: '2026-12-28T09:03:00Z', body: '<!-- bot -->\n\n<img src=x onerror=alert(1)> \u202eHi  there\nmore' },
        { event: 'labeled', actor: { login: 'leo' }, created_at: '2026-12-28T09:03:30Z' },
        { event: 'merged', actor: { login: 'nina' }, created_at: '2026-12-28T09:06:00Z' }, { event: 'closed', actor: { login: 'nina' }, created_at: '2026-12-28T09:06:00Z' },
      ],
    })];
    const { groups, activity, additions, deletions, files, branch, base, number } = await open();
    assert.deepEqual({ additions, deletions, files, branch, base, number }, { additions: 39, deletions: 5, files: 5, branch: 'feat/export', base: 'main', number: 7 });
    assert.deepEqual(groups, [
      { name: 'code', files: 1, additions: 20, deletions: 4 }, { name: 'tests', files: 2, additions: 16, deletions: 0 }, { name: 'docs', files: 2, additions: 3, deletions: 1 },
    ]);
    assert.deepEqual(activity.map((event) => event.kind), ['merged', 'checks', 'comment', 'commit', 'opened']);
    // As text, for whoever shows it to escape: what hides or turns letters around is gone.
    assert.equal(activity[2].text, '<img src=x onerror=alert(1)> Hi there');
    assert.equal(activity[3].text, 'second');
    assert.deepEqual(activity[4], { kind: 'opened', at: '2026-12-28T09:00:00Z', who: 'nina', commits: 1 });
  });

  it('gives no size by kind when GitHub does not list all its files', async () => {
    github.repos['acme/web'] = [pullRequest({ files: [{ filename: 'a.js', additions: 1, deletions: 0 }], changed_files: 340 })];
    const { groups, files } = await open();
    assert.deepEqual({ groups, files }, { groups: null, files: 340 });
  });

  it('is asked with GET to the API of GitHub and nowhere else, once for all who look', async () => {
    github.repos['acme/web'] = [pullRequest({ checks: [check('Tests')] })];
    await Promise.all([open(), open(), open()]);
    assert.equal(github.asked.length, 5);
    for (const { url, method, redirect, headers } of github.asked) {
      assert.ok(url.startsWith('https://api.github.com/repos/acme/web/'), url);
      assert.deepEqual({ method, redirect, key: headers.Authorization }, { method: 'GET', redirect: 'manual', key: undefined });
    }
  });

  it('follows a repository that was renamed, and never out of the API', async () => {
    github.fail = (url) => {
      if (url.includes('/repositories/9')) return github.answer(200, pullRequest({ state: 'closed' }).pull);
      return url.endsWith('/pulls/7') ? github.answer(301, {}, { location: 'https://api.github.com/repositories/9/pulls/7' }) : github.answer(500, {});
    };
    assert.equal((await open()).status, 'closed');
    github.asked.length = 0;
    github.fail = () => github.answer(302, {}, { location: 'https://evil.test/steal' });
    assert.equal((await open('https://github.com/acme/web/pull/8')).problem.code, 'unreachable');
    assert.deepEqual(github.asked.map(({ url }) => new URL(url).host), ['api.github.com']);
  });

  it('is not asked for again while what is kept is recent', async () => {
    github.repos['acme/web'] = [pullRequest({ checks: [check('Tests')] })];
    await open();
    github.takeAsked();
    later(14 * MINUTE);
    await open();
    assert.deepEqual(github.takeAsked(), []);
    later(2 * MINUTE);
    await open();
    await settle();
    // Nothing new: only what may have changed, by its ETag.
    assert.deepEqual(github.asked.map(({ path, headers }) => [path, Boolean(headers['If-None-Match'])]), [
      ['/repos/acme/web/pulls/7', true], ['/repos/acme/web/commits/aaa111/check-runs?per_page=100', true], ['/repos/acme/web/commits/aaa111/status?per_page=100', true],
    ]);
  });

  it('is asked for sooner while its tests run, and more often with a key', async () => {
    const readsAfter = async (ms) => { later(ms); github.takeAsked(); await open(); await settle(); return github.takeAsked().length > 0; };
    const running = () => { github.repos['acme/web'] = [pullRequest({ checks: [check('Tests', null)] })]; };
    running();
    await open();
    assert.deepEqual([await readsAfter(2 * MINUTE), await readsAfter(2 * MINUTE)], [false, true]);
    store.close();
    start({ key: KEY });
    running();
    await open();
    assert.equal(await readsAfter(MINUTE), true);
  });

  it('forgets the tests of the commit before when there is a new one', async () => {
    const pr = pullRequest({ checks: [check('Tests')] });
    github.repos['acme/web'] = [pr];
    assert.equal((await open()).status, 'ready');
    Object.assign(pr, { checks: [], pull: { ...pr.pull, head: { ...pr.pull.head, sha: 'bbb222' }, updated_at: '2026-12-28T10:10:00Z' } });
    later(20 * MINUTE);
    await open();
    await settle();
    const { status, hasChecks } = await open();
    assert.deepEqual({ status, hasChecks }, { status: 'open', hasChecks: false });
  });

  it('reads the end of a long one', async () => {
    const pr = pullRequest();
    github.fail = (url) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith('/timeline')) {
        return searchParams.get('page') === '1'
          ? github.answer(200, [commit('old', '2026-12-28T09:01:00Z')], { link: '<https://api.github.com/x?per_page=100&page=2>; rel="next", <https://api.github.com/x?per_page=100&page=3>; rel="last"' })
          : github.answer(200, [commit('new', '2026-12-28T09:50:00Z')], { link: '<https://api.github.com/x?per_page=100&page=1>; rel="first"' });
      }
      return github.answer(200, { '/pulls/7': pr.pull, '/files': [], '/status': { statuses: [] } }[/\/(?:pulls\/7|files|status)$/.exec(pathname)?.[0]] ?? { check_runs: [] });
    };
    assert.deepEqual((await open()).activity.map((event) => event.text ?? event.kind), ['new', 'opened']);
    assert.ok(github.takeAsked().some((path) => path.endsWith('page=3')));
  });

  describe('when GitHub does not say', () => {
    beforeEach(() => mock.method(console, 'error', () => {}));
    afterEach(() => mock.restoreAll());

    it('says why, and nothing of its state', async () => {
      assert.deepEqual(await open(), { url: URL_7, number: 7, readAt: null, problem: { code: 'not-found' } });
      github.fail = () => { throw new TypeError('fetch failed'); };
      assert.equal((await open('https://github.com/acme/web/pull/8')).problem.code, 'unreachable');
      github.fail = () => github.answer(502, {});
      assert.equal((await open('https://github.com/acme/web/pull/9')).problem.code, 'unreachable');
      for (const body of ['<html>', '{}']) {
        github.fail = () => new Response(body, { status: 200 });
        assert.equal((await open('https://github.com/acme/web/pull/10')).problem.code, 'unreachable');
        later(2 * MINUTE);
      }
      github.fail = () => github.answer(401, { message: 'Bad credentials' });
      assert.equal((await open('https://github.com/acme/web/pull/11')).problem.code, 'key-refused');
      assert.equal((await open('https://gitlab.com/acme/web/-/merge_requests/3')).problem.code, 'not-github');
    });

    it('keeps what it knew, with since when, and tries again a minute later', async () => {
      github.repos['acme/web'] = [pullRequest({ checks: [check('Tests')] })];
      const { readAt } = await open();
      github.fail = () => { throw new TypeError('fetch failed'); };
      later(16 * MINUTE);
      await open();
      await settle();
      const stale = await open();
      assert.deepEqual([stale.status, stale.readAt, stale.problem.code], ['ready', readAt, 'unreachable']);
      github.fail = null;
      later(MINUTE + 1);
      await open();
      await settle();
      assert.equal((await open()).problem, null);
    });

    it('asks nothing more once the limit is reached, until GitHub says', async () => {
      github.remaining = 0;
      github.resetsAt = Date.now() + 20 * MINUTE;
      github.fail = () => github.answer(403, { message: 'API rate limit exceeded for 1.2.3.4' });
      assert.deepEqual((await open()).problem, { code: 'limit', until: '2026-12-28T10:20:00.000Z' });
      github.takeAsked();
      later(5 * MINUTE);
      await open();
      await open('https://github.com/acme/web/pull/8');
      assert.deepEqual(github.takeAsked(), []);
      github.fail = null;
      github.repos['acme/web'] = [pullRequest()];
      later(16 * MINUTE);
      assert.equal((await open()).problem, null);
    });

    it('does not say that it has no tests when the key cannot read them', async () => {
      const pr = pullRequest();
      github.repos['acme/web'] = [pr];
      const { fetch } = github;
      store.close();
      store = createStore(':memory:', { github: createGithub({ key: KEY, fetch: (url, options) => (/check-runs|actions/.test(url) ? github.answer(403, { message: 'Resource not accessible by personal access token' }) : fetch(url, options)) }) });
      const { status, hasChecks, problem } = await open();
      assert.deepEqual({ status, hasChecks, problem }, { status: 'open', hasChecks: null, problem: null });
    });

    it('reads its workflows when the key cannot read its checks', async () => {
      const pr = pullRequest();
      github.repos['acme/web'] = [pr];
      const { fetch } = github;
      let refused = 0;
      const runs = [{ name: 'CI', status: 'completed', conclusion: 'success', run_started_at: '2026-12-28T09:01:00Z', updated_at: '2026-12-28T09:04:00Z' }];
      store.close();
      store = createStore(':memory:', {
        github: createGithub({ key: KEY, fetch: (url, options) => {
          if (url.includes('check-runs')) {
            refused += 1;
            return github.answer(403, { message: 'Resource not accessible by personal access token' });
          }
          return url.includes('/actions/runs?head_sha=aaa111') ? github.answer(200, { workflow_runs: runs }) : fetch(url, options);
        } }),
      });
      // Another service may have failed, and its checks are not among the workflows.
      const { status, hasChecks } = await open();
      assert.deepEqual([status, hasChecks], ['open', null]);
      for (const state of ['unknown', 'unstable', 'blocked']) {
        pr.pull.mergeable_state = state;
        later(3 * MINUTE);
        await open();
        await settle();
        assert.equal((await open()).status, 'open', state);
      }
      pr.pull.mergeable_state = 'clean';
      later(3 * MINUTE);
      await open();
      await settle();
      assert.equal((await open()).status, 'ready');
      // The checks of that commit are not asked for again.
      assert.equal(refused, 1);
    });
  });

  describe('the key', () => {
    it('goes only in the header, and never in an answer, an error or the log', async () => {
      const said = [];
      for (const level of ['log', 'warn', 'error']) mock.method(console, level, (...args) => said.push(...args.map((arg) => arg?.stack ?? JSON.stringify(arg))));
      store.close();
      start({ key: ` ${KEY}\n` });
      github.repos['acme/web'] = [pullRequest()];
      const good = await open();
      assert.equal(github.asked[0].headers.Authorization, `Bearer ${KEY}`);
      github.fail = (_url, { headers }) => { throw new TypeError(`invalid header ${headers.Authorization}`); };
      const bad = await open('https://github.com/acme/web/pull/8');
      store.close();
      start({ key: `${KEY}\nX-Other: 1` });
      const unusable = await open();
      mock.restoreAll();
      assert.equal(unusable.problem.code, 'key-refused');
      assert.deepEqual(github.asked, []);
      assert.ok(!JSON.stringify([good, bad, unusable, said]).includes(KEY));
    });

    it('is taken out of the environment, which what Prism runs would inherit', () => {
      const env = { PRISM_GITHUB_TOKEN: KEY, PATH: '/bin' };
      assert.equal(githubFromEnv(env).hasKey, true);
      assert.deepEqual(env, { PATH: '/bin' });
      assert.equal(githubFromEnv(env).hasKey, false);
    });
  });
});

describe('the pull request over the API', () => {
  let github;
  let server;
  let base;
  let space;
  const call = async (method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, etag: res.headers.get('etag'), data: await res.json() };
  };
  /** An issue handed in with this pull request. */
  async function delivered(prUrl) {
    const { data: { id } } = await call('POST', `/spaces/${space}/tasks`, { title: 'Export', type: 'feature' });
    await call('POST', `/spaces/${space}/tasks/${id}/claim`, { harness: 'codex' });
    const { data } = await call('POST', `/spaces/${space}/tasks/${id}/submit`, { harness: 'codex', prUrl, summary: 'Exports to CSV.' });
    assert.equal(data.prUrl, prUrl);
    return id;
  }
  const cards = async () => Object.values((await call('GET', `/spaces/${space}/board`)).data.columns).flatMap((column) => column.tasks);
  /** The board asks GitHub without making anyone wait. */
  async function cardOnceRead(id) {
    for (let i = 0; i < 100; i += 1) {
      const card = (await cards()).find((task) => task.id === id);
      if (card.pullRequest) return card;
      await new Promise((done) => { setTimeout(done, 20); });
    }
    throw new Error('The card never said how its pull request is');
  }

  before(async () => {
    github = fakeGithub();
    server = await startTestServer({ github: createGithub({ fetch: github.fetch }) });
    base = `http://127.0.0.1:${server.port}/api/v1`;
  });
  after(() => server.close());
  beforeEach(async () => {
    github.repos = {};
    github.asked.length = 0;
    github.remaining = 60;
    ({ data: { id: space } } = await call('POST', '/spaces', { name: `Space ${Math.random()}` }));
  });

  it('puts it on the card, asking only for what the card says', async () => {
    github.repos['acme/web'] = [pullRequest({ number: 21, checks: [check('Tests', 'failure')], files: [{ filename: 'a.js', additions: 1, deletions: 0 }] })];
    const id = await delivered('https://github.com/acme/web/pull/21');
    const expected = { status: 'failing', failing: 1, files: 1 };
    assert.deepEqual((await cardOnceRead(id)).pullRequest, expected);
    assert.ok(!github.takeAsked().some((path) => path.includes('/files')));
    assert.deepEqual((await call('GET', `/spaces/${space}/tasks/${id}`)).data.pullRequest, expected);
    assert.deepEqual((await call('GET', `/spaces/${space}/issues`)).data.tasks[0].pullRequest, expected);
  });

  it('does not move the issue when it is merged', async () => {
    github.repos['acme/web'] = [pullRequest({ number: 22, state: 'closed', merged: true })];
    const id = await delivered('https://github.com/acme/web/pull/22');
    const card = await cardOnceRead(id);
    assert.deepEqual([card.pullRequest.status, card.statusId], ['merged', 'in-review']);
    assert.equal((await call('GET', `/spaces/${space}/tasks/${id}/pull-request`)).data.status, 'merged');
    assert.equal((await call('GET', `/spaces/${space}/tasks/${id}`)).data.statusId, 'in-review');
  });

  it('answers what an issue has, with an ETag, and 404 without one', async () => {
    github.repos['acme/web'] = [pullRequest({ number: 23 })];
    const id = await delivered('https://github.com/acme/web/pull/23');
    const { data, etag } = await call('GET', `/spaces/${space}/tasks/${id}/pull-request`);
    assert.deepEqual([data.number, data.status, data.hasChecks, data.problem], [23, 'open', false, null]);
    const again = await fetch(`${base}/spaces/${space}/tasks/${id}/pull-request`, { headers: { 'If-None-Match': etag } });
    assert.equal(again.status, 304);
    const { data: other } = await call('POST', `/spaces/${space}/tasks`, { title: 'No PR', type: 'feature' });
    const none = await call('GET', `/spaces/${space}/tasks/${other.id}/pull-request`);
    assert.deepEqual([none.status, none.data.error.code], [404, 'NO_PULL_REQUEST']);
    assert.equal((await call('GET', `/spaces/${space}/tasks/nope/pull-request`)).status, 404);
  });

  it('says nothing on the card of one that could change and was read long ago', async () => {
    github.repos['acme/web'] = [pullRequest({ number: 24, checks: [check('Tests', null)] }), pullRequest({ number: 25, state: 'closed', merged: true, head: { sha: 'c', ref: 'x' } })];
    const [running, merged] = [await delivered('https://github.com/acme/web/pull/24'), await delivered('https://github.com/acme/web/pull/25')];
    await cardOnceRead(running);
    await cardOnceRead(merged);
    mock.timers.enable({ apis: ['Date'], now: Date.now() + 3 * 60 * MINUTE });
    const of = (id) => server.store.getTask(space, id).pullRequest?.status;
    assert.deepEqual([of(running), of(merged)], [undefined, 'merged']);
    mock.timers.reset();
  });

  // The last one: what is left of the hour is the same for the whole server.
  it('leaves half of the hour for the issues someone opens', async () => {
    github.repos['acme/web'] = Array.from({ length: 30 }, (_, i) => pullRequest({ number: 100 + i, head: { sha: `sha${i}`, ref: 'x' } }));
    github.remaining = 40;
    for (let i = 0; i < 6; i += 1) await delivered(`https://github.com/acme/web/pull/${100 + i}`);
    await cards();
    await new Promise((done) => { setTimeout(done, 150); });
    assert.ok(github.remaining <= 30 && github.remaining > 25, `${github.remaining} left`);
    const last = await delivered('https://github.com/acme/web/pull/120');
    assert.equal((await call('GET', `/spaces/${space}/tasks/${last}/pull-request`)).data.status, 'open');
  });
});
