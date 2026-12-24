'use strict';

/**
 * Issues where nothing has happened for some days: ?idleDays= and lastActivityAt. The clock is
 * the test's, and the server runs in the same process.
 */

const { test, describe, before, beforeEach, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers/server');
const { validSavedFilters } = require('../src/utils/issueFilters');

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse('2026-03-02T09:00:00.000Z');

describe('issues without activity', () => {
  let server;
  let space;
  const at = (days) => mock.timers.setTime(START + days * DAY);
  const iso = (days) => new Date(START + days * DAY).toISOString();

  async function call(method, path, body) {
    const res = await fetch(`http://127.0.0.1:${server.port}/api/v1/spaces${path}`, {
      method, ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const json = await res.json();
    assert.ok(res.ok, `${method} ${path}: ${JSON.stringify(json)}`);
    return json;
  }
  const create = (title, fields) => call('POST', `/${space}/tasks`, { title, type: 'chore', ...fields });
  const on = (issue, method, rest, body) => call(method, `/${space}/tasks/${issue.id}${rest}`, body);
  const get = (issue) => on(issue, 'GET', '');
  const idle = async (days) => (await call('GET', `/${space}/issues?idleDays=${days}&sort=key&dir=asc`)).tasks.map((t) => t.title);

  before(async () => {
    mock.timers.enable({ apis: ['Date'], now: START });
    server = await startTestServer();
  });
  beforeEach(async () => {
    at(0);
    space = (await call('POST', '', { name: `Idle ${process.hrtime.bigint()}` })).id;
  });
  after(async () => { await server.close(); mock.timers.reset(); });

  test('one counts from its last day, and only while it is open; an epic never does', async () => {
    const card = await create('Forgotten');
    await create('Plan', { type: 'epic' });
    const done = await create('Finished');
    await on(done, 'PUT', '/move', { to: 'done' });
    const review = await create('In review');
    await on(review, 'PUT', '/move', { to: 'in-review' });
    at(2.9);
    assert.deepEqual(await idle(3), []);
    at(3);
    assert.deepEqual(await idle(3), ['Forgotten', 'In review']);
    assert.equal((await get(card)).lastActivityAt, iso(0));
    // The board takes the same filter, and its cards say when.
    const { columns } = await call('GET', `/${space}/board?idleDays=3`);
    assert.deepEqual(Object.values(columns).flatMap((c) => c.tasks.map((t) => [t.title, t.lastActivityAt])), [['Forgotten', iso(0)], ['In review', iso(0)]]);
  });

  test('a change, a comment, a claim and what an agent says are activity', async () => {
    const agent = { harness: 'codex', label: 'laptop' };
    const acts = {
      'a change': (c) => on(c, 'PUT', '', { priority: 'high' }),
      'a move': (c) => on(c, 'PUT', '/move', { to: 'in-progress' }),
      'a dependency': async (c) => on(c, 'PUT', '', { dependsOn: [(await create('Other')).id] }),
      'a comment': (c) => on(c, 'POST', '/comments', { author: 'Pam', text: 'Any news?', type: 'note' }),
      'a claim': (c) => on(c, 'POST', '/claim', agent),
    };
    for (const [name, act] of Object.entries(acts)) {
      at(0);
      const card = await create(name);
      at(5);
      await act(card);
      assert.equal((await get(card)).lastActivityAt, iso(5), name);
    }
    at(0);
    const held = await create('Held');
    await on(held, 'POST', '/claim', agent);
    at(0.01);
    await on(held, 'POST', '/progress', { ...agent, text: 'Halfway' });
    assert.equal((await get(held)).lastActivityAt, iso(0.01));
    await on(held, 'POST', '/block', { ...agent, reason: 'Which key?' });
    // Waiting for a person for days is being idle: it is what the filter is for.
    at(4);
    assert.ok((await idle(3)).includes('Held'));
  });

  test('a change answers with the new date, not the one it had', async () => {
    const card = await create('Edited');
    at(5);
    assert.equal((await on(card, 'PUT', '', { priority: 'low' })).lastActivityAt, iso(5));
  });

  test('neither its place in the column nor what Prism does on its own is activity', async () => {
    const card = await create('Dropped by its agent');
    const other = await create('Other');
    await on(card, 'POST', '/claim', { harness: 'codex', label: 'laptop' });
    // Its claim ends now that someone looks, days after the agent went quiet.
    at(6);
    assert.deepEqual(await idle(5), ['Dropped by its agent', 'Other']);
    const released = await get(card);
    assert.equal(released.category, 'todo');
    assert.equal(released.lastActivityAt, iso(0));
    await on(other, 'PATCH', '/rank', { rank: 1 });
    assert.equal((await get(other)).lastActivityAt, iso(0));
  });

  test('says what is wrong with a number of days, also in a filter to save', async () => {
    for (const days of ['0', '-1', '1.5', '366', 'x']) {
      const res = await fetch(`http://127.0.0.1:${server.port}/api/v1/spaces/${space}/issues?idleDays=${days}`);
      assert.equal(res.status, 400, days);
    }
    assert.deepEqual(validSavedFilters({ idleDays: 7 }), { filters: { idleDays: 7 } });
    assert.ok(validSavedFilters({ idleDays: '7' }).error);
    assert.ok(validSavedFilters({ idleDays: 0 }).error);
  });
});
