/**
 * What the MCP server does when an agent does not say in which space, or gives a parameter the
 * tool does not have: it says so, and nothing lands in the default space unseen.
 *
 * Run: node --test mcp/tests/space-and-params.test.js
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const { startTestServer } = createRequire(import.meta.url)('../../tests/helpers/server.js');
const MCP_SERVER = fileURLToPath(new URL('../mcp-server.js', import.meta.url));

let prism;
let client;

/** Calls a tool: { data } with what it gives, or { error } with what it says. */
async function call(name, args) {
  const { isError, content: [{ text }] } = await client.callTool({ name, arguments: args });
  return isError ? { error: text } : { data: JSON.parse(text) };
}

const issuesOf = async (spaceId) => (await call('kanban_find_issues', { spaceId })).data.tasks.map((t) => t.title);

before(async () => {
  prism = await startTestServer();
  client = new Client({ name: 'test-client', version: '1.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [MCP_SERVER],
    env: { ...process.env, KANBAN_API_URL: `http://localhost:${prism.port}/api/v1` },
    stderr: 'ignore',
  }));
});

after(async () => {
  await client.close();
  await prism.close();
});

// In order: the first has one space, and the rest several.
describe('with one space', () => {
  it('creates, uploads and clears without saying which', async () => {
    assert.equal((await call('kanban_create_task', { title: 'Alone', type: 'chore' })).data.title, 'Alone');
    assert.equal((await call('kanban_add_artifact', { name: 'plan.md', content: '# Plan' })).data.created, true);
    assert.equal((await call('kanban_clear_board', {})).data.deleted, 1);
  });
});

describe('with several spaces', () => {
  let infra;
  before(async () => {
    infra = (await call('kanban_create_space', { name: 'Infra' })).data;
    await call('kanban_create_task', { title: 'Of General', type: 'chore', spaceId: 'default' });
  });

  it('what creates or clears without a space is refused, with the ids to choose from', async () => {
    for (const [name, args] of [
      ['kanban_create_task', { title: 'Lost', type: 'chore' }],
      ['kanban_create_task', { title: 'Lost', type: 'chore', spaceId: '' }],
      ['kanban_add_artifact', { name: 'lost.md', content: '# Lost' }],
      ['kanban_clear_board', {}],
    ]) {
      const { error } = await call(name, args);
      assert.match(error ?? '', /^Error \[SPACE_REQUIRED\]: Nothing was done/, name);
      assert.match(error, /`spaceId`/);
      assert.ok(error.includes(`"${infra.id}" is the space "Infra" (${infra.key})`), error);
      assert.ok(error.includes('"default" is the space "General"'), error);
    }
    assert.deepEqual(await issuesOf('default'), ['Of General']);
  });

  it('creates in the one it is told', async () => {
    assert.ok((await call('kanban_create_task', { title: 'Of Infra', type: 'chore', spaceId: infra.id })).data.id);
    assert.deepEqual(await issuesOf(infra.id), ['Of Infra']);
  });

  it('reads, and what names an issue, still take the default space', async () => {
    const [issue] = (await call('kanban_find_issues', {})).data.tasks;
    assert.equal(issue.title, 'Of General');
    assert.ok((await call('kanban_list_tasks', {})).data.todo.length);
    assert.equal((await call('kanban_move_task', { id: issue.id, to: 'in-progress' })).data.to, 'in-progress');
    assert.ok((await call('kanban_update_task', { id: issue.id, priority: 'high' })).data.id);
  });

  it('a parameter it does not have is refused, with the right name', async () => {
    const { error } = await call('kanban_create_task', { title: 'Lost', type: 'chore', space_id: infra.id });
    assert.match(error, /There is no parameter `space_id`: use `spaceId` \(Id \(not the name\) of the space .*\)\. Nothing was done\. kanban_create_task takes: title, type, .*spaceId\.$/);
    assert.deepEqual(await issuesOf('default'), ['Of General']);
  });

  it('knows what was meant, also in the tools that read or name an issue', async () => {
    for (const [name, args, meant] of [
      ['kanban_find_issues', { space: 'Infra' }, 'use `spaceId`'],
      ['kanban_list_tasks', { space_id: infra.id }, 'use `spaceId`'],
      ['kanban_claim_task', { task_id: 'INF-1', spaceId: infra.id }, 'use `id`'],
      ['kanban_submit_task', { id: 'INF-1', spaceid: infra.id, summary: 'x' }, 'use `spaceId`'],
      ['kanban_add_artifact', { task_id: 'INF-1', name: 'a.md', content: 'x' }, 'use `taskId`'],
      ['kanban_find_issues', { labels: ['ui'], Label: ['ui'] }, '`Label`: use `label`.'],
    ]) {
      const { error } = await call(name, args);
      assert.ok(error?.includes(meant), `${name}: ${error}`);
    }
    // Nothing like it: which ones there are is all it can say.
    const { error } = await call('kanban_find_issues', { spaceId: infra.id, colour: 'red' });
    assert.match(error, /There is no parameter `colour`\. Nothing was done\. kanban_find_issues takes: status, /);
  });

  it('a tool without parameters ignores them: some clients always send one', async () => {
    assert.equal((await call('kanban_list_spaces', { random_string: '' })).data.length, 2);
  });
});
