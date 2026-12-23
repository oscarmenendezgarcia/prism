'use strict';

/**
 * Accepting what the ⌘K bar suggested: X-Prism-Proposal on the usual routes. With real accounts,
 * and a fake model on loopback that answers what each test says.
 * Run with: node --test tests/command-bar-accept.test.js
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs   = require('fs');
const http = require('http');
const os   = require('os');
const path = require('path');

const { startServer } = require('../server');

const PASSWORD = 'correct horse battery';

function call(port, method, url, { body, cookie, token, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port, method, path: url,
      headers: {
        ...(payload && { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }),
        ...(cookie && { Cookie: cookie }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, json: data ? JSON.parse(data) : null, cookie: res.headers['set-cookie']?.[0]?.split(';')[0] }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/** A server with accounts, a space with issues, and a model for its bar. */
async function setUp() {
  const model = { answer: {} };
  model.server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ confidence: 'high', ...model.answer }) } }] }));
    });
  });
  await new Promise((resolve) => model.server.listen(0, '127.0.0.1', resolve));
  const savedUrl = process.env.PRISM_COMMAND_BAR_MODEL_URL;
  process.env.PRISM_COMMAND_BAR_MODEL_URL = `http://127.0.0.1:${model.server.address().port}`;

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-bar-'));
  const server = startServer({ port: 0, dataDir, silent: true });
  await new Promise((resolve) => server.once('listening', resolve));
  const api = (...args) => call(server.address().port, ...args);
  const setupCode = fs.readFileSync(path.join(dataDir, 'setup-code'), 'utf8').trim();
  const admin = await api('POST', '/api/v1/auth/setup', { body: { name: 'Ana', email: 'ana@example.com', password: PASSWORD, setupCode } });
  const join = async (name, role) => {
    const invite = await api('POST', '/api/v1/invites', { cookie: admin.cookie, body: { email: `${name.toLowerCase()}@example.com`, role } });
    const res = await api('POST', `/api/v1/auth/links/${invite.json.path.split('/').pop()}`, { body: { name, password: PASSWORD } });
    return { cookie: res.cookie, id: res.json.user.id, name };
  };
  const bea = await join('Bea', 'member');
  const space = (await api('POST', '/api/v1/spaces', { cookie: admin.cookie, body: { name: 'Web', key: 'WEB' } })).json;
  const tasksUrl = `/api/v1/spaces/${space.id}/tasks`;

  const t = {
    api, bea, join, space, tasksUrl, store: server._store,
    admin: { cookie: admin.cookie, id: admin.json.user.id },
    issue: async (title, extra = {}) => (await api('POST', tasksUrl, { cookie: bea.cookie, body: { title, type: 'chore', ...extra } })).json,
    task: (id) => server._store.getTask(space.id, id),
    ask: (text, extra = {}, who = bea) => api('POST', '/api/v1/command-bar/interpret', { cookie: who.cookie, body: { spaceId: space.id, text, ...extra } }),
    /** What the model would answer, asked and suggested. */
    suggest: async (answer, text, extra) => {
      model.answer = answer;
      const { json } = await t.ask(text, extra);
      assert.equal(json.result, 'ok', JSON.stringify(json));
      return json;
    },
    accept: (id, method, url, body, { cookie = bea.cookie, token } = {}) =>
      api(method, url, { ...(token ? { token } : { cookie }), body, headers: { 'X-Prism-Proposal': id } }),
    verdict: (id, verdict, who = bea) => api('POST', `/api/v1/command-bar/interpret/${id}/verdict`, { cookie: who.cookie, body: { verdict } }),
    model,
    async close() {
      if (savedUrl === undefined) delete process.env.PRISM_COMMAND_BAR_MODEL_URL;
      else process.env.PRISM_COMMAND_BAR_MODEL_URL = savedUrl;
      model.server.close();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      server._store.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
  return t;
}

describe('accepting a suggestion of the ⌘K bar', () => {
  let t;
  before(async () => { t = await setUp(); });
  after(() => t.close());

  const count = () => t.store.getAllTasksForSpace(t.space.id).length;
  const move = async (task, to = 'done') => t.suggest({ action: 'move_task', ref: task.key, to }, `${task.key} a ${to}`);

  test('says whether there is a model, to anyone signed in', async () => {
    const viewer = await t.join('Carlos', 'viewer');
    assert.deepEqual((await t.api('GET', '/api/v1/command-bar', { cookie: viewer.cookie })).json, { model: true });
    const url = process.env.PRISM_COMMAND_BAR_MODEL_URL;
    delete process.env.PRISM_COMMAND_BAR_MODEL_URL;
    assert.deepEqual((await t.api('GET', '/api/v1/command-bar', { cookie: viewer.cookie })).json, { model: false });
    process.env.PRISM_COMMAND_BAR_MODEL_URL = url;
    assert.equal((await t.api('GET', '/api/v1/command-bar')).status, 401);
  });

  test('moves the issue as the bar, for its person, and only when accepted', async () => {
    const task = await t.issue('Mover esta');
    const { id, issue } = await move(task);
    assert.deepEqual([issue.key, issue.title, issue.statusId], [task.key, 'Mover esta', 'todo']);
    assert.equal(t.task(task.id).statusId, 'todo');

    const res = await t.accept(id, 'PUT', `${t.tasksUrl}/${task.id}/move`, { to: 'done' });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(t.task(task.id).statusId, 'done');
    const [entry] = t.store.getHistory(task.id);
    assert.deepEqual(
      [entry.field, entry.actor, entry.actorKind, entry.memberId, entry.requestId, entry.model, entry.trusted],
      ['status', 'Bea', 'command_bar', t.bea.id, id, 'prism-2b', true],
    );
    const logged = t.store.getCommandBarEntry(id);
    assert.deepEqual([logged.verdict, logged.verdictBy], ['accepted', 'Bea']);
  });

  test('assigns, labels and comments: only what was suggested', async () => {
    const task = await t.issue('Asignar esta', { labels: ['docs'] });
    const assign = await t.suggest({ action: 'assign_task', ref: task.key, assignee: 'bea' }, `${task.key} para Bea`);
    assert.equal((await t.accept(assign.id, 'PUT', `${t.tasksUrl}/${task.id}`, { assigned: 'Bea' })).status, 200);
    const tag = await t.suggest({ action: 'tag_task', ref: task.key, labels: ['mcp'] }, `etiqueta ${task.key} con mcp`);
    assert.deepEqual(tag.issue.labels, ['docs']);
    assert.equal((await t.accept(tag.id, 'PUT', `${t.tasksUrl}/${task.id}`, { labels: ['docs', 'mcp'] })).status, 200);
    const comment = await t.suggest({ action: 'add_comment', ref: task.key, text: 'Hecho.' }, `comenta en ${task.key}: hecho`);
    assert.equal((await t.accept(comment.id, 'POST', `${t.tasksUrl}/${task.id}/comments`, { text: 'Hecho.', type: 'note' })).status, 201);

    const after = t.task(task.id);
    assert.deepEqual([after.title, after.statusId, after.assigned, after.labels], ['Asignar esta', 'todo', 'Bea', ['docs', 'mcp']]);
    assert.deepEqual(after.comments.map((c) => [c.author, c.text]), [['Bea', 'Hecho.']]);
    assert.deepEqual(t.store.getHistory(task.id).map((h) => [h.field, h.actorKind]), [['labels', 'command_bar'], ['assigned', 'command_bar'], ['created', 'member']]);
  });

  test('a new issue may be corrected first, in the fields the bar fills and no others', async () => {
    const created = { action: 'create_task', title: 'Inventado', type: 'bug' };
    const same = await t.suggest(created, 'crea algo');
    assert.equal(same.issue, null);
    assert.equal((await t.accept(same.id, 'POST', t.tasksUrl, { title: 'Inventado', type: 'bug' })).status, 201);
    assert.equal(t.store.getCommandBarEntry(same.id).verdict, 'accepted');

    const edited = await t.suggest(created, 'crea algo');
    const before = count();
    for (const extra of [{ statusId: 'done' }, { parentId: 'x' }, { spaceId: 'default' }]) {
      const refused = await t.accept(edited.id, 'POST', t.tasksUrl, { title: 'El bueno', type: 'bug', ...extra });
      assert.equal(refused.json.error.code, 'PROPOSAL_MISMATCH', JSON.stringify(extra));
    }
    assert.equal(count(), before);
    const res = await t.accept(edited.id, 'POST', t.tasksUrl, { title: 'El bueno', type: 'chore', priority: 'high', labels: ['x'], assigned: 'Bea' });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    assert.equal(t.store.getCommandBarEntry(edited.id).verdict, 'edited');
    assert.equal(t.store.getHistory(res.json.id)[0].actorKind, 'command_bar');
  });

  test('two clicks do it once', async () => {
    const { id } = await t.suggest({ action: 'create_task', title: 'Una sola vez', type: 'bug' }, 'crea una');
    const before = count();
    const both = await Promise.all([1, 2, 3].map(() => t.accept(id, 'POST', t.tasksUrl, { title: 'Una sola vez', type: 'bug' })));
    assert.deepEqual(both.map((r) => r.status).sort(), [201, 409, 409]);
    assert.equal(both.find((r) => r.status === 409).json.error.code, 'PROPOSAL_USED');
    assert.equal(count(), before + 1);
  });

  test('an issue that changed since is left alone', async () => {
    const edit = (task, body) => t.api('PUT', `${t.tasksUrl}/${task.id}`, { cookie: t.admin.cookie, body });
    const stale = async (task, suggestion, method, rest, body, change) => {
      const { id } = await t.suggest(...suggestion);
      assert.ok((await change()).status < 300);
      const before = t.task(task.id);
      const res = await t.accept(id, method, `${t.tasksUrl}/${task.id}${rest}`, body);
      assert.deepEqual([res.status, res.json.error.code], [409, 'PROPOSAL_STALE']);
      assert.deepEqual(t.task(task.id), before);
      assert.equal(t.store.getCommandBarEntry(id).verdict, null);
    };
    const task = await t.issue('La que cambia');
    const k = task.key;
    await stale(task, [{ action: 'move_task', ref: k, to: 'done' }, `${k} a done`], 'PUT', '/move', { to: 'done' },
      () => t.api('PUT', `${t.tasksUrl}/${task.id}/move`, { cookie: t.admin.cookie, body: { to: 'in-review' } }));
    await stale(task, [{ action: 'assign_task', ref: k, assignee: 'Bea' }, `${k} a Bea`], 'PUT', '', { assigned: 'Bea' }, () => edit(task, { assigned: 'Ana' }));
    await stale(task, [{ action: 'tag_task', ref: k, labels: ['a'] }, `${k} con a`], 'PUT', '', { labels: ['a'] }, () => edit(task, { labels: ['b'] }));
    await stale(task, [{ action: 'add_comment', ref: k, text: 'x' }, `${k}: x`], 'POST', '/comments', { text: 'x', type: 'note' }, () => edit(task, { title: 'Ya es otra' }));
    await stale(task, [{ action: 'move_task', ref: k, to: 'done' }, `${k} a done`], 'PUT', '/move', { to: 'done' },
      () => t.api('DELETE', `${t.tasksUrl}/${task.id}`, { cookie: t.admin.cookie }));
  });

  test('a change elsewhere in the issue does not get in the way', async () => {
    const task = await t.issue('Sigue siendo la misma');
    const { id } = await move(task);
    await t.api('PUT', `${t.tasksUrl}/${task.id}`, { cookie: t.admin.cookie, body: { priority: 'high' } });
    assert.equal((await t.accept(id, 'PUT', `${t.tasksUrl}/${task.id}/move`, { to: 'done' })).status, 200);
  });

  test('nobody passes something else for what the bar suggested', async () => {
    const task = await t.issue('La buena');
    const other = await t.issue('Otra');
    const { id } = await move(task);
    const code = async (promise) => (await promise).json.error.code;
    const url = `${t.tasksUrl}/${task.id}/move`;
    assert.equal(await code(t.accept('made-up', 'PUT', url, { to: 'done' })), 'PROPOSAL_NOT_FOUND');
    assert.equal(await code(t.accept(id, 'PUT', `${t.tasksUrl}/${other.id}/move`, { to: 'done' })), 'PROPOSAL_MISMATCH');
    assert.equal(await code(t.accept(id, 'PUT', url, { to: 'in-review' })), 'PROPOSAL_MISMATCH');
    assert.equal(await code(t.accept(id, 'PUT', `${t.tasksUrl}/${task.id}`, { title: 'x' })), 'PROPOSAL_MISMATCH');
    assert.equal(await code(t.accept(id, 'DELETE', `${t.tasksUrl}/${task.id}`)), 'PROPOSAL_MISMATCH');
    // Not even an admin, for someone else; nor an agent of theirs, with their name.
    assert.equal(await code(t.accept(id, 'PUT', url, { to: 'done' }, t.admin)), 'PROPOSAL_NOT_FOUND');
    const agent = await t.api('POST', '/api/v1/tokens', { cookie: t.bea.cookie, body: { kind: 'agent', harness: 'codex' } });
    assert.equal(await code(t.accept(id, 'PUT', url, { to: 'done' }, { token: agent.json.secret })), 'FORBIDDEN');
    assert.equal(t.task(task.id).statusId, 'todo');
    assert.equal(t.store.getHistory(other.id).some((h) => h.actorKind === 'command_bar'), false);

    // The names a client could try are not heard: it is recorded as the person's.
    await t.api('PUT', `${t.tasksUrl}/${other.id}/move`, { cookie: t.bea.cookie, body: { to: 'done' }, headers: { 'X-Prism-Actor': 'command_bar', 'X-Prism-Request-Id': id } });
    assert.equal(t.store.getHistory(other.id)[0].actorKind, 'member');
  });

  test('whoever can only look accepts nothing, even what they asked before', async () => {
    const dani = await t.join('Dani', 'member');
    const task = await t.issue('De Dani');
    t.model.answer = { action: 'move_task', ref: task.key, to: 'done' };
    const { json } = await t.ask(`${task.key} a done`, {}, dani);
    await t.api('PATCH', `/api/v1/users/${dani.id}`, { cookie: t.admin.cookie, body: { role: 'viewer' } });
    assert.equal((await t.accept(json.id, 'PUT', `${t.tasksUrl}/${task.id}/move`, { to: 'done' }, dani)).status, 403);
    assert.equal(t.task(task.id).statusId, 'todo');
  });

  test('what the route refuses can be corrected and accepted', async () => {
    const { id } = await t.suggest({ action: 'create_task', title: 'Con título', type: 'bug' }, 'crea');
    assert.equal((await t.accept(id, 'POST', t.tasksUrl, { title: ' ', type: 'bug' })).status, 400);
    assert.equal(t.store.getCommandBarEntry(id).verdict, null);
    assert.equal((await t.accept(id, 'POST', t.tasksUrl, { title: 'Con título', type: 'bug' })).status, 201);
  });

  test('refused by the route after the checks, it can be accepted again', async () => {
    const statuses = (await t.api('GET', `/api/v1/spaces/${t.space.id}`, { cookie: t.admin.cookie })).json.statuses;
    const put = (list) => t.api('PUT', `/api/v1/spaces/${t.space.id}/statuses`, { cookie: t.admin.cookie, body: { statuses: list } });
    assert.equal((await put([...statuses, { name: 'Parked', category: 'todo' }])).status, 200);
    const task = await t.issue('A un estado que se borra');
    const { id, action } = await move(task, 'Parked');
    assert.equal((await put(statuses)).status, 200);
    const res = await t.accept(id, 'PUT', `${t.tasksUrl}/${task.id}/move`, { to: action.args.to });
    assert.equal(res.status, 400, JSON.stringify(res.json));
    assert.equal(t.task(task.id).statusId, 'todo');
    assert.equal(t.store.getCommandBarEntry(id).verdict, null);
  });

  test('on a route open to anyone, with nobody signed in, it is refused', async () => {
    const res = await t.api('GET', '/api/v1/auth/status', { headers: { 'X-Prism-Proposal': 'x' } });
    assert.ok(res.status < 500);
    const page = await t.api('GET', '/', { headers: { 'X-Prism-Proposal': 'x' } });
    assert.equal(page.status, 403);
  });

  test('a rejected suggestion is over; accepting one is doing it, not saying so', async () => {
    const task = await t.issue('Rechazada');
    const { id } = await move(task);
    assert.equal((await t.verdict(id, 'accepted')).json.error.code, 'PROPOSAL_NOT_RUN');
    assert.equal((await t.verdict(id, 'rejected')).json.verdict, 'rejected');
    assert.equal((await t.accept(id, 'PUT', `${t.tasksUrl}/${task.id}/move`, { to: 'done' })).json.error.code, 'PROPOSAL_USED');
    assert.equal(t.task(task.id).statusId, 'todo');

    const done = await move(task);
    await t.accept(done.id, 'PUT', `${t.tasksUrl}/${task.id}/move`, { to: 'done' });
    assert.equal((await t.verdict(done.id, 'rejected')).json.error.code, 'PROPOSAL_USED');
    assert.equal(t.store.getCommandBarEntry(done.id).verdict, 'accepted');
  });

  test('a person changing what the bar set corrects it', async () => {
    const task = await t.issue('Corregida');
    const { id } = await t.suggest({ action: 'assign_task', ref: task.key, assignee: 'Bea' }, `${task.key} para Bea`);
    await t.accept(id, 'PUT', `${t.tasksUrl}/${task.id}`, { assigned: 'Bea' });
    await t.api('PUT', `${t.tasksUrl}/${task.id}`, { cookie: t.bea.cookie, body: { assigned: 'Ana' } });
    const [person, bar] = t.store.getHistory(task.id);
    assert.deepEqual([person.actorKind, person.correctsId], ['member', bar.id]);
  });
});

describe('what the bar could not resolve, for the person to see', () => {
  let t;
  before(async () => {
    t = await setUp();
    await t.issue('Exportar el tablero a CSV');
    await t.issue('Exportar el tablero a PDF');
  });
  after(() => t.close());
  const problemOf = async (answer, text) => {
    t.model.answer = answer;
    const { json } = await t.ask(text);
    assert.equal(json.result, 'unresolved', JSON.stringify(json));
    return json.problem;
  };

  test('the issues to choose from, and the one chosen', async () => {
    const answer = { action: 'move_task', ref: 'exportar el tablero', to: 'done' };
    const problem = await problemOf(answer, 'exportar el tablero a hecho');
    assert.deepEqual([problem.kind, problem.said, problem.total, problem.issues.map((i) => i.key)], ['many_issues', 'exportar el tablero', 2, ['WEB-1', 'WEB-2']]);
    const chosen = await t.suggest(answer, 'exportar el tablero a hecho', { taskId: problem.issues[1].id });
    assert.equal(chosen.issue.key, 'WEB-2');
    assert.equal(chosen.action.args.id, problem.issues[1].id);
    assert.equal((await t.ask('x', { taskId: 'nope' })).json.error.code, 'TASK_NOT_FOUND');
  });

  test('an issue, a person or a status that is not there', async () => {
    assert.deepEqual(await problemOf({ action: 'move_task', ref: 'WEB-9', to: 'done' }, 'WEB-9 a done'), { kind: 'no_issue', said: 'WEB-9' });
    // A key only the model said means nothing to the person.
    assert.deepEqual(await problemOf({ action: 'move_task', ref: 'PRIS-112', to: 'done' }, 'la de documentar a done'), { kind: 'no_issue', said: null });
    assert.deepEqual(await problemOf({ action: 'assign_task', ref: 'WEB-1', assignee: 'Marta' }, 'WEB-1 a Marta'), { kind: 'no_person', said: 'Marta' });
    assert.deepEqual(await problemOf({ action: 'move_task', ref: 'WEB-1', to: 'blocked' }, 'WEB-1 a blocked'), { kind: 'no_status', said: 'blocked' });
  });

  test('a search says so too, instead of finding nothing', async () => {
    assert.deepEqual(await problemOf({ action: 'find_issues', filters: { assignee: ['Marta'] } }, 'las de Marta'), { kind: 'no_person', said: 'Marta' });
    assert.deepEqual(await problemOf({ action: 'find_issues', filters: { status: ['blocked'] } }, 'bloqueadas'), { kind: 'no_status', said: 'blocked' });
    const found = await t.suggest({ action: 'find_issues', filters: { assignee: ['bea', ''], status: ['In review'] } }, 'las de bea');
    assert.deepEqual([found.action.args.assignee, found.action.args.status], [['Bea', ''], ['in-review']]);
  });
});
