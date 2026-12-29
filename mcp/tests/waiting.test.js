/**
 * Two bots pass work to each other through the MCP server, each with its own token: a review
 * asked for, found in one call, sent back and approved; and a question asked and answered.
 *
 * Run: node --test mcp/tests/waiting.test.js
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const { startServer } = createRequire(import.meta.url)('../../server.js');
const MCP_SERVER = fileURLToPath(new URL('../mcp-server.js', import.meta.url));

let server;
let dataDir;
let base;
let spaceId;
const secrets = {};
const open = [];

async function rest(method, path, body, cookie) {
  const res = await fetch(`${base}${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: JSON.stringify(body),
  });
  const json = await res.json();
  assert.ok(res.ok, `${method} ${path}: ${JSON.stringify(json)}`);
  return { json, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

/** A session of a bot: calls a tool and gives what it answers, or its error, and what else it says. */
async function session(name, url = base) {
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [MCP_SERVER], stderr: 'ignore',
    env: { ...process.env, KANBAN_API_URL: url, PRISM_TOKEN: secrets[name] },
  }));
  open.push(client);
  return async (tool, args = {}) => {
    const { isError, content } = await client.callTool({ name: tool, arguments: args });
    const [{ text }, ...more] = content;
    return { ...(isError ? { error: text } : { data: tool === 'kanban_agent_rules' ? text : JSON.parse(text) }), also: more.map((m) => m.text) };
  };
}

before(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'prism-mcp-waiting-'));
  server = startServer({ port: 0, dataDir, silent: true });
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const password = 'correct horse battery';
  const setupCode = readFileSync(join(dataDir, 'setup-code'), 'utf8').trim();
  const { cookie } = await rest('POST', '/auth/setup', { name: 'Ana', email: 'ana@example.com', password, setupCode });
  for (const name of ['Iris', 'Hefesto']) {
    const { json: invite } = await rest('POST', '/invites', { email: `${name}@example.com`, role: 'member' }, cookie);
    const joined = await rest('POST', `/auth/links/${invite.path.split('/').pop()}`, { name, password });
    secrets[name] = (await rest('POST', '/tokens', { kind: 'agent', harness: 'hermes' }, joined.cookie)).json.secret;
  }
  spaceId = (await rest('POST', '/spaces', { name: 'Infra' }, cookie)).json.id;
});

after(async () => {
  await Promise.all(open.map((client) => client.close()));
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  server._store.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('two bots', () => {
  it('a review: found in one call, sent back, handed in again and approved', async () => {
    const iris = await session('Iris');
    const first = await iris('kanban_create_task', { title: 'Night plan', type: 'chore', spaceId });
    assert.deepEqual(first.also, [], 'nothing waits, and nothing is said');
    const id = first.data.key;
    await iris('kanban_claim_task', { id, spaceId });
    const wrong = await iris('kanban_submit_task', { id, spaceId, summary: 'In plan.md', reviewer: 'Vulcano' });
    assert.match(wrong.error, /UNKNOWN_TEAMMATE\]: 'Vulcano' is not on the team\. Nothing was done\. Use one of: Ana, Hefesto, Iris\./);
    assert.equal((await iris('kanban_submit_task', { id, spaceId, summary: 'In plan.md', reviewer: 'Hefesto' })).data.statusId, 'in-review');

    const hefesto = await session('Hefesto');
    assert.deepEqual((await hefesto('kanban_list_spaces')).also, ['1 issue waits for you in Prism: call kanban_waiting_for_me.']);
    assert.deepEqual((await hefesto('kanban_list_spaces')).also, [], 'each thing is said once');
    const { data: { total, waiting: [found] } } = await hefesto('kanban_waiting_for_me');
    assert.deepEqual([total, found.key, found.spaceId, found.kind, found.from, found.text], [1, id, spaceId, 'review', 'Iris', 'In plan.md']);
    assert.match(found.next, /kanban_get_task .* kanban_answer_task with approved: true, or approved: false/);
    await hefesto('kanban_answer_task', { id, spaceId, approved: false, text: 'No rollback' });

    const back = (await iris('kanban_waiting_for_me')).data.waiting[0];
    assert.deepEqual([back.kind, back.from, back.fromAgent, back.text], ['returned', 'Hefesto', 'Hermes', 'No rollback']);
    await iris('kanban_claim_task', { id, spaceId });
    await iris('kanban_submit_task', { id, spaceId, summary: 'With a rollback', reviewer: 'Hefesto' });
    assert.match((await iris('kanban_move_task', { id, spaceId, to: 'done' })).error, /REVIEW_PENDING/);
    assert.match((await iris('kanban_answer_task', { id, spaceId, approved: true })).error, /OWN_WORK/);
    assert.equal((await hefesto('kanban_answer_task', { id, spaceId, approved: true })).data.category, 'done');
    assert.deepEqual((await hefesto('kanban_waiting_for_me')).data, { total: 0, waiting: [] });
  });

  it('a review cannot be passed over: not by taking the issue back, nor by asking someone else', async () => {
    const iris = await session('Iris');
    const { data: { key: id } } = await iris('kanban_create_task', { title: 'Needs approval', type: 'chore', spaceId });
    await iris('kanban_claim_task', { id, spaceId });
    await iris('kanban_submit_task', { id, spaceId, summary: 'Ready', reviewer: 'Hefesto' });
    await iris('kanban_move_task', { id, spaceId, to: 'todo' });
    await iris('kanban_claim_task', { id, spaceId });
    assert.match((await iris('kanban_move_task', { id, spaceId, to: 'done' })).error, /REVIEW_PENDING.*Hefesto has not approved it/);
    assert.match((await iris('kanban_submit_task', { id, spaceId, summary: 'Ready', reviewer: 'Ana' })).error, /REVIEWER_KEPT\]: Hefesto is the reviewer of this issue, and only a person can change that/);
    const { data } = await iris('kanban_submit_task', { id, spaceId, summary: 'Ready' });
    assert.deepEqual([data.statusId, data.waitingFor.member.name], ['in-review', 'Hefesto']);
    assert.equal((await (await session('Hefesto'))('kanban_answer_task', { id, spaceId, approved: true })).data.category, 'done');
  });

  it('a question: whoever it waits for answers, and whoever asked goes on', async () => {
    const iris = await session('Iris');
    const { data: { key: id } } = await iris('kanban_create_task', { title: 'Needs a port', type: 'chore', spaceId });
    await iris('kanban_claim_task', { id, spaceId });
    await iris('kanban_block_task', { id, spaceId, reason: 'Which port?', waitsFor: 'hefesto' });

    const hefesto = await session('Hefesto');
    const rules = await hefesto('kanban_agent_rules');
    assert.deepEqual(rules.also, ['1 issue waits for you in Prism: call kanban_waiting_for_me.'], 'with the rules too, when they come first');
    const [asked] = (await hefesto('kanban_waiting_for_me')).data.waiting;
    assert.deepEqual([asked.kind, asked.text, 'question' in asked], ['question', 'Which port?', false], 'said once');
    await hefesto('kanban_answer_task', { id, spaceId, text: '8901' });

    const later = await session('Iris');
    const { data, also } = await later('kanban_waiting_for_me');
    assert.deepEqual([data.waiting[0].kind, data.waiting[0].question, data.waiting[0].text, also], ['answered', 'Which port?', '8901', []]);
    const { data: { comments } } = await later('kanban_get_task', { id, spaceId });
    assert.deepEqual(comments.map((c) => [c.type, c.author, c.text, c.parentId]), [['question', 'Iris', 'Which port?', undefined], ['answer', 'Hefesto', '8901', comments[0].id]]);
    assert.match(data.waiting[0].next, /kanban_report_progress/);
    assert.equal((await later('kanban_report_progress', { id, spaceId, text: 'On 8901' })).data.waitingFor, undefined);
    assert.equal((await later('kanban_submit_task', { id, spaceId, summary: 'Served on 8901' })).data.category, 'done', 'without a reviewer, done as before');
  });

  it('several questions at once: each is answered by its id, and all the answers come together', async () => {
    const iris = await session('Iris');
    const { data: { key: id } } = await iris('kanban_create_task', { title: 'Two doubts', type: 'chore', spaceId });
    await iris('kanban_claim_task', { id, spaceId });
    for (const [reason, options] of [['Which port?', ['8901', '8902']], ['Which host?']]) await iris('kanban_block_task', { id, spaceId, reason, waitsFor: 'Hefesto', options });

    const hefesto = await session('Hefesto');
    assert.deepEqual((await hefesto('kanban_list_spaces')).also, ['1 issue waits for you in Prism: call kanban_waiting_for_me.'], 'one issue');
    const { waiting } = (await hefesto('kanban_waiting_for_me')).data;
    assert.deepEqual(waiting.map((w) => [w.key, w.text, w.options]), [[id, 'Which port?', ['8901', '8902']], [id, 'Which host?', undefined]]);
    assert.match((await hefesto('kanban_answer_task', { id, spaceId, text: '8901' })).error, /WHICH_QUESTION/);
    await hefesto('kanban_answer_task', { id, spaceId, text: 'spark', questionId: waiting[1].questionId });
    assert.deepEqual((await iris('kanban_list_spaces')).also, [], 'one is missing');
    await hefesto('kanban_answer_task', { id, spaceId, text: '8901', questionId: waiting[0].questionId });

    const [told] = (await iris('kanban_waiting_for_me')).data.waiting;
    assert.deepEqual([told.kind, told.answers, told.text], ['answered', [{ question: 'Which port?', answer: '8901', from: 'Hefesto' }, { question: 'Which host?', answer: 'spark', from: 'Hefesto' }], undefined]);
    assert.match(told.next, /in answers.*kanban_report_progress/);
    await iris('kanban_submit_task', { id, spaceId, summary: 'spark:8901' });
  });

  it('what comes later is said too, once each; what was read in the list is not', async () => {
    const iris = await session('Iris');
    const hefesto = await session('Hefesto');
    const asks = async (title) => {
      const { data: { key: id } } = await iris('kanban_create_task', { title, type: 'chore', spaceId });
      await iris('kanban_claim_task', { id, spaceId });
      await iris('kanban_block_task', { id, spaceId, reason: `${title}?`, waitsFor: 'Hefesto' });
      return id;
    };
    const said = async (call) => (await call('kanban_list_spaces')).also;
    const [FIRST, MORE] = ['1 issue waits', '1 more issue waits'].map((start) => [`${start} for you in Prism: call kanban_waiting_for_me.`]);
    assert.deepEqual([await said(iris), await said(hefesto)], [[], []], 'nothing waits');

    const first = await asks('One');
    assert.deepEqual([await said(hefesto), await said(hefesto)], [FIRST, []]);
    const second = await asks('Two');
    assert.deepEqual([await said(hefesto), await said(hefesto)], [MORE, []]);
    const third = await asks('Three');
    await hefesto('kanban_waiting_for_me');
    assert.deepEqual(await said(hefesto), [], 'it was in the list');

    await hefesto('kanban_answer_task', { id: first, spaceId, text: 'Yes' });
    assert.deepEqual([await said(iris), await said(iris)], [FIRST, []]);
    await hefesto('kanban_answer_task', { id: second, spaceId, text: 'No' });
    assert.deepEqual(await said(iris), MORE);

    await iris('kanban_report_progress', { id: first, spaceId, text: 'On it' });
    await iris('kanban_block_task', { id: first, spaceId, reason: 'And now?', waitsFor: 'Hefesto' });
    assert.deepEqual(await said(hefesto), MORE, 'the same issue, asking again');
    for (const id of [first, second, third]) await iris('kanban_release_task', { id, spaceId });
  });

  it('a Prism that does not say what waits is not asked again on each call', async () => {
    const asked = [];
    const older = createServer((req, res) => {
      asked.push(req.url.split('?')[0]);
      const known = req.url.endsWith('/spaces');
      res.writeHead(known ? 200 : 404, { 'Content-Type': 'application/json' }).end(known ? '[]' : '{"error":{"code":"NOT_FOUND","message":"Not found"}}');
    });
    await new Promise((resolve) => older.listen(0, '127.0.0.1', resolve));
    const call = await session('Iris', `http://127.0.0.1:${older.address().port}/api/v1`);
    for (const _ of [1, 2, 3]) assert.deepEqual(await call('kanban_list_spaces'), { data: [], also: [] });
    assert.equal(asked.filter((url) => url.endsWith('/waiting')).length, 1);
    older.closeAllConnections();
    await new Promise((resolve) => older.close(resolve));
  });

  it('an issue another agent took while its own was quiet: the first call of that one says so, whatever it is about', async () => {
    const iris = await session('Iris');
    const hefesto = await session('Hefesto');
    const { data: { key: id } } = await iris('kanban_create_task', { title: 'Left halfway', type: 'chore', spaceId });
    process.env.PRISM_CLAIM_LEASE_MS = '50';
    try {
      await iris('kanban_claim_task', { id, spaceId, branch: 'fix/halfway' });
      await new Promise((resolve) => setTimeout(resolve, 100));
    } finally {
      delete process.env.PRISM_CLAIM_LEASE_MS;
    }
    const taken = (await hefesto('kanban_claim_task', { id, spaceId })).data;
    assert.deepEqual([taken.worker.member.name, taken.worker.takenFrom.member.name, taken.worker.takenFrom.branch], ['Hefesto', 'Iris', 'fix/halfway']);

    const { also } = await iris('kanban_list_spaces');
    assert.equal(also.length, 1);
    assert.match(also[0], new RegExp(`^${id}: Hermes · Hefesto took this issue .*not yours any more. Stop working on it`));
    assert.deepEqual((await iris('kanban_list_spaces')).also, [], 'once');
    const { waiting: [lost] } = (await iris('kanban_waiting_for_me')).data;
    assert.deepEqual([lost.key, lost.kind, lost.from], [id, 'lost', 'Hefesto']);
    assert.match(lost.next, /stop working on it/);
    assert.match((await iris('kanban_report_progress', { id, spaceId, text: 'Going on' })).error, /CLAIMED.*not yours any more/);
    await hefesto('kanban_release_task', { id, spaceId });
    assert.equal((await iris('kanban_waiting_for_me')).data.total, 0);
  });

  it('a process: nobody is asked, and the next progress note goes on', async () => {
    const iris = await session('Iris');
    const { data: { key: id } } = await iris('kanban_create_task', { title: 'Long tests', type: 'chore', spaceId });
    await iris('kanban_claim_task', { id, spaceId });
    assert.equal((await iris('kanban_block_task', { id, spaceId, reason: 'The tests to finish', waitsFor: 'process' })).data.waitingFor.kind, 'process');
    assert.deepEqual((await (await session('Hefesto'))('kanban_waiting_for_me')).data, { total: 0, waiting: [] });
    assert.equal((await iris('kanban_report_progress', { id, spaceId, text: 'They passed' })).data.waitingFor, undefined);
  });
});
