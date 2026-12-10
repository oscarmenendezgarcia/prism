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

async function runUpdate(installedVersion, registryVersion, t) {
  const out = [];
  t.mock.method(process.stdout, 'write', (msg) => { out.push(msg); return true; });
  t.mock.method(process.stderr, 'write', (msg) => { out.push(msg); return true; });
  const urls  = [];
  const spawns = [];
  const code = await run({
    _installedVersion: installedVersion,
    _fetchFn:   registryReturning(registryVersion, urls),
    _spawnSync: (cmd, args) => { spawns.push([cmd, ...args]); return { status: 0 }; },
    _isTTY:     false,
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
    assert.deepEqual(spawns, [['npm', 'install', '-g', 'prism-kanban@next']]);
    assert.match(out, /v2\.0\.0-beta\.1 → v2\.0\.0-beta\.2/);
  });

  test('a release install updates from latest', async (t) => {
    const { urls, spawns } = await runUpdate('1.7.0', '1.7.1', t);

    assert.deepEqual(urls, ['https://registry.npmjs.org/prism-kanban/latest']);
    assert.deepEqual(spawns, [['npm', 'install', '-g', 'prism-kanban@latest']]);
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
});
