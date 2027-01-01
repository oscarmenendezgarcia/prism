'use strict';

/**
 * What the token of an agent may do, with no server: agentMayRequest, as runMayRequest is.
 * Run with: node --test tests/agent-permissions.test.js
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { agentMayRequest, mayRequest, otherWritesAllowed, runMayRequest } = require('../src/utils/permissions');

const agent = (role = 'member', spaceIds = null) => ({
  id: 'u1', name: 'Bea', role, viaToken: true,
  agent: { tokenId: 't1', harness: 'codex', harnessLabel: 'Codex', label: null, spaceIds },
});

const S = '/api/v1/spaces/web';
const T = `${S}/tasks/abc`;

describe('the rules Prism serves to agents', () => {
  test('the token of a run reads them too, and nobody writes them', () => {
    const run = { spaceId: 'web', taskId: 'abc', taskKey: 'WEB-1' };
    assert.equal(runMayRequest(run, 'GET', '/api/v1/agent-instructions'), true);
    assert.equal(runMayRequest(run, 'POST', '/api/v1/agent-instructions'), false);
    assert.equal(agentMayRequest(agent('member', ['web']), 'GET', '/api/v1/agent-instructions'), true);
    assert.equal(agentMayRequest(agent(), 'PUT', '/api/v1/agent-instructions'), false);
  });
});

describe('agentMayRequest', () => {
  test('reads the board, the issues and one issue of its spaces', () => {
    const user = agent();
    for (const path of [S, `${S}/board`, `${S}/issues`, `${S}/issues/labels`, `${S}/filters`, `${S}/tasks`, T, `${T}/history`, '/api/v1/spaces', '/api/v1/issues/WEB-1', '/api/v1/worker-harnesses', '/api/v1/agent-instructions']) {
      assert.equal(agentMayRequest(user, 'GET', path), true, `GET ${path}`);
    }
  });

  test('creates, updates, moves, comments, attaches and takes issues', () => {
    const user = agent();
    const allowed = [
      ['POST', `${S}/tasks`], ['PUT', T], ['PUT', `${T}/move`], ['PUT', `${T}/attachments`], ['PATCH', `${T}/attachments`],
      ['POST', `${T}/comments`], ['PATCH', `${T}/comments/c1`],
      ['POST', `${T}/claim`], ['POST', `${T}/progress`], ['POST', `${T}/block`], ['POST', `${T}/submit`], ['POST', `${T}/answer`],
      ['DELETE', `${T}/claim`],
    ];
    for (const [method, path] of allowed) assert.equal(agentMayRequest(user, method, path), true, `${method} ${path}`);
  });

  test('reads the artifacts of its spaces and uploads them, but never deletes one', () => {
    const user = agent('member', ['web']);
    for (const path of [`${S}/artifacts`, `${S}/artifacts/a1`, `${S}/artifacts/a1/content`, `${S}/artifacts/a1/text`]) {
      assert.equal(agentMayRequest(user, 'GET', path), true, `GET ${path}`);
    }
    assert.equal(agentMayRequest(user, 'POST', `${S}/artifacts`), true);
    assert.equal(agentMayRequest(user, 'DELETE', `${S}/artifacts/a1`), false);
    assert.equal(agentMayRequest(user, 'GET', '/api/v1/spaces/ops/artifacts/a1/content'), false);
    assert.equal(agentMayRequest(user, 'POST', '/api/v1/spaces/ops/artifacts'), false);
    assert.equal(agentMayRequest(agent('viewer'), 'POST', `${S}/artifacts`), false);
  });

  test('the legacy routes are the default space', () => {
    assert.equal(agentMayRequest(agent(), 'POST', '/api/v1/tasks/abc/claim'), true);
    assert.equal(agentMayRequest(agent('member', ['web']), 'POST', '/api/v1/tasks/abc/claim'), false);
    assert.equal(agentMayRequest(agent('member', ['default']), 'POST', '/api/v1/tasks/abc/claim'), true);
  });

  test('never deletes issues or spaces, clears a board, or runs the server agents', () => {
    const user = agent();
    for (const [method, path] of [
      ['DELETE', T], ['DELETE', `${S}/tasks`], ['DELETE', S], ['POST', '/api/v1/spaces'], ['PUT', S],
      ['POST', `${T}/run`], ['POST', `${T}/close`], ['POST', `${T}/pr`], ['PATCH', `${S}/tasks/bulk`],
    ]) assert.equal(agentMayRequest(user, method, path), false, `${method} ${path}`);
  });

  test('nothing of the ⌘K bar: its model and its log are for people', () => {
    for (const path of ['/api/v1/command-bar/interpret', '/api/v1/command-bar/interpret/i/verdict']) {
      assert.equal(agentMayRequest(agent(), 'POST', path), false, path);
      assert.equal(mayRequest({ id: 'u1', role: 'admin', run: { spaceId: 'web', taskId: 'abc', taskKey: null } }, 'POST', path), false, path);
      assert.equal(mayRequest({ id: 'u1', role: 'member', viaToken: true, readOnly: true }, 'POST', path), false, path);
    }
  });

  test('nothing about accounts, settings or the filters of the team', () => {
    const user = agent();
    for (const [method, path] of [
      ['GET', '/api/v1/tokens'], ['POST', '/api/v1/tokens'], ['DELETE', '/api/v1/tokens/x'], ['GET', '/api/v1/invites'], ['POST', '/api/v1/invites'],
      ['GET', '/api/v1/assignees/unlinked'], ['PATCH', '/api/v1/users/u2'], ['GET', '/api/v1/users/u2/reset-link'],
      ['PUT', `${S}/statuses`], ['PUT', `${S}/hooks`], ['PUT', `${S}/agents`],
      ['POST', `${S}/filters`], ['PUT', `${S}/filters/f1`], ['DELETE', `${S}/filters/f1`],
      ['GET', '/api/v1/runs/r1/diff'], ['GET', '/api/v1/harnesses'],
    ]) assert.equal(agentMayRequest(user, method, path), false, `${method} ${path}`);
  });

  test('only the spaces of its token', () => {
    const user = agent('member', ['web']);
    assert.equal(agentMayRequest(user, 'GET', `${S}/board`), true);
    assert.equal(agentMayRequest(user, 'POST', `${T}/claim`), true);
    assert.equal(agentMayRequest(user, 'GET', '/api/v1/spaces/ops/board'), false);
    assert.equal(agentMayRequest(user, 'POST', '/api/v1/spaces/ops/tasks/abc/claim'), false);
    // Both searches answer with what is in them (tests/agent-claims.test.js).
    for (const search of ['/api/v1/tasks/search', '/api/v1/artifacts/search']) {
      assert.equal(agentMayRequest(user, 'GET', search), true, search);
      assert.equal(agentMayRequest(user, 'POST', search), false, search);
    }
    assert.equal(agentMayRequest(user, 'GET', '/api/v1/spaces/ops/tasks/search'), false);
  });

  test('the token of a viewer only reads', () => {
    const user = agent('viewer');
    assert.equal(agentMayRequest(user, 'GET', `${S}/board`), true);
    assert.equal(agentMayRequest(user, 'POST', `${T}/claim`), false);
    assert.equal(agentMayRequest(user, 'POST', `${S}/tasks`), false);
  });

  test('otherWritesAllowed names the method that would do (PB-20)', () => {
    assert.deepEqual(otherWritesAllowed(agent(), 'POST', `${T}/move`), ['PUT']);
    assert.deepEqual(otherWritesAllowed(agent(), 'POST', '/api/v1/spaces'), []);
    assert.deepEqual(otherWritesAllowed(agent('viewer'), 'POST', `${T}/move`), []);
    assert.deepEqual(otherWritesAllowed(agent(), 'DELETE', T), [], 'nothing stands in for DELETE');
    assert.deepEqual(otherWritesAllowed(agent(), 'OPTIONS', T), [], 'only methods with a body');
    assert.deepEqual(otherWritesAllowed(agent(), 'POST', T), ['PUT'], 'and DELETE is never offered');
    const readOnly = { id: 'u1', role: 'member', viaToken: true, readOnly: true };
    assert.deepEqual(otherWritesAllowed(readOnly, 'POST', `${T}/move`), []);
    const run = { id: 'agent:r', role: 'agent', viaToken: true, run: { runId: 'r', spaceId: 'web', taskId: 'abc', taskKey: null } };
    assert.deepEqual(otherWritesAllowed(run, 'POST', `${T}/move`), []);
    assert.deepEqual(otherWritesAllowed(run, 'POST', T), ['PUT']);
  });

  test('mayRequest hands an agent to agentMayRequest, and a run token stays as it was', () => {
    assert.equal(mayRequest(agent(), 'DELETE', T), false);
    assert.equal(mayRequest(agent(), 'POST', `${T}/claim`), true);
    const run = { id: 'agent:r', role: 'agent', viaToken: true, run: { runId: 'r', spaceId: 'web', taskId: 'abc', taskKey: null } };
    assert.equal(mayRequest(run, 'POST', `${T}/claim`), false);
    assert.equal(mayRequest(run, 'POST', `${T}/comments`), true);
  });
});
