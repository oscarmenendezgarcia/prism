/**
 * Prism — routes of the artifacts of a space.
 *
 *   GET    /spaces/:s/artifacts[?taskId=]   list, newest first: the last version of each document, and how it is linked; with taskId, the results of that task
 *   POST   /spaces/:s/artifacts?name=&taskId=&as=source|result&replaces=   upload: the body is the file
 *   GET    /spaces/:s/artifacts/:id          what it is, its versions, the tasks that came from them, and the task that produced it
 *   GET    /spaces/:s/artifacts/:id/content  its bytes, or a Range of them, always as a download: nothing in them can act as Prism
 *   GET    /spaces/:s/artifacts/:id/text     its words, by pages, for agents
 *   GET    /spaces/:s/artifacts/:id/picture  a frame of a video, to know it by in a list
 *   PUT    /spaces/:s/artifacts/:id/picture?seconds=   that frame, a JPEG a browser took: only when it has none
 *   PUT    /spaces/:s/artifacts/:id/wave?seconds=   how loud a sound or a video is all along, as a browser heard it: only when it has none
 *   DELETE /spaces/:s/artifacts/:id          only if no task came from it, and what others uploaded, only an admin
 */

'use strict';

const { pipeline } = require('stream/promises');
const { DISK_FULL } = require('../services/artifacts');
const { PICTURE_MAX_BYTES, PICTURE_MIME } = require('../services/artifactPictures');
const { WAVE_LEVELS } = require('../services/artifactWaves');
const { sendJSON, sendJSONWithETag, sendError, readActor, readMember, readWorker } = require('../utils/http');
const { mayRequest } = require('../utils/permissions');

/**
 * What every response with the bytes of an artifact carries. Prism never shows them from here:
 * its viewer reads an HTML document and isolates it itself (frontend/src/utils/isolatedDocument.ts).
 * Should a browser show them all the same, they are in a sandbox where nothing runs and nothing
 * is fetched. What it does allow is what an SVG in an <img> may hold.
 */
const BYTES_HEADERS = Object.freeze({
  'Content-Security-Policy': [
    'sandbox',
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    'img-src data:',
    'font-src data:',
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
});

const TEXT_PAGE_DEFAULT = 32 * 1024;
const TEXT_PAGE_MAX = 128 * 1024;

/**
 * The headers of the bytes of an artifact: a download, whoever asks. Shown at Prism's address, a
 * hostile document could pass for Prism and send what someone types away by navigating, and a
 * browser only says that it asks for a page (Sec-Fetch-Dest) over https or on localhost. An
 * <img> and a <video> take no notice of it.
 *
 * @param {object} artifact
 */
function bytesHeaders(artifact) {
  const textual = /^text\/|^application\/json$|^image\/svg\+xml$/.test(artifact.mime);
  const ascii = artifact.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return {
    ...BYTES_HEADERS,
    'Content-Type': textual ? `${artifact.mime}; charset=utf-8` : artifact.mime,
    'Accept-Ranges': 'bytes',
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(artifact.name)}`,
  };
}

/**
 * The bytes a Range header asks for, both ends included: what a browser needs to play a video and
 * to move along it, and Safari to play one at all. null for the whole, as when it asks for several
 * ranges, in another unit or backwards; false when there are none there.
 *
 * @param {string|undefined} header
 * @param {number} size
 */
function rangeOf(header, size) {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if ((!first && !last) || (first && last && Number(last) < Number(first))) return null;
  const from = first ? Number(first) : Math.max(0, size - Number(last));
  const to = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return from <= to ? { from, to } : false;
}

/** The bytes of an artifact, or the part of them that is asked for. */
async function sendContent(req, res, artifacts, artifact) {
  const { size } = artifact;
  const range = rangeOf(req.headers.range, size);
  if (range === false) {
    res.writeHead(416, { ...BYTES_HEADERS, 'Content-Range': `bytes */${size}` });
    return res.end();
  }
  const { from, to } = range ?? { from: 0, to: size - 1 };
  res.writeHead(range ? 206 : 200, {
    ...bytesHeaders(artifact),
    'Content-Length': to - from + 1,
    ...(range && { 'Content-Range': `bytes ${from}-${to}/${size}` }),
  });
  if (req.method === 'HEAD') return res.end();
  try {
    await pipeline(artifacts.read(artifact, from, to), res);
  } catch (err) {
    // A player asks for more than it wants, and hangs up when it has enough.
    if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('[artifacts]', err.message);
  }
}

/** The picture of a video. It never changes, but who may see it does: the browser asks each time. */
function sendPicture(req, res, artifacts, artifact) {
  if (!artifact.picture) return sendError(res, 404, 'NOT_FOUND', 'This artifact has no picture.');
  const headers = { ...BYTES_HEADERS, 'Cache-Control': 'private, no-cache', ETag: `"${artifact.id}"` };
  if (req.headers['if-none-match'] === headers.ETag) {
    res.writeHead(304, headers);
    return res.end();
  }
  const bytes = artifacts.readPicture(artifact);
  res.writeHead(200, { ...headers, 'Content-Type': PICTURE_MIME, 'Content-Length': bytes.length });
  return res.end(bytes);
}

/** What a browser says of a video or a sound, which the server cannot open. */
const TOLD = {
  picture: { maxBytes: PICTURE_MAX_BYTES, tooLarge: `The picture of a video can be ${PICTURE_MAX_BYTES / 1024} KB at most.`, keep: 'keepPicture' },
  wave: { maxBytes: WAVE_LEVELS, tooLarge: `A wave has ${WAVE_LEVELS} levels, a byte each.`, keep: 'keepWave' },
};

async function keepTold(req, res, artifacts, artifact, query, part) {
  const { maxBytes, keep } = TOLD[part];
  const tooLarge = () => sendError(res, 413, 'PAYLOAD_TOO_LARGE', TOLD[part].tooLarge);
  if (Number(req.headers['content-length']) > maxBytes) return tooLarge();
  const chunks = [];
  let size = 0;
  for await (const chunk of arriving(req)) {
    size += chunk.length;
    if (size > maxBytes) return tooLarge();
    chunks.push(chunk);
  }
  if (req.stillAllowed && !req.stillAllowed()) return sendError(res, 403, 'FORBIDDEN', 'Your access changed while this was on its way.');
  // It may have been deleted while this arrived.
  if (!artifacts.get(artifact.spaceId, artifact.id)) return sendError(res, 404, 'ARTIFACT_NOT_FOUND', `Artifact '${artifact.id}' not found`);
  const result = artifacts[keep](artifact, { bytes: Buffer.concat(chunks), seconds: query.has('seconds') ? Number(query.get('seconds')) : null, createdBy: readActor(req) });
  if (result.error) return sendFailure(res, result.error);
  return sendJSON(res, result.created ? 201 : 200, artifacts.get(artifact.spaceId, artifact.id));
}

const STATUS_OF = {
  VALIDATION_ERROR: 400, UNSUPPORTED_TYPE: 415, PAYLOAD_TOO_LARGE: 413, QUOTA_EXCEEDED: 507,
  FORBIDDEN: 403, TASK_NOT_FOUND: 404, ARTIFACT_NOT_FOUND: 404, ARTIFACT_IN_USE: 409, VERSION_CONFLICT: 409,
};
const sendFailure = (res, { code, message }) => sendError(res, STATUS_OF[code] ?? 400, code, message);

const isHighSurrogate = (code) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code) => code >= 0xdc00 && code <= 0xdfff;

/** A task of the space by its id or its key, such as WEB-142. */
function taskIdOf(store, spaceId, ref) {
  if (!ref) return null;
  if (store.getTask(spaceId, ref)) return ref;
  const found = store.getTaskByKey(ref);
  return found && found.spaceId === spaceId ? found.task.id : ref;
}

/** Whose uploads whoever asks may delete: their own, or null for anyone's, which is an admin's. */
function deletesOnlyBy(req) {
  const { name, isAdmin } = readMember(req);
  return isAdmin ? null : name;
}

/**
 * Which documents of a space whoever asks may delete, with all their versions. Issues that come
 * from one may still stop it.
 *
 * @returns {(artifact: { documentId: string }) => boolean}
 */
function deletable(req, artifacts, spaceId) {
  if (!mayRequest(req.user, 'DELETE', `/api/v1/spaces/${spaceId}/artifacts/any`)) return () => false;
  const onlyBy = deletesOnlyBy(req);
  if (onlyBy === null) return () => true;
  const notTheirs = artifacts.uploadedByOthers(spaceId, onlyBy);
  return ({ documentId }) => !notTheirs.has(documentId);
}

/**
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse} res
 * @param {object} store
 * @param {string} spaceId
 * @param {string|undefined} id
 * @param {string|undefined} part - 'content', 'text', 'picture' or 'wave'
 */
async function handleArtifacts(req, res, store, spaceId, id, part) {
  const { method } = req;
  const query = new URL(req.url, 'http://x').searchParams;
  const artifacts = store.artifacts;

  if (!id) {
    if (method === 'GET') {
      const taskId = taskIdOf(store, spaceId, query.get('taskId'));
      const listed = artifacts.list(spaceId, { taskId });
      const canDelete = deletable(req, artifacts, spaceId);
      // The newest LIST_LIMIT, each with how it is linked; `truncated` says there are older ones the list left out.
      return sendJSONWithETag(req, res, {
        artifacts: artifacts.withLinks(spaceId, listed).map((artifact) => ({ ...artifact, canDelete: canDelete(artifact) })),
        truncated: artifacts.count(spaceId, { taskId }) > listed.length,
        ...artifacts.usage(spaceId),
      });
    }
    if (method === 'POST') return receiving(req, res, () => handleUpload(req, res, store, spaceId, query));
    return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
  }

  const artifact = artifacts.get(spaceId, id);
  if (!artifact) return sendError(res, 404, 'ARTIFACT_NOT_FOUND', `Artifact '${id}' not found`);

  if (part === 'content') {
    if (method !== 'GET' && method !== 'HEAD') return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    return sendContent(req, res, artifacts, artifact);
  }

  if (part === 'text') {
    if (method !== 'GET') return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    if (!['html', 'markdown', 'text'].includes(artifact.view) && artifact.mime !== 'image/svg+xml') {
      return sendError(res, 415, 'NOT_TEXT', `This artifact has no text to read. Its bytes are at /api/v1/spaces/${spaceId}/artifacts/${id}/content`);
    }
    const raw = query.get('raw') === '1';
    const text = artifacts.documentText(artifact, { raw });
    const offset = Math.max(0, Number.parseInt(query.get('offset') ?? '0', 10) || 0);
    const limit = Math.min(TEXT_PAGE_MAX, Math.max(1, Number.parseInt(query.get('limit') ?? `${TEXT_PAGE_DEFAULT}`, 10) || TEXT_PAGE_DEFAULT));
    // A page never cuts a pair of surrogates: an agent pasting pages back together would get
    // half a character at the end of one and its other half at the start of the next.
    const from = isLowSurrogate(text.charCodeAt(offset)) ? offset + 1 : offset;
    let page = text.slice(from, from + limit);
    if (isHighSurrogate(page.charCodeAt(page.length - 1))) page = page.slice(0, -1);
    const end = from + page.length;
    return sendJSON(res, 200, {
      id: artifact.id, name: artifact.name, mime: artifact.mime, version: artifact.version, replacedBy: artifact.replacedBy, text: page,
      offset: from, nextOffset: end < text.length ? end : null, total: text.length,
    });
  }

  if (part === 'picture') {
    if (method === 'GET') return sendPicture(req, res, artifacts, artifact);
    if (method === 'PUT') return receiving(req, res, () => keepTold(req, res, artifacts, artifact, query, part));
    return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
  }

  if (part === 'wave') {
    if (method === 'PUT') return receiving(req, res, () => keepTold(req, res, artifacts, artifact, query, part));
    return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
  }

  if (part) return sendError(res, 404, 'NOT_FOUND', `Route '${method} ${req.url.split('?')[0]}' not found`);

  if (method === 'GET') {
    return sendJSONWithETag(req, res, {
      ...artifact, wave: artifacts.readWave(artifact), versions: artifacts.versionsOf(artifact), cards: artifacts.cardsFrom(artifact), producer: artifacts.producerOf(spaceId, artifact),
      canDelete: deletable(req, artifacts, spaceId)(artifact),
    });
  }
  if (method === 'DELETE') {
    const result = artifacts.remove(spaceId, id, {
      allVersions: query.get('versions') === 'all', onlyBy: deletesOnlyBy(req), actor: readActor(req), actorMeta: readWorker(req),
    });
    if (result.error) return sendFailure(res, result.error);
    return sendJSON(res, 200, result);
  }
  return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
}

/** An upload with no news for this long is over: its sender lost the connection, and it holds room. */
const UPLOAD_SILENCE_MS = 60 * 1000;

/** What a request brings, as it arrives. */
function arriving(req) {
  req.setTimeout(UPLOAD_SILENCE_MS);
  return req.iterator({ destroyOnReturn: false });
}

/** Answer a request that brings bytes to keep, with what may go wrong on their way. */
async function receiving(req, res, answer) {
  try {
    return await answer();
  } catch (err) {
    // Whoever was sending it left.
    if (err.code === 'ECONNRESET') return undefined;
    if (err.code === 'SQLITE_FULL') return sendFailure(res, DISK_FULL.error);
    throw err;
  } finally {
    // Refused while it arrives, the rest is read and thrown away: a browser whose upload is cut
    // tells of a network failure, and not of the answer. Here, because the loop has let go of it.
    req.resume();
  }
}

async function handleUpload(req, res, store, spaceId, query) {
  const { artifacts } = store;
  const upload = artifacts.receive({ spaceId, name: query.get('name') ?? '', announced: Number(req.headers['content-length']) || 0 });
  if (upload.error) return sendFailure(res, upload.error);
  try {
    for await (const chunk of arriving(req)) {
      const refused = upload.write(chunk);
      if (refused) return sendFailure(res, refused.error);
    }
    if (req.stillAllowed && !req.stillAllowed()) return sendError(res, 403, 'FORBIDDEN', 'Your access changed while this was on its way.');
    const result = artifacts.add(upload, {
      createdBy: readActor(req), taskId: taskIdOf(store, spaceId, query.get('taskId')) ?? undefined, as: query.get('as') ?? undefined,
      replaces: query.get('replaces') || undefined, actorMeta: readWorker(req),
    });
    if (result.error) return sendFailure(res, result.error);
    return sendJSON(res, result.created ? 201 : 200, result);
  } finally {
    upload.discard();
  }
}

module.exports = { BYTES_HEADERS, handleArtifacts };
