'use strict';

/**
 * Versions of a document: an upload that replaces an artifact is its next version. The library
 * and the cards show the last one, and whoever reads an old one is told.
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { startTestServer } = require('./helpers/server');
const { addArtifact } = require('./helpers/artifacts');
const { createStore } = require('../src/services/store');

describe('versions of a document', () => {
  let server;
  let n = 0;
  const call = async (method, url, body) => {
    const res = await fetch(`http://127.0.0.1:${server.port}/api/v1/spaces/default${url}`, {
      method, body, ...(typeof body === 'string' && url.startsWith('/tasks') && { headers: { 'Content-Type': 'application/json' } }),
    });
    return { status: res.status, json: await res.json() };
  };
  const upload = async (name, text, query = {}, status = 201) => {
    const res = await call('POST', `/artifacts?${new URLSearchParams({ name, ...query })}`, text);
    assert.equal(res.status, status, JSON.stringify(res.json));
    return status < 300 ? res.json.artifact : res.json.error;
  };
  const get = async (id) => (await call('GET', `/artifacts/${id}`)).json;
  const list = async (query = '') => (await call('GET', `/artifacts${query}`)).json;
  const newTask = async (fields = {}) => (await call('POST', '/tasks', JSON.stringify({ title: 'A step', type: 'chore', ...fields }))).json;
  /** A document of its own for a test, with as many versions as texts. */
  const documentOf = async (count, query = {}) => {
    const versions = [];
    const name = `plan-${n += 1}.md`;
    for (let v = 1; v <= count; v += 1) versions.push(await upload(name, `${name} v${v}`, { ...query, ...(v > 1 && { replaces: versions.at(-1).id }) }));
    return versions;
  };

  before(async () => { server = await startTestServer(); });
  after(() => server.close());

  test('what replaces an artifact is its next version, and each says which is the last', async () => {
    const [one, two, three] = await documentOf(3);
    assert.deepEqual([one.version, two.version, three.version], [1, 2, 3]);
    assert.equal(one.replacedBy, null, 'nothing had replaced it when it was uploaded');
    const old = await get(one.id);
    assert.deepEqual([old.replacedBy.id, old.replacedBy.version], [three.id, 3]);
    assert.deepEqual(old.versions.map((v) => v.id), [three.id, two.id, one.id]);
    assert.equal((await get(three.id)).replacedBy, null);
    const text = (await call('GET', `/artifacts/${two.id}/text`)).json;
    assert.deepEqual([text.version, text.replacedBy.id], [2, three.id]);
  });

  test('the list has the last version of each document', async () => {
    const [one, two] = await documentOf(2);
    const ids = (await list()).artifacts.map((a) => a.id);
    assert.ok(ids.includes(two.id) && !ids.includes(one.id));
  });

  test('a document has one line of versions', async () => {
    const [one, two] = await documentOf(2);
    const [other, otherNext] = await documentOf(2);
    const late = await upload('late.md', 'late', { replaces: one.id }, 409);
    assert.equal(late.code, 'VERSION_CONFLICT');
    assert.match(late.message, new RegExp(two.id), 'it says which one to replace');
    // The bytes of an earlier version, of the very same one, or of another document with versions.
    for (const [text, replaces] of [[`${one.name} v1`, two.id], [`${two.name} v2`, two.id], [`${other.name} v1`, two.id]]) {
      assert.equal((await upload('again.md', text, { replaces }, 409)).code, 'VERSION_CONFLICT', text);
    }
    assert.equal((await upload('x.md', 'x', { replaces: 'nope' }, 404)).code, 'ARTIFACT_NOT_FOUND');
    assert.deepEqual((await get(two.id)).versions.map((v) => v.id), [two.id, one.id]);
    assert.deepEqual((await get(other.id)).versions.map((v) => v.id), [otherNext.id, other.id]);
  });

  test('a refused upload leaves nothing behind', async () => {
    const [one] = await documentOf(2);
    const before = (await list()).used;
    await upload('late.md', 'never kept', { replaces: one.id }, 409);
    assert.equal((await list()).used, before);
  });

  test('the same upload twice is one version', async () => {
    const [one, two] = await documentOf(2);
    const again = await upload(two.name, `${two.name} v2`, { replaces: one.id }, 200);
    assert.deepEqual([again.id, again.version], [two.id, 2]);
  });

  test('a document already uploaded on its own becomes the next version when it says so', async () => {
    const first = await upload('evals.md', 'evals 1');
    const res = await call('POST', '/artifacts?name=evals.md', 'evals 2');
    assert.deepEqual(res.json.sameName.map((s) => s.id), [first.id]);
    const joined = await upload('evals.md', 'evals 2', { replaces: first.id }, 200);
    assert.deepEqual([joined.id, joined.version], [res.json.artifact.id, 2]);
    // The name is that of one document now: only its last version is another one with that name.
    assert.deepEqual((await call('POST', '/artifacts?name=evals.md', 'evals 3')).json.sameName.map((s) => s.id), [joined.id]);
  });

  test('a document that becomes a version brings its issues, and may be a result too', async () => {
    const [one] = await documentOf(1);
    const loose = await upload('loose.md', 'loose');
    const from = await newTask({ sourceArtifactId: loose.id });
    const maker = await newTask();
    const joined = await upload('loose.md', 'loose', { replaces: one.id, taskId: maker.id, as: 'result' }, 200);
    assert.deepEqual([joined.id, joined.version, joined.resultOf], [loose.id, 2, maker.id]);
    assert.deepEqual((await get(one.id)).cards.tasks.map((t) => t.id), [from.id]);
  });

  test('it replaces only documents of its own space', async () => {
    const [one] = await documentOf(1);
    const space = await (await fetch(`http://127.0.0.1:${server.port}/api/v1/spaces`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Other' }),
    })).json();
    const res = await fetch(`http://127.0.0.1:${server.port}/api/v1/spaces/${space.id}/artifacts?name=a.md&replaces=${one.id}`, { method: 'POST', body: 'a' });
    assert.deepEqual([res.status, (await res.json()).error.code], [404, 'ARTIFACT_NOT_FOUND']);
  });

  test('the issues of a document are those of all its versions', async () => {
    const [one] = await documentOf(1);
    const early = await newTask({ sourceArtifactId: one.id });
    const two = await upload('plan-b.md', `${one.name} revised`, { replaces: one.id });
    const later = await newTask({ sourceArtifactId: two.id });
    for (const id of [one.id, two.id]) assert.deepEqual((await get(id)).cards.tasks.map((t) => t.id), [early.id, later.id]);
    assert.equal((await list()).artifacts.find((a) => a.id === two.id).cards.total, 2);
    // Each issue keeps the version it came from, and says which one replaced it.
    const { source } = (await call('GET', `/tasks/${early.id}`)).json;
    assert.deepEqual(source, { id: one.id, name: one.name, mime: 'text/markdown', size: one.size, version: 1, replacedBy: { id: two.id, name: 'plan-b.md', version: 2 } });
    assert.equal((await call('GET', `/tasks/${later.id}`)).json.source.replacedBy, null);
    // The list of issues and the board say the same.
    const listed = (await call('GET', '/issues')).json.tasks.find((t) => t.id === early.id);
    const { columns } = (await call('GET', '/board')).json;
    const onBoard = Object.values(columns).flatMap((c) => c.tasks).find((t) => t.id === early.id);
    assert.deepEqual([listed.source, onBoard.source], [source, source]);
  });

  test('an issue shows one result for each document, and where that document is now', async () => {
    const task = await newTask();
    const [, two] = await documentOf(2, { taskId: task.id, as: 'result' });
    assert.deepEqual((await list(`?taskId=${task.id}`)).artifacts.map((a) => [a.id, a.replacedBy]), [[two.id, null]]);
    assert.equal((await call('GET', `/tasks/${task.id}`)).json.resultCount, 1);
    const other = await newTask();
    const three = await upload(two.name, 'by another issue', { replaces: two.id, taskId: other.id, as: 'result' });
    const [mine] = (await list(`?taskId=${task.id}`)).artifacts;
    assert.deepEqual([mine.id, mine.replacedBy.id], [two.id, three.id]);
  });

  test('what an issue produced says the last version of the document it came from', async () => {
    const [one] = await documentOf(1);
    const task = await newTask({ sourceArtifactId: one.id });
    const result = await upload('report.md', `report of ${one.name}`, { taskId: task.id, as: 'result' });
    const two = await upload(one.name, `${one.name} again`, { replaces: one.id });
    const { source } = (await get(result.id)).producer;
    assert.deepEqual([source.id, source.total], [two.id, 1]);
  });

  test('without its last version, a document is at the one before', async () => {
    const [one, two, three] = await documentOf(3);
    assert.equal((await call('DELETE', `/artifacts/${three.id}`)).status, 200);
    assert.equal((await get(two.id)).replacedBy, null);
    assert.equal((await call('DELETE', `/artifacts/${one.id}`)).status, 200);
    assert.deepEqual((await get(two.id)).versions.map((v) => v.version), [2]);
    assert.equal((await upload(two.name, 'a new third', { replaces: two.id })).version, 3);
  });

  test('deleting a document takes all its versions, and what they weighed', async () => {
    const { used } = await list();
    const versions = await documentOf(3);
    const res = await call('DELETE', `/artifacts/${versions[2].id}?versions=all`);
    assert.deepEqual([res.status, res.json.deleted.id, res.json.versions], [200, versions[2].id, 3]);
    for (const { id } of versions) assert.equal((await call('GET', `/artifacts/${id}`)).status, 404);
    assert.equal((await list()).used, used);
  });

  test('a document is not deleted while issues come from any of its versions, and it says which', async () => {
    const versions = await documentOf(3);
    const first = await newTask({ sourceArtifactId: versions[0].id });
    const second = await newTask({ sourceArtifactId: versions[1].id });
    const { status, json: { error } } = await call('DELETE', `/artifacts/${versions[2].id}?versions=all`);
    assert.deepEqual([status, error.code], [409, 'ARTIFACT_IN_USE']);
    assert.ok(error.message.includes(first.key) && error.message.includes(second.key), error.message);
    assert.equal((await get(versions[2].id)).versions.length, 3, 'nothing went');
    // Its last version alone has none.
    assert.equal((await call('DELETE', `/artifacts/${versions[2].id}`)).status, 200);
    assert.equal((await get(versions[0].id)).replacedBy.id, versions[1].id);
  });

  test('a document that has a version its reader did not see is not deleted', async () => {
    const [one, two] = await documentOf(2);
    const { status, json } = await call('DELETE', `/artifacts/${one.id}?versions=all`);
    assert.deepEqual([status, json.error.code], [409, 'VERSION_CONFLICT']);
    assert.equal((await get(two.id)).versions.length, 2);
  });

  test('deleting one version goes to the history of the issue that made it, which keeps the others', async () => {
    const maker = await newTask();
    const [one, two] = await documentOf(2, { taskId: maker.id, as: 'result' });
    assert.equal((await call('DELETE', `/artifacts/${two.id}`)).status, 200);
    const { history } = (await call('GET', `/tasks/${maker.id}/history`)).json;
    assert.deepEqual([history[0].field, history[0].oldValue, history[0].newValue], ['artifact', two.name, null]);
    assert.deepEqual((await list(`?taskId=${maker.id}`)).artifacts.map((a) => a.id), [one.id]);
  });

  test('a refusal names the first ten issues, and says how many more there are', async () => {
    const [plan] = await documentOf(1);
    const tasks = [];
    for (let i = 0; i < 12; i += 1) tasks.push(await newTask({ sourceArtifactId: plan.id }));
    const { message } = (await call('DELETE', `/artifacts/${plan.id}?versions=all`)).json.error;
    assert.ok(message.includes(`${tasks[9].key} and 2 more.`), message);
  });

  test('each issue that made some of a document keeps in its history that it was deleted', async () => {
    const [maker, other] = [await newTask(), await newTask()];
    const [, two] = await documentOf(2, { taskId: maker.id, as: 'result' });
    const three = await upload('final.md', `${two.name} final`, { replaces: two.id, taskId: other.id, as: 'result' });
    assert.deepEqual((await get(three.id)).versions.map((v) => v.producer?.key), [other.key, maker.key, maker.key]);
    assert.equal((await call('DELETE', `/artifacts/${three.id}?versions=all`)).status, 200);
    for (const [task, name] of [[maker, two.name], [other, 'final.md']]) {
      const { history } = (await call('GET', `/tasks/${task.id}/history`)).json;
      assert.deepEqual(history.filter((h) => h.field === 'artifact' && h.newValue === null).map((h) => h.oldValue), [name]);
      assert.equal((await call('GET', `/tasks/${task.id}`)).json.resultCount, undefined);
    }
  });
});

test('artifacts from before versions are each the first of their document', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-test-versions-'));
  try {
    const old = createStore(dir);
    old.upsertSpace({ id: 's', name: 'S', key: 'S', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
    const { artifact } = addArtifact(old, { spaceId: 's', name: 'a.md', bytes: Buffer.from('a'), createdBy: 'Pam' });
    old.close();
    const db = new Database(path.join(dir, 'prism-2.db'));
    db.exec('DROP INDEX idx_artifacts_doc; ALTER TABLE artifacts DROP COLUMN doc_id; ALTER TABLE artifacts DROP COLUMN version');
    db.close();
    const store = createStore(dir);
    const found = store.artifacts.get('s', artifact.id);
    assert.deepEqual([found.documentId, found.version, found.replacedBy], [artifact.id, 1, null]);
    assert.equal(addArtifact(store, { spaceId: 's', name: 'a.md', bytes: Buffer.from('b'), createdBy: 'Pam', replaces: artifact.id }).artifact.version, 2);
    assert.equal(store.artifacts.count('s'), 1, 'two versions are one document');
    store.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
