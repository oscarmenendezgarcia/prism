'use strict';

/**
 * Tests for bin/update-check.js: the channel follows the installed version
 * (prerelease → the newest of `next` and `latest`, release → `latest`) and a lower version
 * is never offered.
 */

const { describe, test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const {
  distTagFor,
  fetchLatestVersion,
  compareVersions,
  isNewer,
  offeredTo,
  isCacheValid,
  runUpdateCheck,
} = require('../bin/update-check.js');

function registryReturning(version, urls = []) {
  return async (url) => {
    urls.push(url);
    return { json: async () => ({ version }) };
  };
}

describe('distTagFor', () => {
  test('a prerelease follows next, a release follows latest', () => {
    assert.equal(distTagFor('2.0.0-beta.1'), 'next');
    assert.equal(distTagFor('2.0.0-rc.0'), 'next');
    assert.equal(distTagFor('1.7.1'), 'latest');
    assert.equal(distTagFor('2.0.0'), 'latest');
  });
});

describe('compareVersions', () => {
  for (const [lower, higher] of [
    ['1.7.1',         '2.0.0-beta.1'],
    ['2.0.0-beta.1',  '2.0.0'],
    ['2.0.0-beta.2',  '2.0.0-beta.10'],
    ['2.0.0-alpha.9', '2.0.0-beta.1'],
    ['2.0.0-beta',    '2.0.0-beta.1'],
    ['2.0.0-1',       '2.0.0-beta'],
    ['1.9.9',         '1.10.0'],
  ]) {
    test(`${lower} < ${higher}`, () => {
      assert.ok(compareVersions(lower, higher) < 0);
      assert.ok(compareVersions(higher, lower) > 0);
    });
  }

  test('equal versions, and build metadata ignored', () => {
    assert.equal(compareVersions('2.0.0-beta.1', '2.0.0-beta.1'), 0);
    assert.equal(compareVersions('2.0.0+abc', '2.0.0'), 0);
  });
});

describe('isNewer', () => {
  test('a beta install is never offered 1.7', () => {
    assert.equal(isNewer('2.0.0-beta.1', '1.7.1'), false);
  });

  test('a newer beta, and the release, are offered to a beta install', () => {
    assert.equal(isNewer('2.0.0-beta.1', '2.0.0-beta.2'), true);
    assert.equal(isNewer('2.0.0-beta.1', '2.0.0'), true);
  });
});

describe('offeredTo', () => {
  test('a prerelease is offered to a beta install, never to a release one', () => {
    assert.equal(offeredTo('1.7.1', 'latest', '1.7.2'), true);
    assert.equal(offeredTo('1.7.1', 'latest', '2.0.0-beta.1'), false, 'npm latest is a pointer someone can move');
    assert.equal(offeredTo('2.0.0-beta.1', 'next', '2.0.0-beta.2'), true);
    assert.equal(offeredTo('2.0.0-beta.1', 'next', '2.0.0'), true);
  });

  test('nothing is offered that is not newer', () => {
    assert.equal(offeredTo('1.7.2', 'latest', '1.7.1'), false);
    assert.equal(offeredTo('2.0.0-beta.2', 'next', '2.0.0-beta.1'), false);
    assert.equal(offeredTo('1.7.1', 'latest', '1.7.1'), false);
  });
});

describe('fetchLatestVersion', () => {
  test('asks the registry for the given dist-tag', async () => {
    const urls = [];
    const version = await fetchLatestVersion(1000, registryReturning('2.0.0-beta.3', urls), 'next');
    assert.equal(version, '2.0.0-beta.3');
    assert.deepEqual(urls, ['https://registry.npmjs.org/prism-kanban/next']);
  });

  test('defaults to latest', async () => {
    const urls = [];
    await fetchLatestVersion(1000, registryReturning('1.7.1', urls));
    assert.deepEqual(urls, ['https://registry.npmjs.org/prism-kanban/latest']);
  });
});

describe('isCacheValid', () => {
  test('a fresh cache of another dist-tag is not valid', () => {
    const cache = { checkedAt: Date.now(), latestVersion: '1.7.1', distTag: 'latest' };
    assert.equal(isCacheValid(cache, 'latest'), true);
    assert.equal(isCacheValid(cache, 'next'), false);
    assert.equal(isCacheValid({ checkedAt: Date.now(), latestVersion: '1.7.1' }, 'latest'), false);
  });
});

describe('runUpdateCheck', () => {
  let dir, savedCache;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-update-check-'));
    savedCache = process.env.PRISM_UPDATE_CACHE;
    process.env.PRISM_UPDATE_CACHE = path.join(dir, 'update-cache.json');
  });

  afterEach(() => {
    if (savedCache === undefined) delete process.env.PRISM_UPDATE_CACHE;
    else process.env.PRISM_UPDATE_CACHE = savedCache;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a beta install checks next and latest, and announces a newer beta', async (t) => {
    const notices = [];
    t.mock.method(process.stderr, 'write', (msg) => { notices.push(msg); return true; });
    const urls = [];

    await runUpdateCheck({ installedVersion: '2.0.0-beta.1', fetchFn: registryReturning('2.0.0-beta.2', urls) });

    assert.deepEqual(urls, [
      'https://registry.npmjs.org/prism-kanban/next',
      'https://registry.npmjs.org/prism-kanban/latest',
    ]);
    assert.equal(notices.length, 1);
    assert.match(notices[0], /v2\.0\.0-beta\.1 → v2\.0\.0-beta\.2/);
  });

  test('a beta install ignores a cached latest of 1.7 and says nothing about it', async (t) => {
    const notices = [];
    t.mock.method(process.stderr, 'write', (msg) => { notices.push(msg); return true; });
    fs.writeFileSync(process.env.PRISM_UPDATE_CACHE,
      JSON.stringify({ checkedAt: Date.now(), latestVersion: '1.7.1', distTag: 'latest' }));
    const urls = [];

    await runUpdateCheck({ installedVersion: '2.0.0-beta.1', fetchFn: registryReturning('2.0.0-beta.1', urls) });

    assert.deepEqual(urls, [
      'https://registry.npmjs.org/prism-kanban/next',
      'https://registry.npmjs.org/prism-kanban/latest',
    ], 'the latest cache is not reused');
    assert.deepEqual(notices, []);
  });

  test('a release install is never offered a beta, though it is on latest', async (t) => {
    const notices = [];
    t.mock.method(process.stderr, 'write', (msg) => { notices.push(msg); return true; });
    const urls = [];

    await runUpdateCheck({ installedVersion: '1.7.1', fetchFn: registryReturning('2.0.0-beta.1', urls) });

    assert.deepEqual(urls, ['https://registry.npmjs.org/prism-kanban/latest']);
    assert.deepEqual(notices, [], 'a release stays on releases');
  });

  test('never announces a lower version', async (t) => {
    const notices = [];
    t.mock.method(process.stderr, 'write', (msg) => { notices.push(msg); return true; });

    await runUpdateCheck({ installedVersion: '2.0.0-beta.2', fetchFn: registryReturning('2.0.0-beta.1') });

    assert.deepEqual(notices, []);
  });
});
