'use strict';

/**
 * GET /api/v1/command-bar/tools: what the ⌘K bar's model may call, as docs/command-bar-contract.md
 * says. Run with: node --test tests/command-bar-tools.test.js
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs     = require('fs');
const http   = require('http');

const { startTestServer } = require('./helpers/server');
const { ALLOWED, SCHEMA_PATH, buildCommandBarTools } = require('../src/services/commandBarTools');

function get(port, url, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(data) }));
    });
    req.on('error', reject);
    req.end();
  });
}

/** The contract's table, written out again on purpose: a field that slips into ALLOWED fails here. */
const CONTRACT = {
  kanban_create_task: ['title', 'type', 'description', 'assigned', 'priority', 'labels'],
  kanban_update_task: ['id', 'assigned', 'labels'],
  kanban_move_task:   ['id', 'to'],
  kanban_find_issues: ['status', 'assignee', 'type', 'priority', 'label', 'due', 'q', 'harness', 'sort', 'dir'],
  kanban_add_comment: ['taskId', 'text', 'type'],
};

describe('GET /api/v1/command-bar/tools', () => {
  let server, body;
  before(async () => {
    server = await startTestServer();
    const res = await get(server.port, '/api/v1/command-bar/tools');
    assert.equal(res.status, 200);
    body = res.json;
  });
  after(() => server.close());

  it('answers {version, tools}, with no model configured', () => {
    assert.deepEqual(Object.keys(body), ['version', 'tools']);
    assert.match(body.version, /^[0-9a-f]{12}$/);
  });

  it('has the tools of the contract, with only their fields', () => {
    assert.deepEqual(Object.fromEntries(body.tools.map((t) => [t.function.name, Object.keys(t.function.parameters.properties)])), CONTRACT);
    assert.deepEqual(Object.fromEntries(Object.entries(ALLOWED).map(([name, { fields }]) => [name, fields])), CONTRACT);
  });

  it('is in OpenAI tools format, with the descriptions of the MCP and no $ref', () => {
    const mcp = new Map(JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8')).map((t) => [t.function.name, t.function]));
    for (const tool of body.tools) {
      assert.equal(tool.type, 'function');
      assert.equal(tool.function.description, mcp.get(tool.function.name).description);
      assert.equal(tool.function.parameters.type, 'object');
    }
    assert.doesNotMatch(JSON.stringify(body), /"\$(ref|defs|schema)"/);
  });

  it('keeps required only for the fields that go out', () => {
    const required = Object.fromEntries(body.tools.map((t) => [t.function.name, t.function.parameters.required]));
    assert.deepEqual(required, {
      kanban_create_task: ['title', 'type'],
      kanban_update_task: ['id'],
      kanban_move_task:   ['id', 'to'],
      kanban_find_issues: undefined,
      kanban_add_comment: ['taskId', 'text'],
    });
  });

  it('a comment is only a note, and its field is type', () => {
    const comment = body.tools.find((t) => t.function.name === 'kanban_add_comment').function.parameters.properties;
    assert.deepEqual(comment.type.enum, ['note']);
    assert.equal(comment.comment_type, undefined);
  });

  it('version is the short sha256 of the tools array', () => {
    assert.equal(body.version, crypto.createHash('sha256').update(JSON.stringify(body.tools)).digest('hex').slice(0, 12));
  });

  it('only reads', async () => {
    assert.equal((await get(server.port, '/api/v1/command-bar/tools', 'POST')).status, 405);
  });
});

describe('the allowlist against a schema that drifted', () => {
  const schema = () => JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));

  it('fails loudly if a field of the contract is gone', () => {
    const drifted = schema();
    delete drifted.find((t) => t.function.name === 'kanban_move_task').function.parameters.properties.to;
    assert.throws(() => buildCommandBarTools(drifted), /kanban_move_task\.to/);
  });

  it('fails loudly if a tool of the contract is gone', () => {
    assert.throws(() => buildCommandBarTools(schema().filter((t) => t.function.name !== 'kanban_find_issues')), /kanban_find_issues/);
  });

  it('a new field in the MCP does not go out, and the version stays', () => {
    const before = buildCommandBarTools(schema());
    const grown = schema();
    grown.find((t) => t.function.name === 'kanban_create_task').function.parameters.properties.secret = { type: 'string' };
    assert.deepEqual(buildCommandBarTools(grown), before);
  });
});
