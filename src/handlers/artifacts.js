/**
 * Prism — routes of the artifacts of a space.
 *
 *   GET    /spaces/:s/artifacts[?taskId=]   list, newest first; with taskId, the results of that task
 *   POST   /spaces/:s/artifacts?name=&taskId=&as=source|result   upload: the body is the file
 *   GET    /spaces/:s/artifacts/:id          what it is, and the tasks that came from it
 *   GET    /spaces/:s/artifacts/:id/content  its bytes, served so that nothing in them can act as Prism
 *   GET    /spaces/:s/artifacts/:id/text     its words, by pages, for agents
 *   DELETE /spaces/:s/artifacts/:id          only if no task came from it
 */

'use strict';

const { sendJSON, sendError, readActor, readWorker } = require('../utils/http');
const { MAX_BYTES, htmlToText, typeOfName } = require('../services/artifacts');

/**
 * What every response with the bytes of an artifact carries. In a sandbox without the origin
 * of Prism, scripts in it run but cannot reach Prism or its cookies, nor fetch anything. CSP
 * cannot stop a document from navigating itself away, though: see bytesHeaders.
 */
const BYTES_HEADERS = Object.freeze({
  'Content-Security-Policy': [
    'sandbox allow-scripts',
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    'font-src data:',
    'media-src data: blob:',
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Frame-Options': 'SAMEORIGIN',
});

/** Shown where they are, rather than downloaded. */
const INLINE_VIEWS = new Set(['html', 'markdown', 'text', 'image']);

const TEXT_PAGE_DEFAULT = 32 * 1024;
const TEXT_PAGE_MAX = 128 * 1024;

/**
 * The headers of the bytes of an artifact, as a download or not. Opened as a page of its own
 * (a link, the address bar), it is always a download: shown at Prism's address, a hostile
 * document could pass for Prism and send what someone types away by navigating.
 *
 * @param {object} artifact
 * @param {{ download?: boolean, dest?: string }} [opts] - dest: the Sec-Fetch-Dest of the request.
 */
function bytesHeaders(artifact, { download = false, dest } = {}) {
  const textual = /^text\/|^application\/json$|^image\/svg\+xml$/.test(artifact.mime);
  const asPage = dest === 'document' || dest === 'frame' || dest === 'embed' || dest === 'object';
  const inline = !download && !asPage && INLINE_VIEWS.has(artifact.view);
  const ascii = artifact.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return {
    ...BYTES_HEADERS,
    'Content-Type': textual ? `${artifact.mime}; charset=utf-8` : artifact.mime,
    'Content-Length': artifact.size,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(artifact.name)}`,
  };
}

/** The body of a request as bytes, up to a limit. */
function readBytes(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxBytes) {
      reject(new Error('PAYLOAD_TOO_LARGE'));
      req.resume();
      return;
    }
    const chunks = [];
    let total = 0;
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      total += chunk.length;
      if (total > maxBytes) {
        failed = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (failed) return;
      if (req.stillAllowed && !req.stillAllowed()) {
        reject(new Error('ACCESS_CHANGED'));
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
  });
}

const STATUS_OF = {
  VALIDATION_ERROR: 400, UNSUPPORTED_TYPE: 415, PAYLOAD_TOO_LARGE: 413, QUOTA_EXCEEDED: 507,
  TASK_NOT_FOUND: 404, ARTIFACT_NOT_FOUND: 404, ARTIFACT_IN_USE: 409,
};
const sendFailure = (res, { code, message }) => sendError(res, STATUS_OF[code] ?? 400, code, message);

/** A task of the space by its id or its key, such as WEB-142. */
function taskIdOf(store, spaceId, ref) {
  if (!ref) return null;
  if (store.getTask(spaceId, ref)) return ref;
  const found = store.getTaskByKey(ref);
  return found && found.spaceId === spaceId ? found.task.id : ref;
}

/**
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse} res
 * @param {object} store
 * @param {string} spaceId
 * @param {string|undefined} id
 * @param {string|undefined} part - 'content' or 'text'
 */
async function handleArtifacts(req, res, store, spaceId, id, part) {
  const { method } = req;
  const query = new URL(req.url, 'http://x').searchParams;
  const artifacts = store.artifacts;

  if (!id) {
    if (method === 'GET') {
      const taskId = taskIdOf(store, spaceId, query.get('taskId'));
      return sendJSON(res, 200, { artifacts: artifacts.list(spaceId, { taskId }), ...artifacts.usage(spaceId) });
    }
    if (method === 'POST') return handleUpload(req, res, store, spaceId, query);
    return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
  }

  const artifact = artifacts.get(spaceId, id);
  if (!artifact) return sendError(res, 404, 'ARTIFACT_NOT_FOUND', `Artifact '${id}' not found`);

  if (part === 'content') {
    if (method !== 'GET' && method !== 'HEAD') return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    res.writeHead(200, bytesHeaders(artifact, { download: query.get('download') === '1', dest: req.headers['sec-fetch-dest'] }));
    return res.end(method === 'HEAD' ? undefined : artifacts.bytes(spaceId, id));
  }

  if (part === 'text') {
    if (method !== 'GET') return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    if (!['html', 'markdown', 'text'].includes(artifact.view) && artifact.mime !== 'image/svg+xml') {
      return sendError(res, 415, 'NOT_TEXT', 'This artifact is not a text document. Open it in Prism.');
    }
    const raw = artifacts.bytes(spaceId, id).toString('utf8');
    const text = artifact.view === 'html' && query.get('raw') !== '1' ? htmlToText(raw) : raw;
    const offset = Math.max(0, Number.parseInt(query.get('offset') ?? '0', 10) || 0);
    const limit = Math.min(TEXT_PAGE_MAX, Math.max(1, Number.parseInt(query.get('limit') ?? `${TEXT_PAGE_DEFAULT}`, 10) || TEXT_PAGE_DEFAULT));
    const page = text.slice(offset, offset + limit);
    const end = offset + page.length;
    return sendJSON(res, 200, {
      id: artifact.id, name: artifact.name, mime: artifact.mime, text: page,
      offset, nextOffset: end < text.length ? end : null, total: text.length,
    });
  }

  if (part) return sendError(res, 404, 'NOT_FOUND', `Route '${method} ${req.url.split('?')[0]}' not found`);

  if (method === 'GET') return sendJSON(res, 200, { ...artifact, cards: artifacts.cardsFrom(spaceId, id) });
  if (method === 'DELETE') {
    const result = artifacts.remove(spaceId, id);
    if (result.error) return sendFailure(res, result.error);
    return sendJSON(res, 200, result);
  }
  return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
}

async function handleUpload(req, res, store, spaceId, query) {
  const name = query.get('name') ?? '';
  // Said before the body, so that a wrong type or name is not uploaded for nothing.
  if (!typeOfName(name)) {
    req.resume();
    return sendFailure(res, { code: name.trim() ? 'UNSUPPORTED_TYPE' : 'VALIDATION_ERROR', message: name.trim() ? `Prism cannot keep '${name}' as an artifact: use .html, .md, .txt, .json, .csv, .svg, .png, .jpg, .gif, .webp or .pdf.` : 'Say its name, such as ?name=plan.html.' });
  }
  let bytes;
  try {
    bytes = await readBytes(req, MAX_BYTES);
  } catch (err) {
    if (err.message === 'PAYLOAD_TOO_LARGE') return sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'An artifact can be 5 MB at most.');
    if (err.message === 'ACCESS_CHANGED') return sendError(res, 403, 'FORBIDDEN', 'Your access changed while this was on its way.');
    throw err;
  }
  const taskId = taskIdOf(store, spaceId, query.get('taskId'));
  const as = query.get('as') ?? undefined;
  const result = store.artifacts.add({
    spaceId, name, bytes, createdBy: readActor(req), taskId: taskId ?? undefined, as, actorMeta: readWorker(req),
  });
  if (result.error) return sendFailure(res, result.error);
  return sendJSON(res, result.created ? 201 : 200, result);
}

module.exports = { BYTES_HEADERS, bytesHeaders, handleArtifacts };
