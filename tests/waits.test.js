'use strict';

/**
 * Whom an issue waits for, on a server with real accounts: a review asked for on handing in, a
 * block that names someone or a process, and the one list where each finds what waits for them.
 * Run with: node --test tests/waits.test.js
 */

const { describe, test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs   = require('fs');
const os   = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const { startServer } = require('../server');
const { addArtifact } = require('./helpers/artifacts');

const PASSWORD = 'correct horse battery';

/** Ana is the admin; Iris and Hefesto work through agents, Bea in person; Carlos only looks. */
async function team() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-waits-'));
  const server = startServer({ port: 0, dataDir, silent: true });
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  async function send(method, url, body, headers) {
    const res = await fetch(`${base}${url}`, {
      method, headers: { ...headers, ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }),
    });
    return { status: res.status, json: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  }
  /** Who calls: `ok` gives the answer, and fails if it is not a good one. */
  const caller = (name, id, headers) => {
    const call = (method, url, body) => send(method, url, body, headers);
    const ok = async (method, url, body) => {
      const res = await call(method, url, body);
      assert.ok(res.status < 300, `${name}: ${method} ${url} → ${res.status} ${JSON.stringify(res.json)}`);
      return res.json;
    };
    return { name, id, call, ok, waiting: async () => (await ok('GET', '/waiting')).waiting };
  };

  const setupCode = fs.readFileSync(path.join(dataDir, 'setup-code'), 'utf8').trim();
  const setup = await send('POST', '/auth/setup', { name: 'Ana', email: 'ana@example.com', password: PASSWORD, setupCode });
  const ana = caller('Ana', setup.json.user.id, { Cookie: setup.cookie });
  const join = async (name, role = 'member') => {
    const invite = await ana.ok('POST', '/invites', { email: `${name.normalize('NFD').replace(/\W/g, '')}@example.com`, role });
    const res = await send('POST', `/auth/links/${invite.path.split('/').pop()}`, { name, password: PASSWORD });
    return caller(name, res.json.user.id, { Cookie: res.cookie });
  };
  const agentOf = async (person, options = {}) => {
    const { secret, id: tokenId } = await person.ok('POST', '/tokens', { kind: 'agent', harness: 'codex', ...options });
    return { ...caller(person.name, person.id, { Authorization: `Bearer ${secret}` }), revoke: () => person.ok('DELETE', `/tokens/${tokenId}`) };
  };
  const space = await ana.ok('POST', '/spaces', { name: 'Web', key: 'WEB' });
  const ops = await ana.ok('POST', '/spaces', { name: 'Ops', key: 'OPS' });
  const [iris, hefesto, bea, carlos] = [await join('Iris'), await join('Hefesto'), await join('Bea'), await join('Carlos', 'viewer')];

  const at = (issue, rest = '') => `/spaces/${issue.spaceId ?? space.id}/tasks/${issue.id}${rest}`;
  const issue = (title, fields) => ana.ok('POST', `/spaces/${space.id}/tasks`, { title, type: 'chore', ...fields });
  const see = (one) => ana.ok('GET', at(one));
  return {
    server, dataDir, ana, bea, carlos, join, agentOf, space, ops, at, issue, see,
    people: { iris, hefesto },
    iris: await agentOf(iris), hefesto: await agentOf(hefesto),
    /** An issue Iris has taken. */
    async taken(title) {
      const one = await issue(title);
      await this.iris.ok('POST', at(one, '/claim'), {});
      return one;
    },
    async inReview(title, reviewer = 'Hefesto') {
      const one = await this.taken(title);
      return this.iris.ok('POST', at(one, '/submit'), { summary: `${title}, ready`, reviewer });
    },
    history: async (one) => (await ana.ok('GET', at(one, '/history'))).history.map((h) => [h.actor, h.field, h.oldValue, h.newValue]),
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      server._store.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

describe('handing in for a review', () => {
  let t;
  before(async () => { t = await team(); });
  after(() => t.close());

  test('there and back: sent back with the reason, handed in again, approved', async () => {
    const card = await t.taken('Plan');
    const handed = await t.iris.ok('POST', t.at(card, '/submit'), { summary: 'Plan in plan.md', reviewer: 'Hefesto' });
    assert.equal(handed.statusId, 'in-review');
    assert.equal(handed.worker, null);
    assert.equal(handed.lastWorker.member.name, 'Iris', 'who did it is not lost');
    assert.equal(handed.assigned, 'Iris');
    assert.deepEqual([handed.waitingFor.kind, handed.waitingFor.member.name, handed.waitingFor.from.name, handed.waitingFor.text], ['review', 'Hefesto', 'Iris', 'Plan in plan.md']);

    const [found] = await t.hefesto.waiting();
    assert.deepEqual([found.key, found.spaceId, found.kind, found.from.name], [card.key, t.space.id, 'review', 'Iris']);
    assert.deepEqual(await t.iris.waiting(), []);

    assert.equal((await t.hefesto.call('POST', t.at(card, '/answer'), { approved: false })).json.error.message, 'text is required to send the work back: what has to change.');
    assert.equal((await t.hefesto.call('POST', t.at(card, '/answer'), { text: 'Fine' })).json.error.message, 'approved is required: true approves the work, false sends it back.');
    assert.equal((await t.hefesto.call('POST', t.at(card, '/answer'), { approved: 'yes' })).status, 400);
    assert.equal((await t.see(card)).statusId, 'in-review', 'none of those did anything');

    const back = await t.hefesto.ok('POST', t.at(card, '/answer'), { approved: false, text: 'The rollback is missing' });
    assert.equal(back.category, 'todo');
    assert.equal(back.assigned, 'Iris');
    assert.deepEqual(await t.hefesto.waiting(), []);
    const [returned] = await t.iris.waiting();
    assert.deepEqual([returned.kind, returned.from.name, returned.text], ['returned', 'Hefesto', 'The rollback is missing']);

    assert.equal((await t.iris.ok('POST', t.at(card, '/claim'), {})).waitingFor, undefined, 'on it again');
    await t.iris.ok('POST', t.at(card, '/submit'), { summary: 'With a rollback', reviewer: 'Hefesto' });
    const done = await t.hefesto.ok('POST', t.at(card, '/answer'), { approved: true, text: 'Signed' });
    assert.equal(done.category, 'done');
    assert.equal(done.waitingFor, undefined);
    assert.equal(done.lastWorker.member.name, 'Iris');
    assert.deepEqual(done.comments.map((c) => [c.author, c.text]), [['Iris', 'Plan in plan.md'], ['Hefesto', 'The rollback is missing'], ['Iris', 'With a rollback'], ['Hefesto', 'Signed']]);
    const history = await t.history(card);
    assert.ok(history.some(([who, what, whose, why]) => who === 'Hefesto' && what === 'returned' && whose === 'Codex · Iris' && why === 'The rollback is missing'));
    assert.ok(history.some(([who, what, whose]) => who === 'Hefesto' && what === 'approved' && whose === 'Codex · Iris'));
    assert.deepEqual([...await t.iris.waiting(), ...await t.hefesto.waiting()], []);
  });

  test('the page of what it made says so too, for whoever has to look at it there', async () => {
    const card = await t.taken('Clip');
    const { artifact } = addArtifact(t.server._store, { spaceId: t.space.id, name: 'clip.md', bytes: Buffer.from('# Clip'), createdBy: 'Iris', taskId: card.id, as: 'result' });
    const page = async () => (await t.hefesto.ok('GET', `/spaces/${t.space.id}/artifacts/${artifact.id}`)).producer;
    assert.equal((await page()).waitingFor, null);
    const handed = await t.iris.ok('POST', t.at(card, '/submit'), { summary: 'Watch it', reviewer: 'Hefesto' });
    assert.deepEqual((await page()).waitingFor, handed.waitingFor);
    await t.hefesto.ok('POST', t.at(card, '/answer'), { approved: true });
    assert.equal((await page()).waitingFor, null);
  });

  test('without a reviewer nothing changes: done, or in review with a pull request', async () => {
    const plain = await t.taken('Plain');
    assert.equal((await t.iris.ok('POST', t.at(plain, '/submit'), { summary: 'Done' })).category, 'done');
    const pr = await t.taken('With a PR');
    const handed = await t.iris.ok('POST', t.at(pr, '/submit'), { prUrl: 'https://github.com/a/b/pull/1' });
    assert.equal(handed.statusId, 'in-review');
    assert.equal(handed.waitingFor, undefined);
    assert.equal((await t.iris.ok('PUT', t.at(pr, '/move'), { to: 'done' })).task.category, 'done', 'its own agent still closes it once merged');
  });

  test('with a reviewer it still says what came out, and keeps the pull request', async () => {
    const card = await t.taken('Both');
    assert.equal((await t.iris.call('POST', t.at(card, '/submit'), { reviewer: 'Hefesto' })).status, 400);
    const handed = await t.iris.ok('POST', t.at(card, '/submit'), { reviewer: 'Hefesto', prUrl: 'https://github.com/a/b/pull/2' });
    assert.equal(handed.prUrl, 'https://github.com/a/b/pull/2');
    assert.equal(handed.waitingFor.kind, 'review');
  });

  test('a name nobody has is an error with the ones there are, and nothing is handed in', async () => {
    const card = await t.taken('Misspelt');
    for (const [reviewer, why] of [['Hefasto', "'Hefasto' is not on the team"], ['Carlos', 'Carlos cannot work on this space'], ['codex', "'codex' is not on the team"]]) {
      const res = await t.iris.call('POST', t.at(card, '/submit'), { summary: 'Ready', reviewer });
      assert.equal(res.status, 400);
      assert.equal(res.json.error.code, 'UNKNOWN_TEAMMATE');
      assert.equal(res.json.error.message, `${why}. Nothing was done. Use one of: Ana, Bea, Hefesto, Iris.`);
    }
    const same = await t.see(card);
    assert.equal(same.worker.member.name, 'Iris');
    assert.equal(same.comments, undefined);
    assert.equal((await t.iris.ok('POST', t.at(card, '/submit'), { summary: 'Ready', reviewer: ' hefesto ' })).waitingFor.member.name, 'Hefesto', 'case does not matter');
  });

  test('accents do not matter; agents that cannot see the space, and accounts turned off, do', async () => {
    const pigmalion = await t.join('Pigmalión');
    await t.agentOf(pigmalion, { spaceIds: [t.ops.id] });
    const card = await t.taken('For Pigmalión');
    const res = await t.iris.call('POST', t.at(card, '/submit'), { summary: 'Ready', reviewer: 'Pigmalion' });
    assert.match(res.json.error.message, /^Pigmalión cannot work on this space\. .* Use one of: Ana, Bea, Hefesto, Iris\.$/);
    await t.agentOf(pigmalion, { spaceIds: [t.space.id] });
    assert.equal((await t.iris.ok('POST', t.at(card, '/submit'), { summary: 'Ready', reviewer: 'Pigmalion' })).waitingFor.member.name, 'Pigmalión');
    await t.ana.ok('PATCH', `/users/${pigmalion.id}`, { active: false });
    const other = await t.taken('Too late');
    assert.equal((await t.iris.call('POST', t.at(other, '/submit'), { summary: 'Ready', reviewer: 'Pigmalión' })).status, 400);
    assert.equal((await t.ana.ok('POST', t.at(card, '/answer'), { approved: true })).category, 'done', 'an admin answers for who is gone');
  });

  test('only the reviewer or an admin approves, by answering or by moving it to done', async () => {
    const card = await t.inReview('Signed by one');
    for (const [who, status, code] of [[t.iris, 403, 'OWN_WORK'], [t.people.iris, 403, 'NOT_YOURS_TO_ANSWER'], [t.bea, 403, 'NOT_YOURS_TO_ANSWER'], [t.carlos, 403, 'FORBIDDEN']]) {
      const res = await who.call('POST', t.at(card, '/answer'), { approved: true });
      assert.deepEqual([res.status, res.json.error.code], [status, code], who.name);
    }
    for (const who of [t.iris, t.bea]) {
      const res = await who.call('PUT', t.at(card, '/move'), { to: 'done' });
      assert.deepEqual([res.status, res.json.error.code], [409, 'REVIEW_PENDING']);
    }
    const bulk = await t.bea.call('PATCH', `/spaces/${t.space.id}/tasks/bulk`, { ids: [card.id], changes: { statusId: 'done' } });
    assert.deepEqual([bulk.status, bulk.json.error.code], [409, 'REVIEW_PENDING']);
    assert.equal((await t.see(card)).statusId, 'in-review');

    await t.hefesto.ok('PUT', t.at(card, '/move'), { to: 'done' });
    assert.ok((await t.history(card)).some(([who, what]) => who === 'Hefesto' && what === 'approved'), 'moving it is approving it, and says so');
    const byAdmin = await t.inReview('Signed by the admin');
    await t.ana.ok('PATCH', `/spaces/${t.space.id}/tasks/bulk`, { ids: [byAdmin.id], changes: { statusId: 'done' } });
    assert.ok((await t.history(byAdmin)).some(([who, what, whose]) => who === 'Ana' && what === 'approved' && whose === 'Codex · Iris'));
    assert.ok(!(await t.hefesto.waiting()).some((w) => [card.key, byAdmin.key].includes(w.key)));
  });

  test('an agent never approves for its own member, who can do it in person, and the history shows it', async () => {
    const agent = await t.agentOf(t.ana);
    const card = await t.issue('Of my own agent');
    await agent.ok('POST', t.at(card, '/claim'), {});
    await agent.ok('POST', t.at(card, '/submit'), { summary: 'Ready', reviewer: 'Ana' });
    assert.deepEqual(await agent.waiting(), [], 'it is not told of what it cannot answer');
    assert.equal((await t.ana.waiting())[0].key, card.key);
    const res = await agent.call('POST', t.at(card, '/answer'), { approved: true });
    assert.deepEqual([res.status, res.json.error.message], [403, 'This is your own work: a person has to approve it.']);
    await t.ana.ok('POST', t.at(card, '/answer'), { approved: true });
    const approved = (await t.history(card)).find(([, what]) => what === 'approved');
    assert.deepEqual(approved, ['Ana', 'approved', 'Codex · Ana', null]);
  });

  test('in review nobody claims it, and taking it back ends the review and says so', async () => {
    const card = await t.inReview('Taken back');
    assert.equal((await t.hefesto.call('POST', t.at(card, '/claim'), {})).json.error.code, 'NOT_CLAIMABLE');
    await t.iris.ok('PUT', t.at(card, '/move'), { to: 'todo' });
    assert.equal((await t.see(card)).waitingFor, undefined);
    assert.ok((await t.history(card)).some(([who, what, whom]) => who === 'Iris' && what === 'review-dropped' && whom === 'Hefesto'));
    assert.ok(!(await t.hefesto.waiting()).some((w) => w.key === card.key));
    assert.equal((await t.hefesto.call('POST', t.at(card, '/answer'), { approved: true })).json.error.code, 'NOT_WAITING');
  });

  /** Iris has it in review for Hefesto, takes it back and claims it again. */
  async function takenBack(title) {
    const card = await t.inReview(title);
    await t.iris.ok('PUT', t.at(card, '/move'), { to: 'todo' });
    await t.iris.ok('POST', t.at(card, '/claim'), {});
    return card;
  }
  const reviewOf = ({ statusId, waitingFor }) => [statusId, waitingFor?.kind, waitingFor?.member.name, waitingFor?.from.name];
  const FOR_HEFESTO = ['in-review', 'review', 'Hefesto', 'Iris'];

  test('an agent that takes its work out of review and hands it in with no reviewer gives it back to the same one', async () => {
    const plain = await takenBack('Handed in again');
    assert.deepEqual(reviewOf(await t.iris.ok('POST', t.at(plain, '/submit'), { summary: 'Never mind the review' })), FOR_HEFESTO);
    assert.ok((await t.hefesto.waiting()).some((w) => w.key === plain.key && w.text === 'Never mind the review'));

    const pr = await takenBack('Again, with a PR');
    assert.deepEqual(reviewOf(await t.iris.ok('POST', t.at(pr, '/submit'), { prUrl: 'https://github.com/a/b/pull/5' })), FOR_HEFESTO);
    assert.equal((await t.iris.call('PUT', t.at(pr, '/move'), { to: 'done' })).json.error.code, 'REVIEW_PENDING', 'nor once merged');
    assert.equal((await t.hefesto.ok('POST', t.at(pr, '/answer'), { approved: true })).category, 'done');

    const back = await t.inReview('Sent back');
    await t.hefesto.ok('POST', t.at(back, '/answer'), { approved: false, text: 'Not yet' });
    await t.iris.ok('POST', t.at(back, '/claim'), {});
    assert.deepEqual(reviewOf(await t.iris.ok('POST', t.at(back, '/submit'), { summary: 'Fixed' })), FOR_HEFESTO);
  });

  test('only a person gives a review to someone else: an agent is told who the reviewer is, and nothing is done', async () => {
    const refused = async (who, card, reviewer) => {
      const said = async () => { const { statusId, waitingFor, comments, updatedAt } = await t.see(card); return { statusId, waitingFor, comments, updatedAt }; };
      const before = await said();
      const res = await who.call('POST', t.at(card, '/submit'), { summary: 'For someone else', reviewer });
      assert.deepEqual([res.status, res.json.error.code], [409, 'REVIEWER_KEPT']);
      assert.match(res.json.error.message, /^Hefesto is the reviewer of this issue, and only a person can change that\. Nothing was done\. Hand it in without a reviewer, and it goes to Hefesto; .* say who in the summary/);
      assert.deepEqual(await said(), before);
    };
    const waiting = await t.inReview('While it waits');
    await refused(t.iris, waiting, 'Bea');
    const back = await takenBack('Taken out of review');
    await refused(t.iris, back, 'Bea');
    await refused(t.iris, back, 'Iris');
    assert.deepEqual(reviewOf(await t.iris.ok('POST', t.at(back, '/submit'), { summary: 'Ready', reviewer: 'hefesto' })), FOR_HEFESTO, 'the same one may be named');
    const returned = await t.inReview('Returned');
    await t.hefesto.ok('POST', t.at(returned, '/answer'), { approved: false, text: 'No' });
    await t.iris.ok('POST', t.at(returned, '/claim'), {});
    await refused(t.iris, returned, 'Ana');

    // Iris in person, who asked through her agent.
    const given = await t.people.iris.ok('POST', t.at(waiting, '/submit'), { reviewer: 'Bea' });
    assert.deepEqual(reviewOf(given), ['in-review', 'review', 'Bea', 'Iris']);
    await t.iris.ok('PUT', t.at(waiting, '/move'), { to: 'todo' });
    await t.iris.ok('POST', t.at(waiting, '/claim'), {});
    assert.equal((await t.iris.ok('POST', t.at(waiting, '/submit'), { summary: 'Again' })).waitingFor.member.name, 'Bea', 'and from then on it is the one she chose');
  });

  test('an agent with the account of a person is an agent: it does not change who reviews its work, nor pass over its own person', async () => {
    const agent = await t.agentOf(t.ana);
    const card = await t.issue('For its own person');
    await agent.ok('POST', t.at(card, '/claim'), {});
    await agent.ok('POST', t.at(card, '/submit'), { summary: 'Ready', reviewer: 'Ana' });
    await agent.ok('PUT', t.at(card, '/move'), { to: 'todo' });
    await agent.ok('POST', t.at(card, '/claim'), {});
    assert.equal((await agent.call('POST', t.at(card, '/submit'), { summary: 'Ready', reviewer: 'Hefesto' })).json.error.code, 'REVIEWER_KEPT');
    assert.equal((await agent.call('PUT', t.at(card, '/move'), { to: 'done' })).json.error.code, 'REVIEW_PENDING');
    const again = await agent.ok('POST', t.at(card, '/submit'), { summary: 'Ready' });
    assert.deepEqual([again.statusId, again.waitingFor.member.name], ['in-review', 'Ana']);
  });

  test('nor does an agent move it to done, whatever it did with it before', async () => {
    const refused = async (who, card) => {
      const res = await who.call('PUT', t.at(card, '/move'), { to: 'done' });
      assert.deepEqual([res.status, res.json.error.code], [409, 'REVIEW_PENDING']);
      assert.match(res.json.error.message, /Hefesto has not approved it: hand it in, and it goes back to them\.$/);
    };
    const held = await takenBack('Straight to done');
    await refused(t.iris, held);
    await t.iris.ok('POST', t.at(held, '/block'), { reason: 'Which one?', waitsFor: 'Bea' });
    await refused(t.iris, held);
    await t.iris.ok('DELETE', t.at(held, '/claim'), {});
    await refused(t.iris, held);

    const between = await t.inReview('By the way of in progress');
    await t.iris.ok('PUT', t.at(between, '/move'), { to: 'in-progress' });
    await refused(t.iris, between);
    const bea = await t.agentOf(t.bea);
    await refused(bea, between);
    await t.ana.ok('PUT', t.at(between), { assigned: 'Bea' });
    await t.iris.ok('PUT', t.at(between, '/move'), { to: 'todo' });
    await bea.ok('POST', t.at(between, '/claim'), {});
    assert.deepEqual(reviewOf(await bea.ok('POST', t.at(between, '/submit'), { summary: 'By another agent' })), ['in-review', 'review', 'Hefesto', 'Bea']);
  });

  test('the agent of the reviewer finishes it, and a person moves it where they want', async () => {
    const card = await t.inReview('The reviewer does it');
    await t.iris.ok('PUT', t.at(card, '/move'), { to: 'todo' });
    await t.hefesto.ok('POST', t.at(card, '/claim'), {});
    assert.equal((await t.hefesto.ok('POST', t.at(card, '/submit'), { summary: 'I did it' })).category, 'done');

    const closed = await t.inReview('Closed by a person');
    await t.iris.ok('PUT', t.at(closed, '/move'), { to: 'todo' });
    assert.equal((await t.bea.ok('PUT', t.at(closed, '/move'), { to: 'done' })).task.category, 'done');

    const freed = await t.inReview('Out of review by a person');
    await t.bea.ok('PUT', t.at(freed, '/move'), { to: 'todo' });
    await t.iris.ok('POST', t.at(freed, '/claim'), {});
    assert.equal((await t.iris.ok('POST', t.at(freed, '/submit'), { summary: 'Ready' })).category, 'done', 'nobody has to review it any more');

    const approved = await t.inReview('Approved, and there is more');
    await t.hefesto.ok('POST', t.at(approved, '/answer'), { approved: true });
    await t.iris.ok('PUT', t.at(approved, '/move'), { to: 'todo' });
    await t.iris.ok('POST', t.at(approved, '/claim'), {});
    assert.equal((await t.iris.ok('POST', t.at(approved, '/submit'), { summary: 'More' })).category, 'done', 'that review was given');
  });

  test('a person asks for a review too, of their work or of what an agent delivered', async () => {
    const card = await t.issue('By hand');
    const asked = await t.bea.ok('POST', t.at(card, '/submit'), { reviewer: 'Hefesto', summary: 'Have a look' });
    assert.deepEqual([asked.statusId, asked.waitingFor.from.name, asked.waitingFor.text], ['in-review', 'Bea', 'Have a look']);
    await t.hefesto.ok('POST', t.at(card, '/answer'), { approved: false, text: 'Not yet' });
    assert.equal((await t.bea.waiting()).find((w) => w.key === card.key).kind, 'returned');

    const delivered = await t.taken('Delivered with a PR');
    await t.iris.ok('POST', t.at(delivered, '/submit'), { prUrl: 'https://github.com/a/b/pull/3' });
    const given = await t.ana.ok('POST', t.at(delivered, '/submit'), { reviewer: 'Bea' });
    assert.equal(given.waitingFor.from.name, 'Iris', 'it goes back to who did it');
    assert.equal((await t.ana.ok('POST', t.at(delivered, '/submit'), { reviewer: 'Hefesto' })).waitingFor.member.name, 'Hefesto', 'and can be given to another');

    const taken = await t.bea.call('POST', t.at(delivered, '/submit'), { reviewer: 'Bea' });
    assert.deepEqual([taken.status, taken.json.error.code], [403, 'NOT_YOURS_TO_ANSWER'], 'nobody takes the review of another to approve it');

    const held = await t.taken('Still at it');
    assert.equal((await t.ana.call('POST', t.at(held, '/submit'), { reviewer: 'Bea' })).json.error.code, 'CLAIMED');
    const epic = await t.issue('Epic', { type: 'epic' });
    assert.equal((await t.ana.call('POST', t.at(epic, '/submit'), { reviewer: 'Bea' })).json.error.code, 'NOT_REVIEWABLE');
    assert.equal((await t.bea.call('POST', t.at(held, '/submit'), { summary: 'x' })).status, 403, 'without a reviewer it is for agents, as before');
  });

  test('a status that becomes done approves what was in review there', async () => {
    const { statuses } = (await t.ana.ok('GET', '/spaces')).find((s) => s.id === t.space.id);
    const card = await t.inReview('In a status that changes');
    const as = (category) => t.ana.ok('PUT', `/spaces/${t.space.id}/statuses`, { statuses: statuses.map((s) => (s.id === 'in-review' ? { ...s, category } : s)) });
    await as('done');
    assert.equal((await t.see(card)).waitingFor, undefined);
    assert.ok((await t.history(card)).some(([who, what, whose]) => who === 'Ana' && what === 'approved' && whose === 'Codex · Iris'));
    await as('in-progress');
  });

  test('a space without a review status keeps it in progress, and nobody claims it meanwhile', async () => {
    const { statuses } = (await t.ana.ok('GET', '/spaces')).find((s) => s.id === t.ops.id);
    await t.ana.ok('PUT', `/spaces/${t.ops.id}/statuses`, { statuses: statuses.filter((s) => s.id !== 'in-review') });
    const card = { ...await t.ana.ok('POST', `/spaces/${t.ops.id}/tasks`, { title: 'Ops', type: 'chore' }), spaceId: t.ops.id };
    await t.iris.ok('POST', t.at(card, '/claim'), {});
    const handed = await t.iris.ok('POST', t.at(card, '/submit'), { summary: 'Ready', reviewer: 'Hefesto' });
    assert.deepEqual([handed.statusId, handed.waitingFor.kind], ['in-progress', 'review']);
    assert.equal((await t.hefesto.call('POST', t.at(card, '/claim'), {})).json.error.code, 'NOT_CLAIMABLE');
    assert.equal((await t.hefesto.ok('POST', t.at(card, '/answer'), { approved: true })).category, 'done');
  });
});

describe('waiting for an answer', () => {
  let t;
  before(async () => { t = await team(); });
  after(() => t.close());

  test('a block names who it waits for; the answer goes back to who asked', async () => {
    const card = await t.taken('Needs a sign-off');
    const blocked = await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Which port is free?', waitsFor: 'Hefesto' });
    assert.deepEqual([blocked.worker.state, blocked.worker.blockReason], ['blocked', 'Which port is free?'], 'as before');
    assert.deepEqual([blocked.waitingFor.kind, blocked.waitingFor.member.name], ['question', 'Hefesto']);
    assert.deepEqual((await t.hefesto.waiting()).map((w) => [w.key, w.kind, w.text]), [[card.key, 'question', 'Which port is free?']]);
    assert.deepEqual(await t.bea.waiting(), [], 'it is not for any person');

    assert.equal((await t.iris.call('POST', t.at(card, '/answer'), { text: 'Mine' })).json.error.code, 'OWN_WORK');
    assert.equal((await t.hefesto.call('POST', t.at(card, '/answer'), {})).json.error.message, 'text is required: your answer.');
    const answered = await t.hefesto.ok('POST', t.at(card, '/answer'), { text: '8901' });
    assert.equal(answered.worker.member.name, 'Iris', 'the agent that asked keeps it');
    assert.deepEqual((await t.iris.waiting()).map((w) => [w.kind, w.from.name, w.text]), [['answered', 'Hefesto', '8901']]);
    assert.deepEqual(await t.hefesto.waiting(), []);
    assert.match((await t.hefesto.call('POST', t.at(card, '/answer'), { text: 'Again' })).json.error.message, /now it is Codex · Iris's turn/);
    assert.ok((await t.history(card)).some((h) => h.join() === 'Hefesto,answered,Codex · Iris,8901'));

    const on = await t.iris.ok('POST', t.at(card, '/progress'), { text: 'Using 8901' });
    assert.deepEqual([on.worker.state, on.waitingFor], ['working', undefined]);
    assert.deepEqual(await t.iris.waiting(), []);
  });

  const said = (issue) => issue.comments.map((c) => [c.type, c.worker?.harnessLabel ?? null, c.author, c.text]);

  test('the question stays on the issue from when it is asked, and the answer under it', async () => {
    const card = await t.taken('Keeps the question');
    const reason = `Which colour? ${'x'.repeat(900)}`;
    const asked = await t.iris.ok('POST', t.at(card, '/block'), { reason, waitsFor: 'Bea' });
    const [question] = asked.comments;
    assert.deepEqual([said(asked), question.authorId, question.resolved], [[['question', 'Codex', 'Iris', reason]], t.iris.id, false]);
    assert.deepEqual([asked.waitingFor.text, asked.waitingFor.questionId, asked.waitingFor.question], [reason, question.id, undefined], 'whole where it is answered, and once');

    const answered = await t.bea.ok('POST', t.at(card, '/answer'), { text: 'Green' });
    assert.deepEqual(said(answered), [['question', 'Codex', 'Iris', reason], ['answer', null, 'Bea', 'Green']]);
    assert.deepEqual([answered.comments[0].resolved, answered.comments[0].createdAt, answered.comments[1].parentId], [true, question.createdAt, question.id]);
    const [{ text, question: whole }] = await t.iris.waiting();
    assert.deepEqual([whole, text], [reason, 'Green'], 'the agent gets both together');
    await t.iris.ok('POST', t.at(card, '/progress'), { text: 'Green it is' });
  });

  test('two questions, each with its answer; one asked over another stays open too', async () => {
    const card = await t.taken('Twice');
    for (const [reason, text] of [['First?', 'One'], ['Second?', 'Two']]) {
      await t.iris.ok('POST', t.at(card, '/block'), { reason });
      await t.bea.ok('POST', t.at(card, '/answer'), { text });
    }
    await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Third?' });
    const { comments, waitingFor } = await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Or rather?' });
    const byId = new Map(comments.map((c) => [c.id, c.text]));
    assert.deepEqual(comments.map((c) => [c.text, byId.get(c.parentId), c.resolved]),
      [['First?', undefined, true], ['One', 'First?', false], ['Second?', undefined, true], ['Two', 'Second?', false], ['Third?', undefined, false], ['Or rather?', undefined, false]]);
    assert.equal(waitingFor.text, 'Third?', 'what has waited longest');
    const freed = await t.ana.ok('DELETE', t.at(card, '/claim'), {});
    assert.ok(freed.comments.filter((c) => c.type === 'question').every((c) => c.resolved), 'nobody waits any more');
    assert.deepEqual(await t.bea.waiting(), []);
  });

  /** An issue where Iris asked each of these, as [question, who has to answer]. */
  async function asks(title, ...questions) {
    const card = await t.taken(title);
    for (const [reason, waitsFor] of questions) await t.iris.ok('POST', t.at(card, '/block'), { reason, waitsFor });
    return card;
  }
  const pending = async (card) => { const { waitingFor } = await t.see(card); return [waitingFor.kind, waitingFor.questions.filter((q) => !q.answer).map((q) => [q.text, q.member?.name ?? null])]; };

  test('several at once: each waits for whom it names, and the agent goes on with all the answers', async () => {
    const card = await asks('Several', ['Colour?', 'Bea'], ['Size?', 'Hefesto'], ['Paper?', 'Bea']);
    assert.deepEqual(await pending(card), ['question', [['Colour?', 'Bea'], ['Size?', 'Hefesto'], ['Paper?', 'Bea']]]);
    const forBea = await t.bea.waiting();
    assert.deepEqual(forBea.map((w) => [w.key, w.kind, w.text, w.member.name, w.questions]), [[card.key, 'question', 'Colour?', 'Bea', undefined], [card.key, 'question', 'Paper?', 'Bea', undefined]]);
    assert.deepEqual((await t.hefesto.waiting()).map((w) => w.text), ['Size?']);

    const which = await t.bea.call('POST', t.at(card, '/answer'), { text: 'Blue' });
    assert.deepEqual([which.status, which.json.error.code], [409, 'WHICH_QUESTION']);
    assert.ok(forBea.every((w) => which.json.error.message.includes(w.questionId)));
    const notHers = await t.bea.call('POST', t.at(card, '/answer'), { text: 'A4', questionId: (await t.hefesto.waiting())[0].questionId });
    assert.deepEqual([notHers.status, notHers.json.error.code], [403, 'NOT_YOURS_TO_ANSWER']);

    await t.bea.ok('POST', t.at(card, '/answer'), { text: 'Recycled', questionId: forBea[1].questionId });
    assert.deepEqual(await pending(card), ['question', [['Colour?', 'Bea'], ['Size?', 'Hefesto']]]);
    assert.equal((await t.bea.call('POST', t.at(card, '/answer'), { text: 'Again', questionId: forBea[1].questionId })).json.error.code, 'NOT_WAITING');
    await t.hefesto.ok('POST', t.at(card, '/answer'), { text: 'A4' });
    assert.deepEqual(await t.iris.waiting(), [], 'not yet');
    await t.bea.ok('POST', t.at(card, '/answer'), { text: 'Blue' });

    const [told] = await t.iris.waiting();
    assert.deepEqual([told.kind, told.questions.map((q) => [q.text, q.answer.text, q.answer.by])], ['answered', [['Colour?', 'Blue', 'Bea'], ['Size?', 'A4', 'Hefesto'], ['Paper?', 'Recycled', 'Bea']]]);
    const { comments } = await t.see(card);
    const byId = new Map(comments.map((c) => [c.id, c]));
    assert.deepEqual(comments.filter((c) => c.type === 'answer').map((c) => [byId.get(c.parentId).text, c.text]), [['Paper?', 'Recycled'], ['Size?', 'A4'], ['Colour?', 'Blue']]);
    assert.equal((await t.iris.ok('POST', t.at(card, '/progress'), { text: 'On it' })).waitingFor, undefined);
  });

  test('an answer it has not picked up is told with the next one; the same words again are one question', async () => {
    const card = await asks('One after the other', ['Colour?', 'Bea']);
    await t.bea.ok('POST', t.at(card, '/answer'), { text: 'Blue' });
    await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Size?', waitsFor: 'Bea' });
    await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Size?', waitsFor: 'Hefesto' });
    assert.deepEqual(await pending(card), ['question', [['Size?', 'Hefesto']]]);
    assert.equal((await t.see(card)).comments.filter((c) => c.type === 'question').length, 2);
    await t.hefesto.ok('POST', t.at(card, '/answer'), { text: 'A4' });
    assert.deepEqual((await t.iris.waiting())[0].questions.map((q) => q.answer.text), ['Blue', 'A4']);
    await t.iris.ok('POST', t.at(card, '/progress'), { text: 'On it' });
  });

  test('a process does not hide what someone has to answer', async () => {
    const card = await asks('Both', ['Colour?', 'Bea'], ['The build', 'process']);
    assert.deepEqual(await pending(card), ['question', [['Colour?', 'Bea']]]);
    await t.iris.ok('POST', t.at(card, '/progress'), { text: 'Never mind' });
    assert.deepEqual(await t.bea.waiting(), []);
    const other = await asks('The other way', ['The build', 'process'], ['Colour?', 'Bea']);
    assert.deepEqual(await pending(other), ['question', [['Colour?', 'Bea']]]);
    await t.iris.ok('POST', t.at(other, '/submit'), { summary: 'Blue, then' });
    assert.deepEqual(await t.bea.waiting(), []);
  });

  test('without an answer the question stays: the agent goes on or lets go, or a person frees or moves the issue', async () => {
    const ways = {
      'goes on': (card) => t.iris.ok('POST', t.at(card, '/progress'), { text: 'Never mind' }),
      'lets go': (card) => t.iris.ok('DELETE', t.at(card, '/claim'), {}),
      'is freed': (card) => t.ana.ok('DELETE', t.at(card, '/claim'), {}),
      'is moved': (card) => t.ana.ok('PUT', t.at(card, '/move'), { to: 'done' }),
    };
    for (const [way, end] of Object.entries(ways)) {
      const card = await t.taken(`Not answered: ${way}`);
      await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Which?', waitsFor: 'Hefesto' });
      await end(card);
      const seen = await t.see(card);
      assert.deepEqual([seen.waitingFor, seen.comments[0].type, seen.comments[0].text, seen.comments[0].resolved], [undefined, 'question', 'Which?', true], way);
    }
  });

  test('a question may bring the answers its agent proposes, to pick one or write another', async () => {
    const card = await t.taken('Which case?');
    const ask = (more) => t.iris.call('POST', t.at(card, '/block'), { reason: 'Which case?', waitsFor: 'Bea', ...more });
    for (const [options, why] of [['Dome', /list of up to 6/], [['Dome', ' '], /non-empty/], [Array(7).fill('Dome'), /up to 6/], [['x'.repeat(101)], /100 characters/]]) {
      const { status, json } = await ask({ options });
      assert.equal(status, 400);
      assert.match(json.error.message, why);
    }
    assert.match((await ask({ options: ['Dome'], waitsFor: 'process' })).json.error.message, /nobody answers a process/);
    assert.equal((await t.see(card)).worker.state, 'working', 'none of those asked');

    assert.equal((await ask({ options: [' Dome ', 'Rugged', 'Dome'] })).status, 200);
    assert.deepEqual((await t.see(card)).waitingFor.questions.map((q) => q.options), [['Dome', 'Rugged']]);
    assert.deepEqual((await t.bea.waiting()).map((w) => w.options), [['Dome', 'Rugged']]);
    await ask({});
    assert.deepEqual((await t.bea.waiting()).map((w) => w.options), [undefined], 'asked again, with those of now');
    await t.bea.ok('POST', t.at(card, '/answer'), { text: 'Neither: the thin one' });
    assert.equal((await t.iris.waiting())[0].text, 'Neither: the thin one');
    await t.iris.ok('DELETE', t.at(card, '/claim'), {});
  });

  test('without a name it waits for any person, not for agents', async () => {
    const card = await t.taken('For whoever');
    const blocked = await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Blue or green?' });
    assert.equal(blocked.waitingFor.member, null);
    assert.deepEqual((await t.bea.waiting()).map((w) => w.key), [card.key]);
    assert.deepEqual(await t.hefesto.waiting(), []);
    assert.equal((await t.hefesto.call('POST', t.at(card, '/answer'), { text: 'Blue' })).json.error.code, 'NOT_YOURS_TO_ANSWER');
    await t.bea.ok('POST', t.at(card, '/answer'), { text: 'Green' });
    assert.equal((await t.iris.waiting())[0].text, 'Green');
  });

  test('what waits for a process is in nobody\'s list; the next progress note ends it, and a person may answer', async () => {
    const card = await t.taken('Long tests');
    const blocked = await t.iris.ok('POST', t.at(card, '/block'), { reason: 'The tests to finish', waitsFor: ' Process ' });
    assert.deepEqual([blocked.worker.state, blocked.waitingFor.kind, blocked.waitingFor.member, blocked.waitingFor.text], ['blocked', 'process', null, 'The tests to finish']);
    for (const who of [t.ana, t.bea, t.hefesto]) assert.deepEqual(await who.waiting(), [], who.name);
    const filtered = async () => (await t.ana.ok('GET', `/spaces/${t.space.id}/issues?waiting=1`)).tasks.map((x) => x.key);
    assert.ok(!(await filtered()).includes(card.key), 'it waits for no answer');
    assert.ok((await t.history(card)).some((h) => h.join() === 'Iris,blocked,process,The tests to finish'));
    // An older Prism reads it as a question to any person: more than needed, never less.
    const db = new Database(path.join(t.dataDir, 'prism-2.db'), { readonly: true });
    assert.deepEqual(db.prepare('SELECT kind, member_id, member_name FROM task_waits WHERE task_id = ?').raw().get(card.id), ['question', null, 'process']);
    db.close();

    const on = await t.iris.ok('POST', t.at(card, '/progress'), { text: 'They passed' });
    assert.deepEqual([on.worker.state, on.waitingFor], ['working', undefined]);
    assert.deepEqual(said(on), [['note', 'Codex', 'Iris', 'They passed']], 'it is no question');

    await t.iris.ok('POST', t.at(card, '/block'), { reason: 'The deploy', waitsFor: 'process' });
    assert.equal((await t.hefesto.call('POST', t.at(card, '/answer'), { text: 'Done' })).json.error.code, 'NOT_YOURS_TO_ANSWER');
    await t.bea.ok('POST', t.at(card, '/answer'), { text: 'It ended' });
    assert.deepEqual((await t.iris.waiting()).filter((w) => w.key === card.key).map((w) => [w.kind, w.text, w.question]), [['answered', 'It ended', undefined]]);
    assert.deepEqual(said(await t.see(card)).at(-1), ['note', null, 'Bea', 'It ended']);

    await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Blue or green?' });
    assert.deepEqual([(await t.bea.waiting()).map((w) => w.key), await filtered()], [[card.key], [card.key]], 'a question after it is one');
    await t.bea.ok('POST', t.at(card, '/answer'), { text: 'Green' });
    assert.deepEqual(await filtered(), [], 'nor is an answered one, though its agent did not go on yet');
    await t.iris.ok('DELETE', t.at(card, '/claim'), {});
  });

  test('nobody can be called as a process', async () => {
    const invite = await t.ana.ok('POST', '/invites', { email: 'process@example.com', role: 'member' });
    const res = await t.ana.call('POST', `/auth/links/${invite.path.split('/').pop()}`, { name: 'Process', password: PASSWORD });
    assert.deepEqual([res.status, res.json.error.message], [400, 'That name is reserved. Choose another.']);
  });

  test('a wrong name does not block, and letting go ends the question', async () => {
    const card = await t.taken('Let go');
    assert.equal((await t.iris.call('POST', t.at(card, '/block'), { reason: 'Hm', waitsFor: 'Nobody' })).json.error.code, 'UNKNOWN_TEAMMATE');
    assert.equal((await t.see(card)).worker.state, 'working');
    await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Hm', waitsFor: 'Hefesto' });
    await t.ana.ok('DELETE', t.at(card, '/claim'), {});
    assert.equal((await t.see(card)).waitingFor, undefined);
    assert.deepEqual(await t.hefesto.waiting(), []);
  });

  test('the list only has the spaces a token sees, the longest wait first, and counts them all', async () => {
    const first = await t.inReview('First');
    const second = await t.inReview('Second');
    const { total, waiting } = await t.hefesto.ok('GET', '/waiting?limit=1');
    assert.deepEqual([total, waiting.map((w) => w.key)], [2, [first.key]]);
    assert.equal((await t.hefesto.call('GET', '/waiting?limit=0')).status, 400);
    const limited = await t.agentOf(t.people.hefesto, { spaceIds: [t.ops.id] });
    assert.deepEqual(await limited.ok('GET', '/waiting'), { total: 0, waiting: [] });
    await t.ana.ok('DELETE', t.at(second));
    assert.equal((await t.hefesto.ok('GET', '/waiting')).total, 1);
    assert.equal((await fetch(`http://127.0.0.1:${t.server.address().port}/api/v1/waiting`)).status, 401);
  });
});

describe('what waits does not come loose', () => {
  let t;
  const lease = process.env.PRISM_CLAIM_LEASE_MS;
  before(async () => { process.env.PRISM_CLAIM_LEASE_MS = '40'; t = await team(); });
  after(async () => {
    if (lease === undefined) delete process.env.PRISM_CLAIM_LEASE_MS; else process.env.PRISM_CLAIM_LEASE_MS = lease;
    await t.close();
  });

  test('past the lease, a review, a question, its answer and a wait for a process stay where they were', async () => {
    const review = await t.inReview('Review');
    const question = await t.taken('Question');
    await t.iris.ok('POST', t.at(question, '/block'), { reason: 'Which?', waitsFor: 'Hefesto' });
    const answered = await t.taken('Answered');
    await t.iris.ok('POST', t.at(answered, '/block'), { reason: 'Which?', waitsFor: 'Hefesto' });
    await t.hefesto.ok('POST', t.at(answered, '/answer'), { text: 'That one' });
    const running = await t.taken('Running');
    await t.iris.ok('POST', t.at(running, '/block'), { reason: 'The build', waitsFor: 'process' });
    await new Promise((resolve) => setTimeout(resolve, 120));
    await t.ana.ok('GET', `/spaces/${t.space.id}/board`);
    assert.deepEqual([(await t.see(review)).statusId, (await t.see(question)).statusId, (await t.see(answered)).statusId, (await t.see(running)).statusId],
      ['in-review', 'in-progress', 'in-progress', 'in-progress']);
    assert.deepEqual((await t.hefesto.waiting()).map((w) => w.kind), ['review', 'question']);
    assert.deepEqual((await t.iris.waiting()).map((w) => w.kind), ['answered']);
  });

  test('an agent that goes on and goes quiet leaves no question', async () => {
    const card = await t.taken('Went on and went quiet');
    await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Which?', waitsFor: 'Hefesto' });
    await t.iris.ok('POST', t.at(card, '/progress'), { text: 'Never mind' });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const seen = await t.see(card);
    assert.deepEqual([seen.category, seen.worker.state, seen.waitingFor], ['in-progress', 'quiet', undefined]);
  });

  test('what waits for someone by name is not idle; what was sent back to do or waits for a process is', async () => {
    const idle = async () => (await t.ana.ok('GET', `/spaces/${t.space.id}/issues?idleDays=3&sort=key&dir=asc`)).tasks.map((x) => x.title);
    const back = await t.inReview('Sent back');
    await t.hefesto.ok('POST', t.at(back, '/answer'), { approved: false, text: 'No' });
    const db = new Database(path.join(t.dataDir, 'prism-2.db'));
    db.exec("UPDATE tasks SET created_at = '2026-01-01T00:00:00.000Z'; UPDATE task_history SET created_at = '2026-01-01T00:00:00.000Z'; UPDATE comments SET created_at = '2026-01-01T00:00:00.000Z'");
    db.close();
    const found = await idle();
    assert.ok(found.includes('Sent back') && found.includes('Running'), found.join());
    assert.ok(!found.includes('Review') && !found.includes('Question'), found.join());
  });
});

describe('which agent it was', () => {
  let t; let nina; let hermes; let pi;
  const lease = process.env.PRISM_CLAIM_LEASE_MS;
  const setLease = (ms) => { if (ms === undefined) delete process.env.PRISM_CLAIM_LEASE_MS; else process.env.PRISM_CLAIM_LEASE_MS = ms; };
  before(async () => {
    t = await team();
    nina = await t.join('Nina');
    [hermes, pi] = [await t.agentOf(nina, { harness: 'hermes' }), await t.agentOf(nina, { harness: 'pi' })];
  });
  afterEach(() => setLease(lease));
  after(() => t.close());

  /** What waits for someone about one issue. */
  const about = async (who, card) => (await who.waiting()).filter((w) => w.id === card.id).map((w) => w.kind);
  const claimable = async (who) => (await who.ok('GET', `/spaces/${t.space.id}/issues?claimable=1`)).tasks.map((x) => x.id);
  async function handedIn(agent, title, reviewer = 'Bea') {
    const card = await t.issue(title);
    await agent.ok('POST', t.at(card, '/claim'), {});
    return agent.ok('POST', t.at(card, '/submit'), { summary: 'Ready', reviewer });
  }
  async function sentBack(agent, title) {
    const card = await handedIn(agent, title);
    return t.bea.ok('POST', t.at(card, '/answer'), { approved: false, text: 'Not yet' });
  }
  async function asked(agent, title, waitsFor = 'Bea') {
    const card = await t.issue(title);
    await agent.ok('POST', t.at(card, '/claim'), {});
    return agent.ok('POST', t.at(card, '/block'), { reason: 'Which one?', waitsFor });
  }
  const answer = (card, who = t.bea) => who.ok('POST', t.at(card, '/answer'), { text: 'That one' });

  test('whoever is asked is told which agent asks; a person asks as herself', async () => {
    const [review, question] = [await handedIn(hermes, 'Review'), await asked(pi, 'Question')];
    const byHand = await t.issue('By hand');
    await nina.ok('POST', t.at(byHand, '/submit'), { reviewer: 'Bea' });
    const found = await t.bea.waiting();
    const from = (card) => { const { name, agent } = found.find((w) => w.id === card.id).from; return [agent && agent.name, name]; };
    assert.deepEqual([from(review), from(question), from(byHand)], [['Hermes', 'Nina'], ['pi', 'Nina'], [null, 'Nina']]);
    for (const card of [review, byHand]) await t.bea.ok('POST', t.at(card, '/answer'), { approved: true });
    assert.ok((await t.history(review)).some((h) => h.join() === 'Bea,approved,Hermes · Nina,'));
    assert.ok((await t.history(byHand)).some((h) => h.join() === 'Bea,approved,Nina,'));
  });

  test('work sent back is only for the agent that did it: the others are not told, nor offered it, nor may take it', async () => {
    const card = await sentBack(hermes, 'Sent back');
    assert.equal(card.waitingFor.member.agent.turn, 'expected');
    assert.deepEqual([await about(hermes, card), await about(pi, card), await about(nina, card)], [['returned'], [], []]);
    assert.deepEqual([(await claimable(hermes)).includes(card.id), (await claimable(pi)).includes(card.id), (await claimable(t.hefesto)).includes(card.id)], [true, false, false]);
    for (const other of [pi, t.hefesto]) {
      const { status, json } = await other.call('POST', t.at(card, '/claim'), {});
      assert.deepEqual([status, json.error.code, json.error.message],
        [409, 'NOT_CLAIMABLE', 'This issue was sent back to Hermes · Nina, who has to fix it. A person can release it for others.']);
    }
    assert.ok((await t.history(card)).some((h) => h.join() === 'Bea,returned,Hermes · Nina,Not yet'));
    assert.equal((await hermes.ok('POST', t.at(card, '/claim'), {})).waitingFor, undefined);
  });

  test('no other agent gets around it by moving the issue or assigning it; the one that has it may, and so may a person', async () => {
    const card = await sentBack(hermes, 'Not to be got around');
    for (const other of [pi, t.hefesto]) {
      for (const [path, body] of [['/move', { to: 'in-progress' }], ['/move', { to: 'done' }], ['', { assigned: 'pi' }], ['', { assigned: '' }]]) {
        const { status, json } = await other.call('PUT', t.at(card, path), body);
        assert.deepEqual([status, json.error.code], [409, 'SENT_BACK'], `${path} ${JSON.stringify(body)}`);
      }
      assert.equal((await other.ok('PUT', t.at(card), { priority: 'high' })).priority, 'high', 'the rest it may change');
    }
    assert.equal((await t.see(card)).waitingFor.kind, 'returned');
    await hermes.ok('PUT', t.at(card, '/move'), { to: 'in-progress' });
    assert.equal((await t.see(card)).waitingFor, undefined);
    const other = await sentBack(hermes, 'Moved by a person');
    await nina.ok('PUT', t.at(other, '/move'), { to: 'in-progress' });
    assert.equal((await t.see(other)).waitingFor, undefined);
  });

  test('an answer is only for the agent that asked, and a person is not told of her own', async () => {
    const card = await asked(hermes, 'Asked to Bea');
    await answer(card);
    assert.deepEqual([await about(hermes, card), await about(pi, card), await about(nina, card)], [['answered'], [], []]);
    const own = await asked(hermes, 'Asked to its own member', 'Nina');
    assert.deepEqual((await nina.waiting()).filter((w) => w.id === own.id).map((w) => [w.kind, w.from.agent.name]), [['question', 'Hermes']]);
    await answer(own, nina);
    assert.deepEqual([await about(nina, own), await about(hermes, own)], [[], ['answered']]);
    assert.ok((await t.history(own)).some((h) => h.join() === 'Nina,answered,Hermes · Nina,That one'));
  });

  test('two from the same harness go by their names, and each gets only its own', async () => {
    const maya = await t.join('Maya');
    const [web, plain] = [await t.agentOf(maya, { label: 'Web shop' }), await t.agentOf(maya)];
    const cards = [await sentBack(web, 'Of web'), await sentBack(plain, 'Of the one without a name')];
    assert.deepEqual(cards.map((card) => card.waitingFor.member.agent.name), ['Web shop', 'Codex']);
    assert.deepEqual([(await web.waiting()).map((w) => w.id), (await plain.waiting()).map((w) => w.id)], [[cards[0].id], [cards[1].id]]);
    assert.equal((await plain.call('POST', t.at(cards[0], '/claim'), {})).json.error.code, 'NOT_CLAIMABLE');
  });

  test('with another key it is the same agent: nothing it had pending is lost', async () => {
    const old = await t.agentOf(nina, { harness: 'gemini', label: 'Night' });
    const [back, question, answered, picked] = [await sentBack(old, 'Back'), await asked(old, 'Q'), await asked(old, 'A'), await asked(old, 'Picked up')];
    await answer(answered);
    const renewed = await t.agentOf(nina, { harness: 'gemini', label: 'Night' });
    assert.equal((await renewed.ok('POST', t.at(picked, '/progress'), { text: 'On it' })).worker.state, 'working', 'before the old key is gone');
    assert.equal((await old.call('POST', t.at(picked, '/progress'), { text: 'Me too' })).json.error.code, 'CLAIMED', 'one at a time');
    await old.revoke();
    assert.deepEqual(await about(t.bea, question), ['question'], 'still asked');
    assert.deepEqual((await renewed.waiting()).map((w) => [w.id, w.kind]).sort(), [[back.id, 'returned'], [answered.id, 'answered']].sort());
    assert.equal((await renewed.ok('POST', t.at(answered, '/progress'), { text: 'Going on' })).worker.state, 'working');
    await answer(question);
    assert.deepEqual(await about(renewed, question), ['answered']);
    await renewed.ok('POST', t.at(back, '/claim'), {});
  });

  test('the key may go before the new one comes: what was sent back waits for it', async () => {
    const old = await t.agentOf(nina, { harness: 'cursor' });
    const card = await sentBack(old, 'Between keys');
    await old.revoke();
    const renewed = await t.agentOf(nina, { harness: 'cursor' });
    assert.deepEqual([await about(renewed, card), await about(pi, card)], [['returned'], []]);
  });

  test('late, its member is told; she can release it, and then it is for any agent', async () => {
    const [card, waiting] = [await sentBack(hermes, 'Late'), await asked(hermes, 'Late too')];
    await answer(waiting);
    setLease('20');
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal((await t.see(card)).waitingFor.member.agent.turn, 'late');
    assert.deepEqual([await about(nina, card), await about(nina, waiting), await about(hermes, card), await about(pi, card)], [['returned'], ['answered'], ['returned'], []]);
    assert.equal((await pi.call('POST', t.at(card, '/claim'), {})).json.error.code, 'NOT_CLAIMABLE', 'it is hers to give');
    assert.equal((await pi.call('DELETE', t.at(card, '/claim'), {})).json.error.code, 'NOT_CLAIMED', 'and not of another agent');
    const free = await nina.ok('DELETE', t.at(card, '/claim'), {});
    assert.deepEqual([free.category, free.waitingFor], ['todo', undefined]);
    assert.ok((await t.history(card)).some((h) => h.join() === 'Nina,released,Hermes · Nina,'));
    assert.ok((await claimable(pi)).includes(card.id));
    await pi.ok('POST', t.at(card, '/claim'), {});
  });

  test('an agent without a key left does not keep the work: it is for its member and all her agents', async () => {
    const gone = await t.agentOf(nina, { harness: 'opencode' });
    const card = await sentBack(gone, 'Its agent is gone');
    await gone.revoke();
    assert.equal((await t.see(card)).waitingFor.member.agent.turn, 'gone');
    assert.deepEqual([await about(nina, card), await about(pi, card)], [['returned'], ['returned']]);
    assert.ok((await claimable(t.hefesto)).includes(card.id));
    await pi.ok('POST', t.at(card, '/claim'), {});
    assert.deepEqual(await about(nina, card), []);
  });

  test('assigning it to someone else gives it to them', async () => {
    const card = await sentBack(hermes, 'For pi');
    await nina.ok('PUT', t.at(card), { assigned: 'Hermes' });
    assert.equal((await t.see(card)).waitingFor.kind, 'returned', 'to who had it, nothing changes');
    await nina.ok('PUT', t.at(card), { assigned: 'pi' });
    assert.equal((await t.see(card)).waitingFor, undefined);
    await pi.ok('POST', t.at(card, '/claim'), {});
  });

  test('a review a person asks for of what an agent delivered goes back to that agent', async () => {
    const card = await t.issue('With a PR');
    await hermes.ok('POST', t.at(card, '/claim'), {});
    await hermes.ok('POST', t.at(card, '/submit'), { prUrl: 'https://github.com/a/b/pull/4' });
    const given = await t.ana.ok('POST', t.at(card, '/submit'), { reviewer: 'Bea' });
    assert.equal(given.waitingFor.from.agent.name, 'Hermes');
    await t.bea.ok('POST', t.at(card, '/answer'), { approved: false, text: 'No' });
    assert.deepEqual([await about(hermes, card), await about(pi, card)], [['returned'], []]);
  });

  test('what does not say which agent it was, from before, is for the member and all her agents', async () => {
    const card = await sentBack(hermes, 'From before');
    const db = new Database(path.join(t.dataDir, 'prism-2.db'));
    db.prepare('UPDATE task_waits SET member_harness = NULL, from_harness = NULL WHERE task_id = ?').run(card.id);
    db.close();
    assert.deepEqual((await t.see(card)).waitingFor.member, { id: nina.id, name: 'Nina', agent: null });
    assert.deepEqual([await about(nina, card), await about(hermes, card), await about(pi, card)], [['returned'], ['returned'], ['returned']]);
    assert.equal((await nina.call('DELETE', t.at(card, '/claim'), {})).json.error.code, 'NOT_CLAIMED');
    await pi.ok('POST', t.at(card, '/claim'), {});
  });
});

describe('data from before', () => {
  test('the table of an older version gets its columns, and what waited goes on', async () => {
    const t = await team();
    const card = await t.inReview('Waiting since before');
    const file = path.join(t.dataDir, 'prism-2.db');
    const db = new Database(file);
    for (const column of ['member_harness', 'member_label', 'from_harness', 'from_label']) db.exec(`ALTER TABLE task_waits DROP COLUMN ${column}`);
    for (const start of [1, 2]) {
      require('../src/services/waits').addWaitsSchema(db);
      assert.deepEqual(db.prepare('SELECT task_id, from_name, from_harness FROM task_waits').raw().all(), [[card.id, 'Iris', null]], `start ${start}`);
    }
    db.close();
    await t.hefesto.ok('POST', t.at(card, '/answer'), { approved: true });
    assert.ok((await t.history(card)).some((h) => h.join() === 'Hefesto,approved,Iris,'));
    await t.close();
  });

  test('what an older version changed meanwhile leaves no wait behind', async () => {
    const t = await team();
    const [review, question, kept] = [await t.inReview('Review'), await t.taken('Question'), await t.inReview('Kept')];
    await t.iris.ok('POST', t.at(question, '/block'), { reason: 'Which?', waitsFor: 'Hefesto' });
    const db = new Database(path.join(t.dataDir, 'prism-2.db'));
    db.prepare("UPDATE tasks SET column = 'done', status_id = 'done' WHERE id = ?").run(review.id);
    db.prepare('DELETE FROM task_claims WHERE task_id = ?').run(question.id);
    require('../src/services/waits').addWaitsSchema(db);
    assert.deepEqual(db.prepare('SELECT task_id FROM task_waits').pluck().all(), [kept.id]);
    db.close();
    await t.close();
  });

  test('a review asked for before stays due, and what an older version closed owes none', async () => {
    const t = await team();
    const [asked, closed] = [await t.inReview('Asked for before'), await t.inReview('Closed by the older one')];
    const db = new Database(path.join(t.dataDir, 'prism-2.db'));
    db.exec("DELETE FROM task_due_reviews WHERE task_id = (SELECT id FROM tasks WHERE title = 'Asked for before')");
    db.prepare("UPDATE tasks SET column = 'done', status_id = 'done' WHERE id = ?").run(closed.id);
    for (const start of [1, 2]) {
      require('../src/services/waits').addWaitsSchema(db);
      assert.deepEqual(db.prepare('SELECT task_id, reviewer_name, from_id FROM task_due_reviews').raw().all(), [[asked.id, 'Hefesto', t.iris.id]], `start ${start}`);
    }
    db.close();
    await t.close();
  });

  test('a question open from before they were comments becomes one, whole and once; what is answered or a process does not', async () => {
    const t = await team();
    const reason = `Which key? ${'x'.repeat(900)}`;
    const [open, answered, running] = [await t.taken('Open'), await t.taken('Answered'), await t.taken('Running')];
    await t.iris.ok('POST', t.at(open, '/block'), { reason, waitsFor: 'Hefesto' });
    await t.iris.ok('POST', t.at(answered, '/block'), { reason: 'Which?', waitsFor: 'Hefesto' });
    await t.hefesto.ok('POST', t.at(answered, '/answer'), { text: 'That' });
    await t.iris.ok('POST', t.at(running, '/block'), { reason: 'The build', waitsFor: 'process' });
    const db = new Database(path.join(t.dataDir, 'prism-2.db'));
    db.exec("DELETE FROM comments; ALTER TABLE task_waits DROP COLUMN question_id");
    for (const start of [1, 2]) {
      require('../src/services/waits').addWaitsSchema(db);
      assert.deepEqual(db.prepare('SELECT task_id, text FROM comments').raw().all(), [[open.id, reason]], `start ${start}`);
    }
    db.close();
    const { comments: [question], waitingFor } = await t.see(open);
    assert.deepEqual([question.type, question.author, question.authorId, question.worker.harnessLabel, question.createdAt], ['question', 'Iris', t.iris.id, 'Codex', waitingFor.since]);
    assert.equal(waitingFor.text, reason);
    const after = await t.hefesto.ok('POST', t.at(open, '/answer'), { text: 'This one' });
    assert.equal(after.comments[1].parentId, question.id);
    await t.close();
  });

  test('a question that an older version answered or replaced meanwhile is over, and the one it asked is kept', async () => {
    const t = await team();
    const [answered, again, open] = [await t.taken('Answered there'), await t.taken('Asked again there'), await t.taken('Still open')];
    for (const card of [answered, again, open]) await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Which?', waitsFor: 'Hefesto' });
    const db = new Database(path.join(t.dataDir, 'prism-2.db'));
    db.prepare("UPDATE task_waits SET kind = 'answered', question_id = NULL WHERE task_id = ?").run(answered.id);
    db.prepare('UPDATE task_waits SET question_id = NULL WHERE task_id = ?').run(again.id);
    db.prepare("UPDATE task_claims SET block_reason = 'Or which?' WHERE task_id = ?").run(again.id);
    require('../src/services/waits').addWaitsSchema(db);
    db.close();
    const asked = async (card) => (await t.see(card)).comments.filter((c) => !c.resolved).map((c) => c.text);
    assert.deepEqual([await asked(answered), await asked(again), await asked(open)], [[], ['Or which?'], ['Which?']]);
    await t.close();
  });

  test('several questions through an older version, which knows of one at a time, and back', async () => {
    const t = await team();
    const ask = async (title) => {
      const card = await t.taken(title);
      for (const reason of ['One?', 'Two?']) await t.iris.ok('POST', t.at(card, '/block'), { reason, waitsFor: 'Hefesto' });
      return card;
    };
    const [same, answered, again, over] = [await ask('Untouched'), await ask('Answered there'), await ask('Asked again there'), await ask('Went on there')];
    const db = new Database(path.join(t.dataDir, 'prism-2.db'));
    const { questionId: gone } = (await t.see(again)).waitingFor;
    // What the older one does: it closes what is not the question of the wait, and answers or replaces that one.
    db.prepare("UPDATE comments SET resolved = 1 WHERE type = 'question' AND id NOT IN (SELECT question_id FROM task_waits WHERE kind = 'question')").run();
    db.prepare("UPDATE task_waits SET kind = 'answered', text = 'Yes' WHERE task_id = ?").run(answered.id);
    db.prepare("INSERT INTO comments (id, task_id, author, text, type, created_at, worker) SELECT 'new', task_id, author, 'Three?', type, created_at, worker FROM comments WHERE id = ?").run(gone);
    db.prepare("UPDATE task_waits SET question_id = 'new', text = 'Three?' WHERE task_id = ?").run(again.id);
    db.prepare('DELETE FROM task_waits WHERE task_id = ?').run(over.id);
    db.prepare("UPDATE task_claims SET state = 'working' WHERE task_id = ?").run(over.id);
    for (const start of [1, 2]) {
      require('../src/services/waits').addWaitsSchema(db);
      const open = db.prepare('SELECT c.text FROM task_questions q JOIN comments c ON c.id = q.id WHERE q.task_id = ? AND c.resolved = 0 ORDER BY c.rowid').pluck();
      assert.deepEqual([same, answered, again, over].map((card) => open.all(card.id)), [['One?', 'Two?'], [], ['Three?'], []], `start ${start}`);
    }
    db.close();
    assert.deepEqual([(await t.see(answered)).waitingFor.question, (await t.see(over)).waitingFor], ['One?', undefined]);
    await t.close();
  });

  test('claims already blocked get their question, once, and nothing else changes', async () => {
    const t = await team();
    const card = await t.taken('Old block');
    await t.iris.ok('POST', t.at(card, '/block'), { reason: 'Which key?' });
    const db = new Database(path.join(t.dataDir, 'prism-2.db'));
    db.exec('DROP TABLE task_waits');
    const before = db.prepare('SELECT id, status_id, column, assigned, updated_at FROM tasks').all();
    db.close();
    t.server.closeAllConnections();
    await new Promise((resolve) => t.server.close(resolve));
    t.server._store.close();

    const { createStore } = require('../src/services/store');
    for (const run of [1, 2]) {
      const store = createStore(t.dataDir);
      const { waitingFor } = store.getTask(t.space.id, card.id);
      assert.deepEqual([waitingFor.kind, waitingFor.member, waitingFor.from.agent.name, waitingFor.from.name, waitingFor.text], ['question', null, 'Codex', 'Iris', 'Which key?'], `start ${run}`);
      store.close();
    }
    const again = new Database(path.join(t.dataDir, 'prism-2.db'));
    assert.deepEqual(again.prepare('SELECT id, status_id, column, assigned, updated_at FROM tasks').all(), before);
    assert.equal(again.prepare('SELECT COUNT(*) AS n FROM task_waits').get().n, 1);
    again.close();
    fs.rmSync(t.dataDir, { recursive: true, force: true });
  });
});
