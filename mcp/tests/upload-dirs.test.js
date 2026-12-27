/**
 * Where kanban_add_artifact may take a file from: the working directory, and the folders that whoever set
 * up the MCP server wrote in PRISM_UPLOAD_DIRS. No Prism is needed: what is allowed gets as far as asking it.
 */

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { linkSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'mcp-server.js');

let base;
const at = (...parts) => join(base, ...parts);
function write(...parts) {
  mkdirSync(dirname(at(...parts)), { recursive: true });
  writeFileSync(at(...parts), '# Report');
}

/** An MCP server that runs in `cwd` and lets agents upload from `dirs`: what it answers for each path, and what it says of the tool. */
async function ask(dirs, paths, { cwd = at('project'), home = homedir(), once = () => {} } = {}) {
  let stderr = '';
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER],
    cwd,
    // Nothing listens there: a file that is accepted ends in the error of who cannot reach Prism.
    env: { PATH: process.env.PATH, HOME: home, KANBAN_API_URL: 'http://127.0.0.1:9/api/v1', PRISM_UPLOAD_DIRS: dirs.join(delimiter) },
    stderr: 'pipe',
  });
  transport.stderr.on('data', (data) => { stderr += data; });
  const client = new Client({ name: 'test', version: '1' });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    // What changes on the disk with the server already running.
    once();
    const answers = [];
    for (const path of paths) {
      const { content } = await client.callTool({ name: 'kanban_add_artifact', arguments: { spaceId: 'space', path } });
      answers.push(content[0].text);
    }
    return { answers, description: tools.find(({ name }) => name === 'kanban_add_artifact').description, stderr };
  } finally {
    await client.close();
  }
}
const REFUSED = /FORBIDDEN_PATH/;

describe('the folders an agent may upload from', { timeout: 60_000 }, () => {
  before(() => {
    base = realpathSync(mkdtempSync(join(tmpdir(), 'prism-upload-dirs-')));
    write('project', 'here.md');
    write('project', '.out', 'hidden.md');
    write('plans', 'plan.md');
    write('plans', '.git', 'config.md');
    write('plans-old', 'old.md');
    write('elsewhere', 'secret.md');
    symlinkSync(at('elsewhere', 'secret.md'), at('plans', 'link.md'));
    write('plans', '..odd', 'odd.md');
    write('project', '.out', '.keys', 'key.md');
    symlinkSync(at('elsewhere'), at('plans', 'folder'));
    symlinkSync(at('plans', 'folder'), at('plans', 'chain'));
    symlinkSync(at('plans', '.git', 'config.md'), at('plans', 'to-hidden.md'));
    symlinkSync(at('plans', 'plan.md'), at('plans', 'to-plan.md'));
    linkSync(at('elsewhere', 'secret.md'), at('plans', 'hard.md'));
    symlinkSync(at('plans'), at('plans-link'));
    symlinkSync(homedir(), at('home-link'));
    write('homes', 'all.md');
    write('homes', 'ana', 'hers.md');
  });
  after(() => rmSync(base, { recursive: true, force: true }));

  it('are the working directory alone, unless there are others', async () => {
    const { answers: [here, plan], description } = await ask([], ['here.md', at('plans', 'plan.md')]);
    assert.doesNotMatch(here, REFUSED);
    assert.match(plan, REFUSED);
    assert.match(plan, /PRISM_UPLOAD_DIRS/);
    assert.doesNotMatch(description, /can also be/);
  });

  it('are also those of PRISM_UPLOAD_DIRS, and the agent is told', async () => {
    const { answers, description } = await ask([at('plans')], ['here.md', at('plans', 'plan.md'), '../plans/plan.md']);
    for (const answer of answers) assert.doesNotMatch(answer, REFUSED);
    assert.ok(description.includes(`can also be a file inside: ${at('plans')}.`), description);
  });

  it('give nothing hidden, nor what is outside them by another name', async () => {
    const { answers } = await ask([at('plans')], [at('plans', '.git', 'config.md'), at('plans', 'link.md'), `${at('plans')}/../elsewhere/secret.md`, at('plans-old', 'old.md'), at('elsewhere', 'secret.md'), at('plans')]);
    for (const answer of answers) assert.match(answer, REFUSED);
  });

  it('give nothing by a link to a folder, a chain of them, a link to what is hidden or a hard link', async () => {
    const { answers } = await ask([at('plans')], [at('plans', 'folder', 'secret.md'), at('plans', 'chain', 'secret.md'), at('plans', 'to-hidden.md'), at('plans', 'hard.md'), at('plans', '..odd', 'odd.md')]);
    for (const answer of answers) assert.match(answer, REFUSED);
  });

  it('count a link inside them, or to one of them, as what it points to', async () => {
    const { answers: [inside, through, outside] } = await ask([`${at('plans-link')}/`], [at('plans', 'to-plan.md'), at('plans-link', 'plan.md'), at('elsewhere', 'secret.md')]);
    assert.doesNotMatch(inside, REFUSED);
    assert.doesNotMatch(through, REFUSED);
    assert.match(outside, REFUSED);
  });

  it('can be a hidden one, when it is named', async () => {
    const hidden = '.out/hidden.md';
    assert.match((await ask([], [hidden])).answers[0], REFUSED);
    const { answers: [named, hiddenInIt] } = await ask([at('project', '.out')], [hidden, '.out/.keys/key.md']);
    assert.doesNotMatch(named, REFUSED);
    assert.match(hiddenInIt, REFUSED);
  });

  it('are never the home folder, one that holds it, or a path that is not whole', async () => {
    const { answers, stderr, description } = await ask([homedir(), dirname(homedir()), '/', '../plans', at('missing'), at('plans', 'plan.md')], [at('plans', 'plan.md')]);
    assert.match(answers[0], REFUSED);
    assert.equal(stderr.match(/PRISM_UPLOAD_DIRS: '/g)?.length, 6, stderr);
    assert.doesNotMatch(description, /can also be/);
  });

  it('are not the home folder by another name either', async () => {
    const { answers: [here, secret], stderr } = await ask([`${homedir()}/`, `${homedir()}/.`, at('home-link')], ['here.md', at('elsewhere', 'secret.md')]);
    assert.doesNotMatch(here, REFUSED);
    assert.match(secret, REFUSED);
    assert.equal(stderr.match(/PRISM_UPLOAD_DIRS: '/g)?.length, 3, stderr);
  });

  it('are not widened by one that is badly written, which does not spoil the others', async () => {
    const { answers: [plan, secret], stderr } = await ask(['~', '$HOME', ' ', '', at('plans'), `${at('plans')},${at('elsewhere')}`], [at('plans', 'plan.md'), at('elsewhere', 'secret.md')]);
    assert.doesNotMatch(plan, REFUSED);
    assert.match(secret, REFUSED);
    assert.equal(stderr.match(/PRISM_UPLOAD_DIRS: '/g)?.length, 3, stderr);
  });

  it('do not include the one it runs from when that holds the home folder', async () => {
    const { answers } = await ask([at('homes')], ['all.md', 'ana/hers.md'], { cwd: at('homes'), home: at('homes', 'ana') });
    for (const answer of answers) assert.match(answer, /runs from your home folder/);
  });

  it('are enough for a server that runs from the root', async () => {
    const { answers } = await ask([at('plans')], [at('plans', 'plan.md'), at('elsewhere', 'secret.md')], { cwd: '/' });
    assert.doesNotMatch(answers[0], REFUSED);
    assert.match(answers[1], REFUSED);
  });

  it('stay where they were when one is changed for a link to another place', async () => {
    const once = () => {
      renameSync(at('plans'), at('plans-moved'));
      symlinkSync(at('elsewhere'), at('plans'));
    };
    try {
      const { answers } = await ask([at('plans')], [at('plans', 'secret.md')], { once });
      assert.match(answers[0], REFUSED);
    } finally {
      unlinkSync(at('plans'));
      renameSync(at('plans-moved'), at('plans'));
    }
  });

  it('do not depend on the home folder that the environment says', async () => {
    const { answers: [here, root], stderr } = await ask(['/', userInfo().homedir], ['here.md', '/etc/hostname'], { home: at('no-home') });
    assert.doesNotMatch(here, REFUSED);
    assert.match(root, REFUSED);
    assert.equal(stderr.match(/PRISM_UPLOAD_DIRS: '/g)?.length, 2, stderr);
  });
});
