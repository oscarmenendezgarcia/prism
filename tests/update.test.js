'use strict';

/**
 * Tests for bin/update.js (`prism update`): installs from the installed
 * version's channel (`next` for a prerelease, `latest` otherwise) and never
 * downgrades.
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { run } = require('../bin/update.js');

function registryReturning(version, urls = []) {
  return async (url) => {
    urls.push(url);
    return { json: async () => ({ version }) };
  };
}

/**
 * A registry that answers per dist-tag, so a test can put one version on
 * `latest` and another on `next` — the shape of the world the moment 2.0.0-beta.1
 * is published and 1.7.1 is still the release.
 *
 * @param {{ latest?: string, next?: string }} tags
 * @param {string[]} [urls]
 */
function registryByTag(tags, urls = []) {
  return async (url) => {
    urls.push(url);
    const tag = url.split('/').pop();
    if (!tags[tag]) throw new Error(`the test registry has no ${tag}: ${url}`);
    return { json: async () => ({ version: tags[tag] }) };
  };
}

async function runUpdate(installedVersion, registryVersion, t) {
  return runUpdateWith({ installed: installedVersion, registry: registryVersion, t });
}

async function runUpdateWith({ installed, registry, runningServerPid = () => null, t }) {
  const out = [];
  t.mock.method(process.stdout, 'write', (msg) => { out.push(msg); return true; });
  t.mock.method(process.stderr, 'write', (msg) => { out.push(msg); return true; });
  const urls  = [];
  const fetchFn = typeof registry === 'function' ? registry : registryReturning(registry, urls);
  const spawns = [];
  const code = await run({
    _installedVersion: installed,
    _fetchFn:   fetchFn,
    _spawnSync: (cmd, args) => { spawns.push([cmd, ...args]); return { status: 0 }; },
    _isTTY:     false,
    _runningServerPid: runningServerPid,
    _exit:      (c) => c,
  });
  t.mock.restoreAll();
  return { code, out: out.join(''), urls, spawns };
}

describe('prism update', () => {
  test('a beta install updates from next', async (t) => {
    const { code, urls, spawns, out } = await runUpdate('2.0.0-beta.1', '2.0.0-beta.2', t);

    assert.equal(code, 0);
    assert.deepEqual(urls, ['https://registry.npmjs.org/prism-kanban/next']);
    assert.deepEqual(spawns, [['npm', 'install', '-g', 'prism-kanban@2.0.0-beta.2']]);
    assert.match(out, /v2\.0\.0-beta\.1 → v2\.0\.0-beta\.2/);
  });

  test('a release install updates from latest', async (t) => {
    const { urls, spawns } = await runUpdate('1.7.0', '1.7.1', t);

    assert.deepEqual(urls, ['https://registry.npmjs.org/prism-kanban/latest']);
    assert.deepEqual(spawns, [['npm', 'install', '-g', 'prism-kanban@1.7.1']]);
  });

  test('never installs a lower version', async (t) => {
    const { code, spawns, out } = await runUpdate('2.0.0-beta.2', '2.0.0-beta.1', t);

    assert.equal(code, 0);
    assert.deepEqual(spawns, []);
    assert.match(out, /already up to date \(v2\.0\.0-beta\.2\)/);
  });

  test('the same version installs nothing', async (t) => {
    const { spawns } = await runUpdate('2.0.0-beta.1', '2.0.0-beta.1', t);
    assert.deepEqual(spawns, []);
  });

  // The case the whole branch exists for: 1.7.1 is installed, 2.0.0-beta.1 is
  // published on `next`. Prism must not take anyone there — 2.0 starts on a
  // clean database — and must not pretend nothing is coming either.
  test('a 1.x install is not pushed onto the 2.0 beta, and is told of it', async (t) => {
    const urls = [];
    const { spawns, out } = await runUpdate(
      '1.7.1', registryByTag({ latest: '1.7.1', next: '2.0.0-beta.1' }, urls), t);

    assert.deepEqual(spawns, [], 'prism update never installs a prerelease over a release');
    assert.match(out, /already up to date \(v1\.7\.1\)/);
    assert.match(out, /v2\.0\.0-beta\.1 is on the next channel/);
    assert.match(out, /npm install -g prism-kanban@next/);
    assert.deepEqual(urls, [
      'https://registry.npmjs.org/prism-kanban/latest',
      'https://registry.npmjs.org/prism-kanban/next',
    ]);
  });

  test('a 1.x install with a 2.0 beta on next installs nothing even when confirmed', async (t) => {
    const { code, spawns, out } = await runUpdate(
      '1.7.1', registryByTag({ latest: '1.7.1', next: '2.0.0-beta.1' }), t);

    assert.equal(code, 0);
    assert.deepEqual(spawns, []);
    assert.doesNotMatch(out, /\[y\/N\]/, 'there is nothing to confirm');
  });

  test('a beta install is told when the release has gone past it', async (t) => {
    const { spawns, out } = await runUpdate(
      '2.0.0-beta.2', registryByTag({ latest: '2.0.0', next: '2.0.0-beta.2' }), t);

    assert.deepEqual(spawns, []);
    assert.match(out, /already up to date \(v2\.0\.0-beta\.2\)/);
    assert.match(out, /npm install -g prism-kanban@latest/);
  });

  test('a beta install only ever installs from next', async (t) => {
    const { spawns } = await runUpdate(
      '2.0.0-beta.1', registryByTag({ latest: '2.0.0', next: '2.0.0-beta.2' }), t);

    assert.deepEqual(spawns, [['npm', 'install', '-g', 'prism-kanban@2.0.0-beta.2']]);
  });

  test('a release install only ever installs from latest', async (t) => {
    const { spawns } = await runUpdate(
      '1.7.1', registryByTag({ latest: '1.7.2', next: '2.0.0-beta.1' }), t);

    assert.deepEqual(spawns, [['npm', 'install', '-g', 'prism-kanban@1.7.2']]);
  });

  // npm resolves a floating tag again at install time; the version compared
  // above is the one that must land on disk.
  test('installs the version it compared, not the tag it came from', async (t) => {
    const { spawns } = await runUpdate('1.7.1', '1.7.5', t);
    assert.equal(spawns[0][3], 'prism-kanban@1.7.5');
  });

  test('a 1.x install is not updated onto a prerelease mislabeled as latest', async (t) => {
    // `npm publish` without `--tag next` moves latest to a beta. The install base
    // of 1.7 must not be carried onto a 2.0 that starts on an empty database.
    const { code, spawns, out } = await runUpdate('1.7.1', '2.0.0-beta.1', t);

    assert.equal(code, 0);
    assert.deepEqual(spawns, []);
    assert.match(out, /already up to date \(v1\.7\.1\)/);
  });

  test('warns when a Prism server is running under the install', async (t) => {
    const { out, spawns } = await runUpdateWith({
      installed: '1.7.1', registry: '1.7.2', runningServerPid: () => 4242, t,
    });

    assert.equal(spawns.length, 1, 'it still updates');
    assert.match(out, /Prism is running \(pid 4242\)/);
    assert.match(out, /prism stop/);
  });

  test('says nothing about a server when none is running', async (t) => {
    const { out } = await runUpdateWith({
      installed: '1.7.1', registry: '1.7.2', runningServerPid: () => null, t,
    });

    assert.doesNotMatch(out, /is running|prism stop/);
  });

  test('an offline check for the other channel changes nothing', async (t) => {
    const { code, out } = await runUpdate('1.7.1', async (url) => {
      if (url.endsWith('/latest')) return { json: async () => ({ version: '1.7.1' }) };
      throw new Error('offline');
    }, t);

    assert.equal(code, 0);
    assert.match(out, /already up to date \(v1\.7\.1\)/);
    assert.doesNotMatch(out, /next channel|offline|Error/);
  });
});
