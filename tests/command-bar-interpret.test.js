'use strict';

/**
 * POST /api/v1/command-bar/interpret: what prism-2b answers, turned into a suggestion of Prism,
 * checked against ALLOWED, and logged. The model is a fake on loopback: no network.
 * Run with: node --test tests/command-bar-interpret.test.js
 */

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs     = require('fs');
const http   = require('http');

const { startTestServer } = require('./helpers/server');
const { ALLOWED } = require('../src/services/commandBarTools');
const { GRAMMAR_PATH, SYSTEM_PROMPT_PATH, modelConfig } = require('../src/services/commandBar/model');
const { checkAllowed, parseModelOutput, resolveRef, translate } = require('../src/services/commandBar/translate');

const SYSTEM_PROMPT_SHA256 = '1fdf6c4747e7e1ce3f5f223da4bf57fd17d2cfbc5e2a85e1360ce729f5872804';
/** Prometeo's phase1/serve/contract-estructural.gbnf, 22/12/2026. */
const GRAMMAR_SHA256 = '09d4549f074b653c67c0d0ad33126b6025094f306ecd2182242fa7b39c3cb0ad';

const BOARD = {
  spaceId: 'sp-1',
  tasks: [
    { id: 't1', key: 'WEB-1', title: 'La barra ⌘K no abre con el foco en un input', labels: ['frontend', 'ux'] },
    { id: 't2', key: 'WEB-2', title: 'Documentar las herramientas del MCP', labels: [] },
    { id: 't3', key: 'WEB-3', title: 'Exportar el tablero a CSV', labels: ['export'] },
    { id: 't4', key: 'WEB-4', title: 'Exportar el tablero a PDF', labels: [] },
  ],
  statuses: [
    { id: 'todo', name: 'To do' }, { id: 'in-progress', name: 'In progress' },
    { id: 'in-review', name: 'In review' }, { id: 'done', name: 'Done' },
  ],
  roster: ['Óscar', 'Nerea', 'Hermes'],
};

const answer = (output) => JSON.stringify(output);
const run = (output, phrase = '') => translate(answer(output), phrase, BOARD);

describe('the system prompt', () => {
  it('is messages[0] of ds_v3, byte for byte', () => {
    const sha = crypto.createHash('sha256').update(fs.readFileSync(SYSTEM_PROMPT_PATH)).digest('hex');
    assert.equal(sha, SYSTEM_PROMPT_SHA256);
  });
});

describe('the grammar', () => {
  const gbnf = fs.readFileSync(GRAMMAR_PATH, 'utf8');

  it('is Prometeo\'s structural GBNF, byte for byte', () => {
    const sha = crypto.createHash('sha256').update(fs.readFileSync(GRAMMAR_PATH)).digest('hex');
    assert.equal(sha, GRAMMAR_SHA256);
  });

  it('closes the enums of the contract but leaves people, statuses, labels and refs free', () => {
    const rules = Object.fromEntries(gbnf.split('\n').filter((line) => line.includes(' ::= ')).map((line) => line.split(' ::= ')));
    assert.equal(rules.modev, String.raw`"\"replace\""`);
    assert.equal(rules.commenttypev, String.raw`"\"note\""`);
    assert.equal(rules.label, 'string');
    // What follows "ref", "assignee", "to" and the filters "status" and "label" anywhere:
    // a free string, or a list of them.
    const body = Object.values(rules).join('\n');
    assert.equal(rules.strarray, String.raw`"[" ws string ("," ws string)* "]"`);
    assert.equal(rules.labelarray, String.raw`"[" ws (label ("," ws label)*)? "]"`);
    for (const field of ['ref', 'assignee', 'to', 'status', 'label']) {
      const after = [...body.matchAll(new RegExp(String.raw`"\\"${field}\\"" ws ":" ws (\w+)`, 'g'))].map((m) => m[1]);
      assert.ok(after.length > 0, field);
      for (const rule of after) assert.ok(['string', 'strarray', 'labelarray'].includes(rule), `${field} → ${rule}`);
    }
    // No roster, statuses or label catalogue of the prompt's board.
    assert.doesNotMatch(body, /Nerea|Óscar|Lucía|\bpi\b|hermes|\btodo\b|in-progress|in-review|\bdone\b|frontend|spark-dash/);
  });
});

describe('the flag', () => {
  it('is off without a URL, and takes the alias, key and timeout from the environment', () => {
    assert.equal(modelConfig({}), null);
    assert.equal(modelConfig({ PRISM_COMMAND_BAR_MODEL_URL: '  ' }), null);
    assert.deepEqual(modelConfig({ PRISM_COMMAND_BAR_MODEL_URL: 'http://llm:4000/v1/' }), { url: 'http://llm:4000/v1', model: 'prism-2b', apiKey: null, timeoutMs: 5000, grammar: false });
    assert.deepEqual(
      modelConfig({ PRISM_COMMAND_BAR_MODEL_URL: 'http://llm', PRISM_COMMAND_BAR_MODEL: 'other', PRISM_COMMAND_BAR_API_KEY: 'k', PRISM_COMMAND_BAR_TIMEOUT_MS: '1500' }),
      { url: 'http://llm', model: 'other', apiKey: 'k', timeoutMs: 1500, grammar: false },
    );
  });

  it('sends the grammar only when PRISM_COMMAND_BAR_GRAMMAR says on', () => {
    for (const value of [undefined, '', 'off', 'false', '0', 'no', 'maybe']) {
      assert.equal(modelConfig({ PRISM_COMMAND_BAR_MODEL_URL: 'http://llm', PRISM_COMMAND_BAR_GRAMMAR: value }).grammar, false, value);
    }
    for (const value of ['on', ' ON ', 'true', '1', 'yes']) {
      assert.equal(modelConfig({ PRISM_COMMAND_BAR_MODEL_URL: 'http://llm', PRISM_COMMAND_BAR_GRAMMAR: value }).grammar, true, value);
    }
  });
});

describe('translating each action', () => {
  it('create_task → kanban_create_task, assignee → assigned from the roster, no column', () => {
    const out = run({ action: 'create_task', title: 'Importar desde Notion', type: 'feature', priority: 'high', labels: ['import'], assignee: 'nerea', description: 'Una.', confidence: 'high' });
    assert.deepEqual(out, {
      result: 'ok', confidence: 'high',
      action: { tool: 'kanban_create_task', args: { title: 'Importar desde Notion', type: 'feature', description: 'Una.', priority: 'high', labels: ['import'], assigned: 'Nerea', spaceId: 'sp-1' } },
    });
  });

  it('create_task with someone not on the team is not resolved', () => {
    const out = run({ action: 'create_task', title: 'x', type: 'bug', assignee: 'Pam', confidence: 'high' });
    assert.equal(out.result, 'unresolved');
    assert.match(out.reason, /Pam/);
  });

  it('tag_task without mode adds to the labels it has', () => {
    const out = run({ action: 'tag_task', ref: 'WEB-1', labels: ['ux', 'i18n'], confidence: 'high' }, 'Etiqueta WEB-1 con ux e i18n');
    assert.deepEqual(out.action, { tool: 'kanban_update_task', args: { id: 't1', labels: ['frontend', 'ux', 'i18n'], spaceId: 'sp-1' } });
  });

  it('tag_task with mode replace sets them as given', () => {
    const out = run({ action: 'tag_task', ref: 'WEB-1', labels: ['i18n'], mode: 'replace', confidence: 'medium' }, 'Deja WEB-1 solo con i18n');
    assert.deepEqual(out.action, { tool: 'kanban_update_task', args: { id: 't1', labels: ['i18n'], spaceId: 'sp-1' } });
    assert.equal(out.confidence, 'medium');
  });

  it('tag_task never repeats a label', () => {
    assert.deepEqual(run({ action: 'tag_task', ref: 'WEB-1', labels: ['ux', 'mcp', 'mcp'], confidence: 'high' }, 'WEB-1').action.args.labels, ['frontend', 'ux', 'mcp']);
    assert.deepEqual(run({ action: 'tag_task', ref: 'WEB-1', labels: ['mcp', 'mcp'], mode: 'replace', confidence: 'high' }, 'WEB-1').action.args.labels, ['mcp']);
  });

  it('assign_task to someone not on the team is not resolved', () => {
    const out = run({ action: 'assign_task', ref: 'WEB-2', assignee: 'Pam', confidence: 'high' }, 'asigna WEB-2 a Pam');
    assert.equal(out.result, 'unresolved');
    assert.equal(out.action, undefined);
  });

  it('assign_task → kanban_update_task with assigned', () => {
    const out = run({ action: 'assign_task', ref: 'documentar las herramientas', assignee: 'hermes', confidence: 'high' });
    assert.deepEqual(out.action, { tool: 'kanban_update_task', args: { id: 't2', assigned: 'Hermes', spaceId: 'sp-1' } });
  });

  it('move_task → kanban_move_task with the status id of the space, by id or name', () => {
    assert.deepEqual(run({ action: 'move_task', ref: 'WEB-2', to: 'in-review', confidence: 'high' }, 'pasa web-2 a revisión').action,
      { tool: 'kanban_move_task', args: { id: 't2', to: 'in-review', spaceId: 'sp-1' } });
    assert.equal(run({ action: 'move_task', ref: 'WEB-2', to: 'Done', confidence: 'high' }, 'WEB-2 hecha').action.args.to, 'done');
  });

  it('move_task to a status the space lacks is not resolved', () => {
    const out = run({ action: 'move_task', ref: 'WEB-2', to: 'blocked', confidence: 'high' }, 'WEB-2 a bloqueada');
    assert.equal(out.result, 'unresolved');
    assert.equal(out.action, undefined);
  });

  it('find_issues flattens filters as they are, with no renaming', () => {
    const filters = { status: ['todo', 'done'], assignee: ['Óscar'], due: 'overdue', q: 'exportar', label: ['export'], priority: ['urgent'], type: ['bug'], sort: 'priority', dir: 'desc' };
    assert.deepEqual(run({ action: 'find_issues', filters, confidence: 'high' }).action, { tool: 'kanban_find_issues', args: { ...filters, spaceId: 'sp-1' } });
    assert.deepEqual(run({ action: 'find_issues', confidence: 'high' }).action, { tool: 'kanban_find_issues', args: { spaceId: 'sp-1' } });
  });

  it('find_issues with a filter the tool does not take is refused', () => {
    for (const filters of [{ claimable: true }, { epic: ['x'] }, { spaceId: 'other' }, { limit: 5 }]) {
      assert.equal(run({ action: 'find_issues', filters, confidence: 'high' }).result, 'invalid', JSON.stringify(filters));
    }
    assert.equal(run({ action: 'find_issues', filters: { due: 'tomorrow' }, confidence: 'high' }).result, 'invalid');
  });

  it('add_comment → kanban_add_comment of type note', () => {
    const out = run({ action: 'add_comment', ref: 'WEB-3', type: 'note', text: 'Hecho a medias.', confidence: 'high' }, 'Comenta en WEB-3: hecho a medias');
    assert.deepEqual(out.action, { tool: 'kanban_add_comment', args: { taskId: 't3', text: 'Hecho a medias.', type: 'note', spaceId: 'sp-1' } });
    assert.equal(run({ action: 'add_comment', ref: 'WEB-3', text: 'x', confidence: 'high' }, 'WEB-3').action.args.type, 'note');
    assert.equal(run({ action: 'add_comment', ref: 'WEB-3', type: 'question', text: 'x', confidence: 'high' }, 'WEB-3').result, 'invalid');
  });

  it('clarify gives the question, none gives nothing, and neither a tool', () => {
    assert.deepEqual(run({ action: 'clarify', question: '¿Cuál de las dos?', confidence: 'low' }), { result: 'clarify', confidence: 'low', question: '¿Cuál de las dos?' });
    assert.deepEqual(run({ action: 'none', confidence: 'high' }), { result: 'none', confidence: 'high' });
  });
});

describe('resolving what the phrase names', () => {
  it('a key only if the phrase says it: the model knows the keys of its example board', () => {
    const out = run({ action: 'move_task', ref: 'WEB-2', to: 'done', confidence: 'high' }, 'Mueve a hecha la de documentar el MCP');
    assert.equal(out.result, 'unresolved');
    assert.match(out.reason, /does not say/);
    assert.equal(run({ action: 'move_task', ref: 'WEB-2', to: 'done', confidence: 'high' }, 'mueve WEB-20 a hecha').result, 'unresolved');
  });

  it('a key that is not in the space', () => {
    const out = run({ action: 'move_task', ref: 'WEB-99', to: 'done', confidence: 'high' }, 'WEB-99 a hecha');
    assert.equal(out.result, 'unresolved');
    assert.match(out.reason, /no WEB-99/);
  });

  it('a title fragment, without case or accents; one that matches two is ambiguous', () => {
    assert.equal(run({ action: 'move_task', ref: 'exportar el tablero a csv', to: 'done', confidence: 'high' }).action.args.id, 't3');
    assert.equal(run({ action: 'move_task', ref: 'La barra ⌘K no ABRE', to: 'done', confidence: 'high' }).action.args.id, 't1');
    const two = run({ action: 'move_task', ref: 'Exportar el tablero', to: 'done', confidence: 'high' });
    assert.equal(two.result, 'unresolved');
    assert.match(two.reason, /2 tasks/);
    assert.equal(run({ action: 'move_task', ref: 'nada parecido', to: 'done', confidence: 'high' }).result, 'unresolved');
  });
});

describe('resolving a ref by its words', () => {
  const TASKS = [
    { id: 'm1', key: 'PRIS-7', title: 'Migrar el estado de espacios a la BD', labels: [] },
    { id: 'm2', key: 'PRIS-8', title: 'Migrar los ajustes a la BD', labels: [] },
    { id: 'm3', key: 'PRIS-9', title: 'Exportar el estado del tablero', labels: [] },
    { id: 'm4', key: 'PRIS-10', title: 'Revisar el estado de la migración', labels: [] },
    { id: 'm5', key: 'PRIS-11', title: 'Migrar estado de usuarios a BD', labels: [] },
  ];
  const ids = (ref, phrase = '') => resolveRef(ref, phrase, TASKS).task?.id ?? null;

  it('every word that says something, in the title, in any order', () => {
    assert.equal(ids('migrar el estado de espacios a la BD'), 'm1');
    assert.equal(ids('migrar el estado de los espacios a la bd'), 'm1');
    assert.equal(ids('espacios: migrar estado'), 'm1');
  });

  it('what goes before the task is dropped', () => {
    assert.equal(ids('la de migrar los ajustes'), 'm2');
    assert.equal(ids('La tarea de migrar los ajustes a la BD'), 'm2');
    assert.equal(ids('el de exportar el estado del tablero'), 'm3');
    assert.equal(ids('lo de revisar el estado de la migración'), 'm4');
    assert.equal(ids('la que revisar estado migración'), 'm4');
  });

  it('more than one title with all the words is ambiguous, and says how many', () => {
    const out = resolveRef('migrar el estado a la BD', '', TASKS);
    assert.equal(out.task, undefined);
    assert.match(out.reason, /^2 tasks match/);
    assert.match(resolveRef('la de migrar a la BD', '', TASKS).reason, /^3 tasks match/);
  });

  it('one word that says something is not enough', () => {
    assert.equal(ids('de la BD'), null);
    assert.equal(ids('la tarea de la BD'), null);
    assert.equal(ids('tarea BD'), null);
  });

  it('a word the title lacks, or only part of a word, does not match', () => {
    assert.equal(ids('migrar el estado de espacios a postgres'), null);
    assert.equal(ids('migra estado espacios'), null);
  });

  it('a key the phrase does not say still bounces, even if the words would match', () => {
    const out = resolveRef('PRIS-7', 'migra el estado de espacios a la BD', TASKS);
    assert.match(out.reason, /does not say/);
  });

  it('without the lead, a piece only matches whole words: what is left does not land inside a word', () => {
    const board = [
      { id: 'w1', key: 'WEB-120', title: 'Cerrar WEB-120', labels: [] },
      { id: 'w2', key: null, title: 'Revisar la migración', labels: [] },
      { id: 'w3', key: null, title: 'Construir el informe', labels: [] },
      { id: 'w4', key: null, title: 'Capitalizar importes', labels: [] },
      { id: 'w5', key: null, title: 'Plan de pruebas', labels: [] },
    ];
    for (const ref of ['lo de CI', 'la de UI', 'lo de la API', 'la de de']) {
      assert.equal(resolveRef(ref, ref, board).task, undefined, ref);
    }
    // A key after a lead follows the rule of keys: WEB-12 is not WEB-120.
    assert.match(resolveRef('la WEB-12', 'cierra la WEB-12', board).reason, /no WEB-12/);
    assert.equal(resolveRef('la WEB-120', 'cierra la WEB-120', board).task.id, 'w1');
    assert.match(resolveRef('la WEB-120', 'cierra la de cerrar', board).reason, /does not say/);
  });

  it('the ref as said is tried before it loses its lead', () => {
    const board = [
      { id: 'b1', key: null, title: 'La barra lateral', labels: [] },
      { id: 'b2', key: null, title: 'Barra de progreso', labels: [] },
      { id: 'b3', key: null, title: 'La tarea', labels: [] },
    ];
    assert.equal(resolveRef('La barra', '', board).task.id, 'b1');
    assert.equal(resolveRef('la tarea', '', board).task.id, 'b3');
    assert.match(resolveRef('la de nada', '', board).reason, /^No task of this space matches/);
  });

  it('a phrase of the model that matches no task does not land on a wrong one', () => {
    for (const ref of ['la tarea', 'la de', 'el estado', 'migrar la BD de espacios y usuarios', 'exportar los ajustes', 'revisar la BD']) {
      assert.equal(ids(ref), null, ref);
    }
  });
});

describe('what is refused', () => {
  it('a tool outside ALLOWED, such as deleting or clearing the board', () => {
    assert.deepEqual(Object.keys(ALLOWED).sort(), ['kanban_add_comment', 'kanban_create_task', 'kanban_find_issues', 'kanban_move_task', 'kanban_update_task']);
    assert.match(checkAllowed('kanban_delete_task', { id: 't1', spaceId: 'sp-1' }), /not a tool/);
    assert.match(checkAllowed('kanban_clear_board', { spaceId: 'sp-1' }), /not a tool/);
    assert.match(checkAllowed('constructor', { spaceId: 'sp-1' }), /not a tool/);
  });

  it('fields a tool of ALLOWED does not take, or values it does not', () => {
    assert.match(checkAllowed('kanban_update_task', { id: 't1', title: 'x', spaceId: 'sp-1' }), /does not take title/);
    assert.match(checkAllowed('kanban_create_task', { title: 'x', type: 'note', spaceId: 'sp-1' }), /type/);
    assert.match(checkAllowed('kanban_move_task', { id: 't1', spaceId: 'sp-1' }), /needs to/);
    assert.equal(checkAllowed('kanban_move_task', { id: 't1', to: 'done', spaceId: 'sp-1' }), null);
  });

  it('actions the model may not give, or fields its action does not take', () => {
    for (const output of [
      { action: 'delete_task', ref: 'WEB-1', confidence: 'high' },
      { action: 'clear_board', confidence: 'high' },
      { action: 'create_task', title: 'x', type: 'bug', dueDate: '2027-01-01', confidence: 'high' },
      { action: 'tag_task', ref: 'WEB-1', labels: ['a'], mode: 'add', confidence: 'high' },
      { action: 'move_task', ref: 'WEB-1', confidence: 'high' },
      { action: 'none', confidence: 'sure' },
      { action: 'none' },
      { action: 'constructor', confidence: 'high' },
      { action: '__proto__', confidence: 'high' },
      { action: 'toString', confidence: 'high' },
    ]) {
      assert.equal(run(output, 'WEB-1').result, 'invalid', JSON.stringify(output));
    }
  });

  it('what is not one JSON object', () => {
    for (const raw of ['', 'move it', '[]', 'null', '{"action": "none", "confidence": "high"} trailing']) {
      assert.equal(parseModelOutput(raw).ok, false, raw);
      assert.equal(translate(raw, '', BOARD).result, 'invalid');
    }
  });
});

// ---------------------------------------------------------------------------
// The route, with a fake model on loopback
// ---------------------------------------------------------------------------

function call(port, method, url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port, method, path: url,
      headers: { ...(payload && { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }), ...headers },
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, json: data ? JSON.parse(data) : null }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/** An OpenAI-compatible API that answers what the test says, and keeps what it was asked. */
function fakeModel() {
  const fake = { requests: [], reply: '{"action": "none", "confidence": "high"}', status: 200, delayMs: 0 };
  fake.server = http.createServer((req, res) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => {
      fake.requests.push({ url: req.url, headers: req.headers, body: JSON.parse(data) });
      setTimeout(() => {
        res.writeHead(fake.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(fake.status === 200 ? { choices: [{ message: { role: 'assistant', content: fake.reply } }] } : { error: 'nope' }));
      }, fake.delayMs);
    });
  });
  return new Promise((resolve) => fake.server.listen(0, '127.0.0.1', () => resolve(fake)));
}

describe('POST /api/v1/command-bar/interpret', () => {
  let server, model, space, task, saved;
  const ENV = ['PRISM_COMMAND_BAR_MODEL_URL', 'PRISM_COMMAND_BAR_MODEL', 'PRISM_COMMAND_BAR_API_KEY', 'PRISM_COMMAND_BAR_TIMEOUT_MS', 'PRISM_COMMAND_BAR_GRAMMAR'];
  const interpret = (body, headers) => call(server.port, 'POST', '/api/v1/command-bar/interpret', body, headers);

  before(async () => {
    saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
    server = await startTestServer();
    model = await fakeModel();
    space = (await call(server.port, 'POST', '/api/v1/spaces', { name: 'Web', key: 'WEB' })).json;
    task = (await call(server.port, 'POST', `/api/v1/spaces/${space.id}/tasks`, { title: 'Documentar las herramientas del MCP', type: 'chore', labels: ['docs'] })).json;
  });
  after(async () => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    model.server.close();
    await server.close();
  });
  beforeEach(() => {
    process.env.PRISM_COMMAND_BAR_MODEL_URL = `http://127.0.0.1:${model.server.address().port}/v1`;
    delete process.env.PRISM_COMMAND_BAR_MODEL;
    delete process.env.PRISM_COMMAND_BAR_API_KEY;
    delete process.env.PRISM_COMMAND_BAR_TIMEOUT_MS;
    delete process.env.PRISM_COMMAND_BAR_GRAMMAR;
    Object.assign(model, { requests: [], status: 200, delayMs: 0 });
  });

  it('is off without a model configured, and says how to turn it on', async () => {
    delete process.env.PRISM_COMMAND_BAR_MODEL_URL;
    const res = await interpret({ spaceId: space.id, text: 'hola' });
    assert.equal(res.status, 404);
    assert.equal(res.json.error.code, 'COMMAND_BAR_MODEL_OFF');
    assert.match(res.json.error.message, /PRISM_COMMAND_BAR_MODEL_URL/);
    assert.equal(model.requests.length, 0);
  });

  it('sends the system prompt and the bare phrase to prism-2b, and suggests without running', async () => {
    process.env.PRISM_COMMAND_BAR_API_KEY = 'test-key';
    model.reply = answer({ action: 'tag_task', ref: task.key, labels: ['mcp'], confidence: 'high' });
    const text = `Etiqueta ${task.key} con mcp`;
    const res = await interpret({ spaceId: space.id, text }, { 'X-Prism-Request-Id': 'order-1' });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.result, 'ok');
    assert.deepEqual(res.json.action, { tool: 'kanban_update_task', args: { id: task.id, labels: ['docs', 'mcp'], spaceId: space.id } });
    assert.equal(res.json.confidence, 'high');
    assert.equal(typeof res.json.latencyMs, 'number');

    const [request] = model.requests;
    assert.equal(request.url, '/v1/chat/completions');
    assert.equal(request.headers.authorization, 'Bearer test-key');
    assert.equal(request.body.model, 'prism-2b');
    assert.deepEqual(request.body.messages, [{ role: 'system', content: fs.readFileSync(SYSTEM_PROMPT_PATH, 'utf8') }, { role: 'user', content: text }]);
    assert.equal('grammar' in request.body, false, 'no grammar unless PRISM_COMMAND_BAR_GRAMMAR=on');

    // Nothing ran: the issue keeps its labels.
    const after = (await call(server.port, 'GET', `/api/v1/spaces/${space.id}/tasks/${task.id}`)).json;
    assert.deepEqual(after.labels, ['docs']);

    const entry = server.store.getCommandBarEntry(res.json.id);
    assert.equal(entry.spaceId, space.id);
    assert.equal(entry.phrase, text);
    assert.equal(entry.rawOutput, model.reply);
    assert.equal(entry.result, 'ok');
    assert.equal(entry.confidence, 'high');
    assert.deepEqual(entry.proposed, res.json.action);
    assert.equal(entry.verdict, null);
    assert.equal(entry.requestId, 'order-1');
    assert.equal(typeof entry.actor, 'string');
  });

  it('sends the GBNF as grammar with PRISM_COMMAND_BAR_GRAMMAR=on', async () => {
    process.env.PRISM_COMMAND_BAR_GRAMMAR = 'on';
    model.reply = answer({ action: 'none', confidence: 'high' });
    const res = await interpret({ spaceId: space.id, text: 'hola' });
    assert.equal(res.status, 200);
    assert.equal(res.json.result, 'none');
    assert.equal(model.requests[0].body.grammar, fs.readFileSync(GRAMMAR_PATH, 'utf8'));
  });

  it('logs what it cannot resolve, and suggests nothing', async () => {
    model.reply = answer({ action: 'move_task', ref: 'PRIS-112', to: 'done', confidence: 'high' });
    const res = await interpret({ spaceId: space.id, text: 'Mueve a terminada la de documentar las herramientas' });
    assert.equal(res.status, 200);
    assert.equal(res.json.result, 'unresolved');
    assert.equal(res.json.action, null);
    assert.match(res.json.reason, /PRIS-112/);
    assert.equal(server.store.getCommandBarEntry(res.json.id).result, 'unresolved');
  });

  it('logs and refuses what is not valid', async () => {
    model.reply = 'Claro, la borro ahora mismo.';
    const res = await interpret({ spaceId: space.id, text: 'borra todo' });
    assert.equal(res.json.result, 'invalid');
    assert.equal(res.json.action, null);
    assert.equal(server.store.getCommandBarEntry(res.json.id).rawOutput, 'Claro, la borro ahora mismo.');
  });

  it('gives back the question of clarify, and logs none', async () => {
    model.reply = answer({ action: 'clarify', question: '¿Qué tarea?', confidence: 'low' });
    const clarify = await interpret({ spaceId: space.id, text: 'muévela' });
    assert.deepEqual([clarify.json.result, clarify.json.question, clarify.json.action], ['clarify', '¿Qué tarea?', null]);
    model.reply = answer({ action: 'none', confidence: 'high' });
    const none = await interpret({ spaceId: space.id, text: '¿qué tiempo hace?' });
    assert.equal(none.json.result, 'none');
    assert.equal(server.store.getCommandBarEntry(none.json.id).result, 'none');
  });

  it('stops waiting after the timeout, with a clear error, and logs it', async () => {
    process.env.PRISM_COMMAND_BAR_TIMEOUT_MS = '50';
    model.delayMs = 300;
    const res = await interpret({ spaceId: space.id, text: 'hola' });
    assert.equal(res.status, 504);
    assert.equal(res.json.error.code, 'COMMAND_BAR_MODEL_TIMEOUT');
    assert.match(res.json.error.message, /50 ms/);
    const entry = server.store.getCommandBarEntry(res.json.error.id);
    assert.equal(entry.result, 'model_error');
    assert.equal(entry.rawOutput, null);
  });

  it('an error of the model\'s API is a 502, logged', async () => {
    model.status = 500;
    const res = await interpret({ spaceId: space.id, text: 'hola' });
    assert.equal(res.status, 502);
    assert.equal(res.json.error.code, 'COMMAND_BAR_MODEL_ERROR');
    assert.equal(server.store.getCommandBarEntry(res.json.error.id).result, 'model_error');
  });

  it('a model that cannot be reached, or answers without a message, is a 502', async () => {
    process.env.PRISM_COMMAND_BAR_MODEL_URL = 'http://127.0.0.1:1';
    const unreachable = await interpret({ spaceId: space.id, text: 'hola' });
    assert.equal(unreachable.status, 502);
    assert.match(unreachable.json.error.message, /could not be reached/);
    process.env.PRISM_COMMAND_BAR_MODEL_URL = `http://127.0.0.1:${model.server.address().port}/v1`;
    model.reply = 42;
    const bad = await interpret({ spaceId: space.id, text: 'hola' });
    assert.equal(bad.status, 502);
    assert.match(bad.json.error.message, /without a message/);
    model.reply = answer({ action: 'none', confidence: 'high' });
  });

  it('refuses what is not a request', async () => {
    assert.equal((await interpret({ text: 'hola' })).status, 400);
    assert.equal((await interpret({ spaceId: space.id, text: '   ' })).status, 400);
    assert.equal((await interpret({ spaceId: space.id, text: 'x'.repeat(501) })).status, 400);
    assert.equal((await interpret({ spaceId: 'nope', text: 'hola' })).status, 404);
    assert.equal((await call(server.port, 'GET', '/api/v1/command-bar/interpret')).status, 405);
    assert.equal(model.requests.length, 0);
  });

  it('keeps what the person did with the suggestion, and only for a suggestion', async () => {
    const nothing = (await interpret({ spaceId: space.id, text: 'hola' })).json;
    const none = await call(server.port, 'POST', `/api/v1/command-bar/interpret/${nothing.id}/verdict`, { verdict: 'accepted' });
    assert.equal(none.status, 409);
    model.reply = answer({ action: 'find_issues', filters: { q: 'mcp' }, confidence: 'high' });
    const { id } = (await interpret({ spaceId: space.id, text: 'busca mcp' })).json;
    const verdict = (body) => call(server.port, 'POST', `/api/v1/command-bar/interpret/${id}/verdict`, body);
    assert.equal((await verdict({ verdict: 'maybe' })).status, 400);
    const res = await verdict({ verdict: 'edited' });
    assert.equal(res.status, 200);
    assert.equal(res.json.verdict, 'edited');
    assert.equal(server.store.getCommandBarEntry(id).verdict, 'edited');
    assert.equal((await call(server.port, 'POST', '/api/v1/command-bar/interpret/nope/verdict', { verdict: 'accepted' })).status, 404);
  });
});
