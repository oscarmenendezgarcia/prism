'use strict';

/**
 * GET /api/v1/artifacts/search: the documents of every space, as the library of one finds them.
 * What a token for some spaces finds is in tests/agent-claims.test.js, and the rule itself, with
 * the one of the library, in frontend/__tests__/utils/findArtifacts.test.ts.
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers/server');
const { addArtifact } = require('./helpers/artifacts');

describe('the search of documents', () => {
  let server;
  const spaces = {};
  const call = async (method, url, body) => {
    const res = await fetch(`http://127.0.0.1:${server.port}/api/v1${url}`, { method, ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    return { status: res.status, json: await res.json() };
  };
  const add = (space, name, { text = name, ...more } = {}) => {
    const added = addArtifact(server.store, { spaceId: spaces[space].id, name, bytes: Buffer.from(text), createdBy: 'Nina', ...more });
    assert.ok(added.artifact, JSON.stringify(added));
    return added.artifact;
  };
  const search = async (q, limit) => {
    const res = await call('GET', `/artifacts/search?${new URLSearchParams({ q, ...(limit && { limit }) })}`);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json.results;
  };
  const names = async (...args) => (await search(...args)).map(({ artifact }) => artifact.name);

  before(async () => {
    server = await startTestServer();
    for (const [name, key] of [['Bikes', 'BIKE'], ['Studio', 'PHO']]) spaces[name] = (await call('POST', '/spaces', { name, key })).json;
  });
  after(() => server.close());

  test('says what each is, of which space and of which issue', async () => {
    const task = (await call('POST', `/spaces/${spaces.Bikes.id}/tasks`, { title: 'Map of the routes', type: 'chore' })).json;
    const artifact = add('Bikes', 'routes.html', { taskId: task.id, as: 'result' });
    const expected = {
      artifact: {
        id: artifact.id, name: 'routes.html', createdBy: 'Nina', createdAt: artifact.createdAt,
        producer: { id: task.id, key: 'BIKE-1', title: 'Map of the routes', category: 'todo', statusId: 'todo' },
      },
      spaceId: spaces.Bikes.id,
      spaceName: 'Bikes',
    };
    for (const q of ['routes.html', 'map', 'bike-1', 'nina ROUTES']) assert.deepEqual(await search(q), [expected], q);
  });

  test('looks in every space, first those that have it in their name and then the newest', async () => {
    const task = (await call('POST', `/spaces/${spaces.Studio.id}/tasks`, { title: 'Rental report', type: 'chore' })).json;
    add('Studio', 'rental-report.html');
    add('Bikes', 'yearly-report.html');
    add('Studio', 'rental-2026.csv', { taskId: task.id, as: 'result' });
    assert.deepEqual(await names('report'), ['yearly-report.html', 'rental-report.html', 'rental-2026.csv']);
    assert.deepEqual(await names('report', 1), ['yearly-report.html'], 'the limit comes after the order');
  });

  test('has the last version of each document, by the name it has now', async () => {
    const draft = add('Bikes', 'draft-plan.md');
    add('Bikes', 'final-plan.md', { replaces: draft.id });
    assert.deepEqual(await names('plan'), ['final-plan.md']);
    assert.deepEqual(await names('draft'), []);
  });

  test('finds nothing with an accent on its own, rather than everything', async () => {
    add('Bikes', 'route.md');
    assert.deepEqual(await names('\u0301'), []);
  });

  test('refuses what the search of issues refuses', async () => {
    for (const [query, code] of [['', 'INVALID_QUERY'], ['q=%20', 'INVALID_QUERY'], [`q=${'a'.repeat(201)}`, 'INVALID_QUERY'], ['q=a&limit=51', 'INVALID_LIMIT'], ['q=a&limit=x', 'INVALID_LIMIT']]) {
      const res = await call('GET', `/artifacts/search?${query}`);
      assert.deepEqual([res.status, res.json.error.code], [400, code], query);
    }
    assert.equal((await call('POST', '/artifacts/search?q=a')).status, 405);
  });
});
