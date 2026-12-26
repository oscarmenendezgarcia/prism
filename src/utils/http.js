'use strict';

/**
 * Shared HTTP response helpers and request body parser.
 * Used across all route handlers in the Prism API server.
 */

const crypto = require('crypto');
const zlib   = require('zlib');
const { harnessLabel, isWorkerHarness } = require('./workerHarnesses');

/** Below this, gzip costs more than it saves. */
const GZIP_MIN_BYTES = 1024;

/**
 * Whether a request takes gzip. Without a request to go by, as with a stand-in response in a
 * test, the answer is no.
 *
 * @param {import('http').IncomingMessage} [req]
 * @returns {boolean}
 */
function acceptsGzip(req) {
  const header = req?.headers?.['accept-encoding'];
  if (typeof header !== 'string') return false;
  return header.split(',').some((part) => {
    const [coding, ...params] = part.trim().toLowerCase().split(';').map((s) => s.trim());
    if (coding !== 'gzip') return false;
    const q = params.find((param) => param.startsWith('q='));
    return !q || Number(q.slice(2)) > 0;
  });
}

function writeJSON(res, status, payload, headers = {}) {
  let body = Buffer.from(payload);
  const out = { 'Content-Type': 'application/json; charset=utf-8', ...headers };
  if (body.length > GZIP_MIN_BYTES) {
    out.Vary = 'Accept-Encoding';
    if (acceptsGzip(res.req)) {
      body = zlib.gzipSync(body);
      out['Content-Encoding'] = 'gzip';
    }
  }
  out['Content-Length'] = body.length;
  res.writeHead(status, out);
  res.end(body);
}

/**
 * Write a JSON response with the given HTTP status code, compressed if the request takes it
 * and it is worth it.
 */
function sendJSON(res, status, body) {
  writeJSON(res, status, JSON.stringify(body));
}

/** Whether an If-None-Match header names this ETag. Proxies may have weakened it on the way. */
function etagMatches(header, etag) {
  if (typeof header !== 'string') return false;
  return header.split(',').some((candidate) => {
    const tag = candidate.trim().replace(/^W\//, '');
    return tag === etag || tag === '*';
  });
}

/**
 * Write a JSON response that a client can ask for again without getting it again: its ETag is
 * the hash of the body, and a request that already has it gets a 304 with no body.
 */
function sendJSONWithETag(req, res, body) {
  const payload = JSON.stringify(body);
  const etag = `"${crypto.createHash('sha1').update(payload).digest('hex')}"`;
  const headers = { ETag: etag, 'Cache-Control': 'no-cache' };
  if (etagMatches(req.headers['if-none-match'], etag)) {
    res.writeHead(304, { ...headers, Vary: 'Accept-Encoding' });
    res.end();
    return;
  }
  writeJSON(res, 200, payload, headers);
}

/**
 * Write a structured JSON error response.
 * @param {object} extra - Additional fields merged into error object.
 */
function sendError(res, status, code, message, extra = {}) {
  sendJSON(res, status, { error: { code, message, ...extra } });
}

const ACTOR_MAX_LEN = 100;

/**
 * Who is making a request, as the history and comments will sign it. It comes from the session,
 * whatever the client says. Only a server without accounts, which tests start, has nothing else
 * to go by.
 *
 * @param {import('http').IncomingMessage} req
 * @param {string} [claimed] - Who the client says it is.
 * @returns {string}
 */
function readActor(req, claimed = req.headers?.['x-prism-actor']) {
  if (req.user && !req.user.unverified) return req.user.name;
  const actor = String(claimed ?? '').trim().slice(0, ACTOR_MAX_LEN);
  return actor || 'API';
}

/**
 * Who works, when it is an external agent: its harness, in the name of which member. From the
 * token. A server without accounts has no token, so it takes what the client says, which only
 * tests do.
 *
 * @param {import('http').IncomingMessage} req
 * @param {{ harness?: string, label?: string, model?: string }} [claimed] - What a client without accounts says.
 * @returns {{ tokenId: string, harness: string, harnessLabel: string, label: string|null, member: { id: string, name: string } }|null}
 */
function readWorker(req, claimed = {}) {
  const agent = req.user?.agent;
  if (agent) {
    return {
      tokenId: agent.tokenId, harness: agent.harness, harnessLabel: agent.harnessLabel,
      label: agent.label ?? null, member: { id: req.user.id, name: req.user.name },
    };
  }
  if (!req.user?.unverified) return null;
  const harness = isWorkerHarness(claimed.harness) ? claimed.harness : 'other';
  const name = readActor(req);
  const label = typeof claimed.label === 'string' && claimed.label.trim() ? claimed.label.trim().slice(0, ACTOR_MAX_LEN) : null;
  return {
    tokenId: `local:${harness}:${name}:${label ?? ''}`, harness, harnessLabel: harnessLabel(harness),
    label, member: { id: `local:${name}`, name },
  };
}

/**
 * Who asks, as whom an issue can wait for: a member, in person or through an agent (`worker`),
 * which never has the rights of an admin.
 *
 * @param {import('http').IncomingMessage} req
 * @param {{ harness?: string }} [claimed] - What a client without accounts says: with a harness, it is an agent.
 * @returns {{ id: string, name: string, isAdmin: boolean, worker: object|null }}
 */
function readMember(req, claimed = {}) {
  const name = readActor(req);
  const worker = req.user?.agent || (req.user?.unverified && claimed.harness) ? readWorker(req, claimed) : null;
  return { id: req.user?.unverified ? `local:${name}` : req.user.id, name, isAdmin: !worker && req.user.role === 'admin', worker };
}

/** Bodies already asked for: a request can only be read once. */
const bodies = new WeakMap();

/**
 * Parse an incoming request body as JSON. Whoever asks again for that of the same request gets
 * the same one: what checks a request before its handler reads it too.
 * Hard limit: 512 KB.
 * Rejects with Error('PAYLOAD_TOO_LARGE') or Error('INVALID_JSON').
 */
function parseBody(req) {
  if (!bodies.has(req)) bodies.set(req, parseBodyWithLimit(req, 512 * 1024));
  return bodies.get(req);
}

/**
 * Parse an incoming request body as JSON with a configurable byte limit.
 * Used by endpoints that accept larger payloads (e.g. config save — up to 1 MB).
 *
 * @param {import('http').IncomingMessage} req
 * @param {number} maxBytes
 * @returns {Promise<object|null>}
 */
function parseBodyWithLimit(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks   = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (req.stillAllowed && !req.stillAllowed()) {
        reject(new Error('ACCESS_CHANGED'));
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw.length > 0 ? JSON.parse(raw) : null);
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', reject);
  });
}

module.exports = {
  readActor, readMember, readWorker, sendJSON, sendJSONWithETag, sendError, acceptsGzip, parseBody, parseBodyWithLimit };
