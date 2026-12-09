'use strict';

/**
 * The executor is off unless the server starts with PRISM_EXECUTOR=1: its routes answer
 * 404 EXECUTOR_DISABLED, and the rest of an issue works as before.
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http   = require('http');

delete process.env.PRISM_EXECUTOR;
const { startTestServer } = require('./helpers/server');

describe('a server without the executor', () => {
  let server;
  let space;
  let issue;

  function call(method, urlPath, body) {
    return new Promise((resolve, reject) => {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      const req = http.request({
        hostname: '127.0.0.1', port: server.port, path: `/api/v1${urlPath}`, method,
        headers: { 'Content-Type': 'application/json', ...(payload && { 'Content-Length': Buffer.byteLength(payload) }) },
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

  before(async () => {
    server = await startTestServer();
    space = (await call('POST', '/spaces', { name: 'Executor off' })).json;
    issue = (await call('POST', `/spaces/${space.id}/tasks`, { title: 'An issue', type: 'chore' })).json;
  });

  after(() => server.close());

  test('answers 404 EXECUTOR_DISABLED on every route of the executor', async () => {
    const routes = [
      ['POST', `/spaces/${space.id}/tasks/${issue.id}/run`],
      ['POST', `/spaces/${space.id}/tasks/${issue.id}/request-changes`],
      ['POST', `/spaces/${space.id}/tasks/${issue.id}/close`],
      ['POST', `/spaces/${space.id}/tasks/${issue.id}/pr`],
      ['GET', `/spaces/${space.id}/task-runs`],
      ['GET', '/runs/r1/diff'],
      ['GET', '/runs/r1/log'],
      ['POST', '/runs/r1/stop'],
      ['POST', '/runs/r1/resume'],
      ['PUT', `/spaces/${space.id}/agents`],
      ['PUT', `/spaces/${space.id}/hooks`],
      ['GET', '/harnesses'],
    ];
    for (const [method, urlPath] of routes) {
      const res = await call(method, urlPath, method === 'POST' ? {} : undefined);
      assert.equal(res.status, 404, `${method} ${urlPath}`);
      assert.equal(res.json.error.code, 'EXECUTOR_DISABLED', `${method} ${urlPath}`);
    }
  });

  test('an issue still moves and is deleted, with no run to guard it', async () => {
    const moved = await call('PUT', `/spaces/${space.id}/tasks/${issue.id}/move`, { to: 'in-progress' });
    assert.equal(moved.status, 200, JSON.stringify(moved.json));
    const deleted = await call('DELETE', `/spaces/${space.id}/tasks/${issue.id}`);
    assert.equal(deleted.status, 200, JSON.stringify(deleted.json));
  });
  test('a run left from an earlier version does not lock its issue', async () => {
    const other = (await call('POST', `/spaces/${space.id}/tasks`, { title: 'Had a run', type: 'chore' })).json;
    const now = new Date().toISOString();
    server.store.upsertRun({
      runId: 'old-run', spaceId: space.id, taskId: other.id, status: 'blocked', direct: true, createdAt: now, updatedAt: now,
      agentConfig: { cliTool: 'claude' }, agent: { status: 'completed', cliTool: 'claude' }, blockedReason: { commentId: 'c', text: 'Which?' },
    });
    assert.equal((await call('PUT', `/spaces/${space.id}/tasks/${other.id}/move`, { to: 'done' })).status, 200);
    assert.equal((await call('DELETE', `/spaces/${space.id}/tasks/${other.id}`)).status, 200);
  });
});
