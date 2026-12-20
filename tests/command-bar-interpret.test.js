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
const { SYSTEM_PROMPT_PATH, modelConfig } = require('../src/services/commandBar/model');
const { checkAllowed, parseModelOutput, resolveRef, translate } = require('../src/services/commandBar/translate');

const SYSTEM_PROMPT_SHA256 = '1fdf6c4747e7e1ce3f5f223da4bf57fd17d2cfbc5e2a85e1360ce729f5872804';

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

describe('the flag', () => {
  it('is off without a URL, and takes the alias, key and timeout from the environment', () => {
    assert.equal(modelConfig({}), null);
    assert.equal(modelConfig({ PRISM_COMMAND_BAR_MODEL_URL: '  ' }), null);
    assert.deepEqual(modelConfig({ PRISM_COMMAND_BAR_MODEL_URL: 'http://llm:4000/v1/' }), { url: 'http://llm:4000/v1', model: 'prism-2b', apiKey: null, timeoutMs: 5000 });
    assert.deepEqual(
      modelConfig({ PRISM_COMMAND_BAR_MODEL_URL: 'http://llm', PRISM_COMMAND_BAR_MODEL: 'other', PRISM_COMMAND_BAR_API_KEY: 'k', PRISM_COMMAND_BAR_TIMEOUT_MS: '1500' }),
      { url: 'http://llm', model: 'other', apiKey: 'k', timeoutMs: 1500 },
    );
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

  it('a phrase of the model that matches no task does not land on a wrong one', () => {
    for (const ref of ['la tarea', 'la de', 'el estado', 'migrar la BD de espacios y usuarios', 'exportar los ajustes', 'revisar la BD']) {
      assert.equal(ids(ref), null, ref);
    }
  });
});
