'use strict';

/**
 * Artifacts of a space: upload, the same bytes twice, limits, the headers of their bytes, the
 * text agents read, and the tasks that come from them or produce them.
 * Run with: node --test tests/artifacts.test.js
 */

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const { startTestServer } = require('./helpers/server');
const { addArtifact } = require('./helpers/artifacts');
const { BYTES_HEADERS } = require('../src/handlers/artifacts');
const { htmlToText, cleanName } = require('../src/services/artifacts');
const { createStore } = require('../src/services/store');

function call(port, method, url, { body, raw, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const payload = raw ?? (body === undefined ? null : Buffer.from(JSON.stringify(body)));
    const req = http.request({
      host: '127.0.0.1', port, method, path: url,
      headers: {
        ...(payload && { 'Content-Type': raw ? 'application/octet-stream' : 'application/json', 'Content-Length': payload.length }),
        ...headers,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buffer.toString('utf8')); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, buffer, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

const HTML = '<!doctype html><html><head><style>body{color:red}</style><script>fetch("/api/v1/tokens")</script></head>'
  + '<body><h1>Prism &middot; Artifacts</h1><p>Uno &amp; dos</p><ul><li>Primero</li><li>Segundo</li></ul></body></html>';

describe('artifacts of a space', () => {
  let server;
  let api;
  const A = '/api/v1/spaces/default/artifacts';
  const upload = (name, bytes, query = '') => api('POST', `${A}?name=${encodeURIComponent(name)}${query}`, { raw: Buffer.from(bytes) });
  const newTask = async (extra = {}) => (await api('POST', '/api/v1/spaces/default/tasks', { body: { title: 'Una tarea', type: 'feature', ...extra } })).json;

  before(async () => {
    server = await startTestServer();
    api = (...args) => call(server.port, ...args);
  });
  after(() => server.close());

  test('an upload keeps the document, typed by its name', async () => {
    const res = await upload('plan.html', HTML);
    assert.equal(res.status, 201);
    assert.equal(res.json.created, true);
    assert.equal(res.json.artifact.name, 'plan.html');
    assert.equal(res.json.artifact.mime, 'text/html');
    assert.equal(res.json.artifact.view, 'html');
    assert.equal(res.json.artifact.size, Buffer.byteLength(HTML));
    assert.deepEqual(res.json.sameName, []);
  });

  test('the same bytes again are the same artifact', async () => {
    const first = await upload('same.md', '# Hola');
    const again = await upload('otro-nombre.md', '# Hola');
    assert.equal(again.status, 200);
    assert.equal(again.json.created, false);
    assert.equal(again.json.artifact.id, first.json.artifact.id);
  });

  test('a new document with the name of another is a new artifact, and the upload says so', async () => {
    const first = await upload('notas.md', 'uno');
    const second = await upload('notas.md', 'dos');
    assert.equal(second.status, 201);
    assert.notEqual(second.json.artifact.id, first.json.artifact.id);
    assert.deepEqual(second.json.sameName.map((a) => a.id), [first.json.artifact.id]);
  });

  test('only the kinds of file on the list, with a name, not empty, and 5 MB at most', async () => {
    assert.equal((await upload('script.sh', 'rm -rf /')).status, 415);
    assert.equal((await upload('sin-extension', 'x')).status, 415);
    assert.equal((await api('POST', A, { raw: Buffer.from('x') })).status, 400);
    assert.equal((await upload('vacio.txt', '')).status, 400);
    const big = await upload('grande.txt', Buffer.alloc(5 * 1024 * 1024 + 1, 'a'));
    assert.equal(big.status, 413);
    assert.equal(big.json.error.code, 'PAYLOAD_TOO_LARGE');
  });

  test('a name loses its folders and control characters', () => {
    assert.equal(cleanName('../../etc/passwd.txt'), 'passwd.txt');
    assert.equal(cleanName('C:\\Users\\x\\plan.md'), 'plan.md');
    assert.equal(cleanName('a\u0000b\nc.md'), 'abc.md');
  });

  test('a space has a quota', async () => {
    const before = process.env.PRISM_ARTIFACTS_SPACE_MB;
    process.env.PRISM_ARTIFACTS_SPACE_MB = '0.00001';
    try {
      const res = await upload('cuota.txt', 'no cabe en un espacio tan pequeño');
      assert.equal(res.status, 507);
      assert.equal(res.json.error.code, 'QUOTA_EXCEEDED');
    } finally {
      if (before === undefined) delete process.env.PRISM_ARTIFACTS_SPACE_MB;
      else process.env.PRISM_ARTIFACTS_SPACE_MB = before;
    }
  });

  test('a space has a number of artifacts, not only a weight: a thousand one-byte files are not free', async () => {
    const before = process.env.PRISM_ARTIFACTS_SPACE_COUNT;
    process.env.PRISM_ARTIFACTS_SPACE_COUNT = '3';
    try {
      const res = await upload('cuenta.txt', 'x');
      assert.equal(res.status, 507);
      assert.match(res.json.error.message, /3 artifacts at most/);
    } finally {
      if (before === undefined) delete process.env.PRISM_ARTIFACTS_SPACE_COUNT;
      else process.env.PRISM_ARTIFACTS_SPACE_COUNT = before;
    }
  });

  test('the list is the newest first, and says when it left older ones out', async () => {
    const res = await api('GET', A);
    assert.equal(res.status, 200);
    assert.equal(typeof res.json.truncated, 'boolean');
    const dates = res.json.artifacts.map((a) => a.createdAt);
    assert.deepEqual(dates, dates.slice().sort().reverse());
  });

  test('its bytes come with every header that keeps them from acting as Prism', async () => {
    const { json } = await upload('hostil.html', `${HTML}<!-- hostil -->`);
    const res = await api('GET', `${A}/${json.artifact.id}/content`);
    assert.equal(res.status, 200);
    for (const [name, value] of Object.entries(BYTES_HEADERS)) {
      assert.equal(res.headers[name.toLowerCase()], value, name);
    }
    // No scripts, no network and no frame, should a browser show it all the same.
    assert.match(res.headers['content-security-policy'], /^sandbox; default-src 'none';/);
    assert.doesNotMatch(res.headers['content-security-policy'], /allow-|script-src/);
    assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(res.buffer.toString('utf8'), `${HTML}<!-- hostil -->`);
  });

  test('a PDF is a download, and a name that is not ASCII survives', async () => {
    const { json } = await upload('diseño final.pdf', '%PDF-1.4 fake');
    const res = await api('GET', `${A}/${json.artifact.id}/content`);
    assert.equal(res.headers['content-type'], 'application/pdf');
    assert.match(res.headers['content-disposition'], /^attachment; filename="dise_o final.pdf"; filename\*=UTF-8''dise%C3%B1o%20final.pdf$/);
  });

  test('agents read the words of an HTML document, by pages, and the raw HTML if they ask', async () => {
    const { json } = await upload('texto.html', HTML.replace('Uno', 'Texto'));
    const res = await api('GET', `${A}/${json.artifact.id}/text`);
    assert.equal(res.status, 200);
    assert.equal(res.json.text, 'Prism · Artifacts\n\nTexto & dos\n\n- Primero\n- Segundo');
    assert.equal(res.json.nextOffset, null);
    const page = await api('GET', `${A}/${json.artifact.id}/text?offset=0&limit=5`);
    assert.equal(page.json.text, 'Prism');
    assert.equal(page.json.nextOffset, 5);
    const raw = await api('GET', `${A}/${json.artifact.id}/text?raw=1`);
    assert.match(raw.json.text, /<script>/);
  });

  test('an image has no text', async () => {
    const { json } = await upload('foto.png', '\x89PNG fake');
    assert.equal((await api('GET', `${A}/${json.artifact.id}/text`)).status, 415);
  });

  test('htmlToText drops scripts, styles and comments', () => {
    assert.equal(htmlToText('<style>x</style><script>alert(1)</script><!-- c --><p>a&#33;&#x41;</p>'), 'a!A');
    assert.equal(htmlToText('<p>a</p><script>never closed'), 'a');
    assert.equal(htmlToText('<p>a</p><!-- never closed'), 'a');
    // The patterns that end at a '>' end at the end of the text too, without changing what comes out.
    assert.equal(htmlToText('<ul><li>uno<li>dos</ul>'), '- uno\n- dos');
    assert.equal(htmlToText('<p>a<br>b'), 'a\nb');
  });

  test('htmlToText takes linear time on what never closes, so a document cannot freeze the server', () => {
    // Every pattern that ends in something mandatory must also end at $: one that does not
    // rescans from each position, and a 5 MB upload of it would freeze the whole server.
    for (const unit of ['<', '<!--', '<script>', '<a ', '<br', '<hr', '<li', '<p', '</td ']) {
      const started = Date.now();
      htmlToText(unit.repeat(Math.floor((5 * 1024 * 1024) / unit.length)));
      assert.ok(Date.now() - started < 2000, `${JSON.stringify(unit)} repeated took ${Date.now() - started} ms`);
    }
  });

  test('whoever asks, and also when the browser does not say, an artifact is a download: it never shows at Prism\'s address', async () => {
    // Over plain http a browser sends no Sec-Fetch-Dest: a page of its own and a frame look the same.
    const dests = [undefined, 'document', 'iframe', 'frame', 'embed', 'object', 'image', 'empty'];
    for (const name of ['pagina.html', 'nota.md', 'dibujo.svg', 'foto.webp']) {
      const { json } = await upload(name, `<p>phish ${name}</p>`);
      for (const dest of dests) {
        const res = await api('GET', `${A}/${json.artifact.id}/content`, { headers: dest ? { 'Sec-Fetch-Dest': dest } : {} });
        assert.match(res.headers['content-disposition'], /^attachment;/, `${name}, Sec-Fetch-Dest: ${dest}`);
      }
    }
  });

  test('a task comes from an artifact: on creating it or later, with the history saying so', async () => {
    const { json: { artifact } } = await upload('origen.md', '# Origen');
    const task = await newTask({ sourceArtifactId: artifact.id });
    assert.equal(task.sourceArtifactId, artifact.id);
    const got = (await api('GET', `/api/v1/spaces/default/tasks/${task.id}`)).json;
    assert.deepEqual(got.source, { id: artifact.id, name: 'origen.md', mime: 'text/markdown', size: Buffer.byteLength('# Origen'), version: 1, replacedBy: null });

    const later = await newTask();
    const put = await api('PUT', `/api/v1/spaces/default/tasks/${later.id}`, { body: { sourceArtifactId: artifact.id } });
    assert.equal(put.status, 200);
    assert.equal(put.json.source.name, 'origen.md');
    const history = (await api('GET', `/api/v1/spaces/default/tasks/${later.id}/history`)).json;
    const entry = (history.history ?? history).find((h) => h.field === 'sourceArtifactId');
    assert.equal(entry.newValue, 'origen.md');

    const cleared = await api('PUT', `/api/v1/spaces/default/tasks/${later.id}`, { body: { sourceArtifactId: null } });
    assert.equal(cleared.json.sourceArtifactId, null);
    assert.equal(cleared.json.source, undefined);

    const detail = (await api('GET', `${A}/${artifact.id}`)).json;
    assert.deepEqual(detail.cards.tasks.map((t) => t.id), [task.id]);
    assert.equal(detail.cards.total, 1);
  });

  test('the card on the board says where it came from', async () => {
    const { json: { artifact } } = await upload('tablero.md', '# Tablero');
    const task = await newTask({ sourceArtifactId: artifact.id });
    const board = (await api('GET', '/api/v1/spaces/default/board')).json;
    const card = Object.values(board.columns).flatMap((c) => c.tasks).find((t) => t.id === task.id);
    assert.equal(card.source.name, 'tablero.md');
  });

  test('a source must be an artifact of the same space', async () => {
    assert.equal((await api('POST', '/api/v1/spaces/default/tasks', { body: { title: 'x', type: 'feature', sourceArtifactId: 'nope' } })).status, 400);
    const other = (await api('POST', '/api/v1/spaces', { body: { name: 'Otro', key: 'OTR' } })).json;
    const elsewhere = (await api('POST', `/api/v1/spaces/${other.id}/artifacts?name=fuera.md`, { raw: Buffer.from('# fuera') })).json.artifact;
    const task = await newTask();
    const res = await api('PUT', `/api/v1/spaces/default/tasks/${task.id}`, { body: { sourceArtifactId: elsewhere.id } });
    assert.equal(res.status, 400);
    assert.equal((await api('GET', `${A}/${elsewhere.id}`)).status, 404);
  });

  test('an upload can be the source of a task, or its result, in one call', async () => {
    const task = await newTask();
    const asSource = await upload('brief.md', '# Brief', `&taskId=${task.id}&as=source`);
    assert.equal(asSource.status, 201);
    assert.equal((await api('GET', `/api/v1/spaces/default/tasks/${task.id}`)).json.sourceArtifactId, asSource.json.artifact.id);

    const asResult = await upload('informe.md', '# Informe', `&taskId=${task.key}&as=result`);
    assert.equal(asResult.json.artifact.resultOf, task.id);
    const results = (await api('GET', `${A}?taskId=${task.id}`)).json.artifacts;
    assert.deepEqual(results.map((a) => a.name), ['informe.md']);
    const history = (await api('GET', `/api/v1/spaces/default/tasks/${task.id}/history`)).json;
    assert.ok((history.history ?? history).some((h) => h.field === 'artifact' && h.newValue === 'informe.md'));

    assert.equal((await upload('x.md', '# x', `&taskId=${task.id}`)).status, 400);
    assert.equal((await upload('y.md', '# y', '&taskId=nope&as=result')).status, 404);
  });

  test('an artifact a task came from cannot be deleted; one nothing uses can', async () => {
    const { json: { artifact } } = await upload('en-uso.md', '# En uso');
    const task = await newTask({ sourceArtifactId: artifact.id });
    const refused = await api('DELETE', `${A}/${artifact.id}`);
    assert.equal(refused.status, 409);
    assert.equal(refused.json.error.code, 'ARTIFACT_IN_USE');
    assert.match(refused.json.error.message, new RegExp(`${task.key}\\b`), 'it says which');
    await api('PUT', `/api/v1/spaces/default/tasks/${task.id}`, { body: { sourceArtifactId: null } });
    assert.equal((await api('DELETE', `${A}/${artifact.id}`)).status, 200);
    assert.equal((await api('GET', `${A}/${artifact.id}`)).status, 404);
  });

  test('the list has no bytes, and says how much of the quota is used', async () => {
    const res = await api('GET', A);
    assert.equal(res.status, 200);
    assert.ok(res.json.artifacts.length > 0);
    assert.ok(res.json.artifacts.every((a) => !('bytes' in a)));
    assert.ok(res.json.used > 0 && res.json.quota > res.json.used);
  });

  test('bytes that are already another task\'s result stay that task\'s, and the upload says so', async () => {
    const bytes = '# Informe de otro';
    const owner = await newTask();
    const first = await upload('de-otro.md', bytes, `&taskId=${owner.id}&as=result`);
    assert.equal(first.json.artifact.resultOf, owner.id);

    const mine = await newTask();
    const again = await upload('de-otro.md', bytes, `&taskId=${mine.id}&as=result`);
    assert.equal(again.status, 200);
    assert.equal(again.json.created, false);
    assert.equal(again.json.artifact.id, first.json.artifact.id);
    assert.deepEqual(again.json.alreadyResultOf, { id: owner.id });
    // Nothing was claimed for this card: not its list, not its history.
    assert.deepEqual((await api('GET', `${A}?taskId=${mine.id}`)).json.artifacts, []);
    const history = (await api('GET', `/api/v1/spaces/default/tasks/${mine.id}/history`)).json;
    assert.ok(!(history.history ?? history).some((h) => h.field === 'artifact'));
    assert.equal((await api('GET', `/api/v1/spaces/default/tasks/${owner.id}`)).json.prUrl, null);

    // The same bytes on the same card again are simply already its result.
    const same = await upload('de-otro.md', bytes, `&taskId=${owner.id}&as=result`);
    assert.equal(same.json.alreadyResultOf, undefined);
  });

  describe('how an artifact is linked, as the library and its page show it', () => {
    let S;
    let L;
    const inSpace = (method, path, opts) => api(method, `${S}${path}`, opts);
    const put = (name, bytes, query = '') => inSpace('POST', `/artifacts?name=${encodeURIComponent(name)}${query}`, { raw: Buffer.from(bytes) });
    const make = async (extra = {}) => (await inSpace('POST', '/tasks', { body: { title: 'Tarea', type: 'feature', ...extra } })).json;
    const move = (task, to) => inSpace('PUT', `/tasks/${task.id}/move`, { body: { to } });

    before(async () => {
      const space = (await api('POST', '/api/v1/spaces', { body: { name: 'Biblioteca', key: 'LIB' } })).json;
      S = `/api/v1/spaces/${space.id}`;
      L = `${S}/artifacts`;
    });

    test('the list says, for each, how its tasks go, which task made it, or nothing', async () => {
      const plan = (await put('plan.html', '<h1>Plan</h1>')).json.artifact;
      const a = await make({ title: 'Uno', sourceArtifactId: plan.id });
      const b = await make({ title: 'Dos', sourceArtifactId: plan.id });
      const c = await make({ title: 'Tres', sourceArtifactId: plan.id });
      await move(a, 'done');
      await move(b, 'in-review');
      const report = (await put('informe.md', '# Informe', `&taskId=${a.id}&as=result`)).json.artifact;
      const loose = (await put('suelto.png', 'png')).json.artifact;

      const listed = (await api('GET', L)).json.artifacts;
      const byId = Object.fromEntries(listed.map((x) => [x.id, x]));
      assert.equal(byId[plan.id].cards.total, 3);
      assert.equal(byId[plan.id].cards.done, 1);
      const counts = Object.fromEntries(byId[plan.id].cards.statuses.map((s) => [s.statusId, [s.category, s.n]]));
      assert.deepEqual(counts, { done: ['done', 1], 'in-review': ['in-progress', 1], todo: ['todo', 1] });
      assert.equal(byId[plan.id].producer, null);

      assert.deepEqual(byId[report.id].producer, { id: a.id, key: a.key, title: 'Uno', category: 'done', statusId: 'done' });
      assert.equal(byId[report.id].cards.total, 0);

      assert.equal(byId[loose.id].producer, null);
      assert.deepEqual(byId[loose.id].cards, { done: 0, total: 0, statuses: [] });
      assert.ok(c.key, 'the space numbers its issues');
    });

    test('the page of a source lists its tasks by number, with who has them and what they made', async () => {
      const brief = (await put('brief.md', '# Brief')).json.artifact;
      const first = await make({ title: 'Primera', sourceArtifactId: brief.id, assigned: 'Fable' });
      const second = await make({ title: 'Segunda', sourceArtifactId: brief.id });
      await put('hecho.md', '# Hecho', `&taskId=${first.id}&as=result`);

      const detail = (await api('GET', `${L}/${brief.id}`)).json;
      assert.deepEqual(detail.cards.tasks.map((t) => t.key), [first.key, second.key]);
      assert.equal(detail.cards.tasks[0].assigned, 'Fable');
      assert.equal(detail.cards.tasks[1].assigned, null);
      assert.deepEqual(detail.cards.tasks[0].results.map((r) => r.name), ['hecho.md']);
      assert.deepEqual(detail.cards.tasks[1].results, []);
      assert.equal(detail.producer, null);
    });

    test('asked again with its ETag, answers 304 until something of it changes', async () => {
      const plan = (await put('etag.html', '<h1>ETag</h1>')).json.artifact;
      const card = await make({ title: 'Primera', sourceArtifactId: plan.id });
      const detail = `${L}/${plan.id}`;
      const known = {};
      const ask = async (url) => {
        const res = await api('GET', url, { headers: known[url] ? { 'If-None-Match': known[url] } : {} });
        known[url] = res.headers.etag;
        return res;
      };
      for (const url of [detail, L]) assert.equal((await ask(url)).status, 200);

      const changes = {
        'nothing': [async () => {}, 304, 304],
        'a task made from it': [() => make({ title: 'Segunda', sourceArtifactId: plan.id }), 200, 200],
        'its status': [() => move(card, 'in-progress'), 200, 200],
        'who has it': [() => inSpace('PUT', `/tasks/${card.id}`, { body: { assigned: 'Fable' } }), 200, 304],
        'what it made': [() => put('etag.md', '# ETag', `&taskId=${card.id}&as=result`), 200, 200],
        'a new version': [() => put('etag.html', '<h1>ETag 2</h1>', `&replaces=${plan.id}`), 200, 200],
      };
      for (const [what, [change, ofDetail, ofList]] of Object.entries(changes)) {
        await change();
        const [page, list] = [await ask(detail), await ask(L)];
        assert.deepEqual([page.status, list.status], [ofDetail, ofList], what);
        if (page.status === 304) assert.equal(page.buffer.length, 0);
      }
    });

    test('the page of a result says which task made it, and where that task came from', async () => {
      const origin = (await put('origen.html', '<h1>Origen</h1>')).json.artifact;
      const maker = await make({ title: 'Hacedora', sourceArtifactId: origin.id, assigned: 'Iris' });
      await make({ title: 'Hermana', sourceArtifactId: origin.id });
      await move(maker, 'done');
      const made = (await put('resultado.md', '# Resultado', `&taskId=${maker.id}&as=result`)).json.artifact;

      const detail = (await api('GET', `${L}/${made.id}`)).json;
      assert.equal(detail.producer.id, maker.id);
      assert.equal(detail.producer.key, maker.key);
      assert.equal(detail.producer.assigned, 'Iris');
      assert.equal(detail.producer.category, 'done');
      assert.equal(detail.producer.waitingFor, null);
      assert.deepEqual(detail.producer.results.map((r) => r.name), ['resultado.md']);
      assert.deepEqual(detail.producer.source, { id: origin.id, name: 'origen.html', mime: 'text/html', size: origin.size, done: 1, total: 2 });

      // A task without a source made it: the page says so with no source.
      const alone = await make({ title: 'Sola' });
      const lone = (await put('solo.md', '# Solo', `&taskId=${alone.id}&as=result`)).json.artifact;
      assert.equal((await api('GET', `${L}/${lone.id}`)).json.producer.source, null);
    });

    test('a card says how many results it produced', async () => {
      const busy = await make({ title: 'Productiva' });
      await put('r1.md', '# r1', `&taskId=${busy.id}&as=result`);
      await put('r2.md', '# r2', `&taskId=${busy.id}&as=result`);
      const idle = await make({ title: 'Ociosa' });
      const board = (await inSpace('GET', '/board')).json;
      const cards = Object.values(board.columns).flatMap((c) => c.tasks);
      assert.equal(cards.find((t) => t.id === busy.id).resultCount, 2);
      assert.equal(cards.find((t) => t.id === idle.id).resultCount, undefined);
      const alone = (await inSpace('GET', `/tasks/${busy.id}`)).json;
      assert.equal(alone.resultCount, 2);
      for (const { id, name } of alone.results) assert.equal((await inSpace('GET', `/artifacts/${id}`)).json.name, name, 'each result says the id to read it by');
      assert.equal(alone.results.length, 2);
      assert.equal((await inSpace('GET', `/tasks/${idle.id}`)).json.results, undefined);
    });
  });

  test('a page of text never cuts a character in two', async () => {
    const { json: { artifact } } = await upload('pares.md', 'a😀b😀c'.repeat(4));
    let text = '';
    let offset = 0;
    for (let pages = 0; pages < 20; pages += 1) {
      const page = (await api('GET', `${A}/${artifact.id}/text?offset=${offset}&limit=5`)).json;
      // A lone surrogate is half a character: encodeURIComponent says so, and refuses nothing else.
      assert.doesNotThrow(() => encodeURIComponent(page.text), `a page holds half a character: ${JSON.stringify(page.text)}`);
      text += page.text;
      if (page.nextOffset == null) break;
      assert.ok(page.nextOffset > offset);
      offset = page.nextOffset;
    }
    assert.equal(text, 'a😀b😀c'.repeat(4));
    // Asked from inside a character, it starts at the next whole one rather than breaking.
    const mid = (await api('GET', `${A}/${artifact.id}/text?offset=2&limit=5`)).json;
    assert.doesNotThrow(() => encodeURIComponent(mid.text));
  });
});

describe('the source of a task, checked where it is written', () => {
  test('the store itself refuses an artifact of another space', () => {
    const store = createStore(':memory:');
    const space = (id) => ({ id, name: id, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
    store.upsertSpace(space('a'));
    store.upsertSpace(space('b'));
    const elsewhere = addArtifact(store, { spaceId: 'b', name: 'fuera.md', bytes: Buffer.from('# fuera'), createdBy: 'me' }).artifact;
    store.insertTask({ id: 't1', title: 'Una', type: 'feature', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }, 'a', 'todo');

    const written = store.updateTaskWithDependencies('a', 't1', { patch: { sourceArtifactId: elsewhere.id }, actor: 'me' });
    assert.equal(written.code, 'ARTIFACT_NOT_FOUND');
    assert.equal(store.getTask('a', 't1').sourceArtifactId, null);

    // Its own space's artifact, of course, is fine.
    const here = addArtifact(store, { spaceId: 'a', name: 'aqui.md', bytes: Buffer.from('# aqui'), createdBy: 'me' }).artifact;
    assert.equal(store.updateTaskWithDependencies('a', 't1', { patch: { sourceArtifactId: here.id }, actor: 'me' }).task.sourceArtifactId, here.id);
  });
});
