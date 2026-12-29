/**
 * Prism HTTP Client
 *
 * Thin HTTP client that wraps the Prism REST API.
 * Uses the Node.js native `http` and `https` modules — no fetch, no axios.
 *
 * ADR-001 §3.4: HTTP client coupling.
 * ADR-1 (Spaces): All task functions now accept an optional spaceId.
 *   - When spaceId is provided, requests go to /spaces/{spaceId}/tasks/*.
 *   - When omitted, requests use the legacy /tasks/* shim (default space).
 *
 * Base URL: process.env.KANBAN_API_URL ?? 'http://localhost:3000/api/v1'
 * Timeout: 5000 ms without a sign of life, and a minute for an upload.
 *
 * All functions return parsed JSON on success.
 * On error they return: { error: true, code: string, message: string }
 */

import http from 'node:http';
import https from 'node:https';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const BASE_URL   = process.env.KANBAN_API_URL ?? 'http://localhost:3000/api/v1';
const TIMEOUT_MS = 5000;
/** The same in an upload, which may take much longer in all: a slow line, or the server checking what it got. */
const UPLOAD_SILENCE_MS = 60000;

/** The harness that runs this server, as it said in `initialize`: a hint of who is working. */
let clientName = null;

/** @param {string|undefined} name */
export function setClientName(name) {
  clientName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : null;
}

/** The agent token, once the server has read it (PRISM_TOKEN or PRISM_TOKEN_FILE). Unset: PRISM_TOKEN. */
let agentToken;

/** @param {string|null} token */
export function setAgentToken(token) {
  agentToken = token || null;
}

function bearer() {
  return agentToken === undefined ? process.env.PRISM_TOKEN : agentToken;
}

// ---------------------------------------------------------------------------
// Internal HTTP helper
// ---------------------------------------------------------------------------

/** What speaks each protocol a Prism can be at. */
const TRANSPORTS = { 'http:': http, 'https:': https };

/**
 * The address of a path of the API, and what speaks its protocol; null when the base is not an
 * http(s) URL. An https address never goes over http: the request carries the agent's token.
 * @param {string} base
 * @param {string} path
 * @returns {{ url: string, transport: typeof http | typeof https } | null}
 */
function resolveUrl(base, path) {
  if (!URL.canParse(base)) return null;
  const { protocol, origin, pathname } = new URL(base);
  const transport = TRANSPORTS[protocol];
  return transport ? { url: origin + pathname.replace(/\/$/, '') + path, transport } : null;
}

/**
 * Make an HTTP request to the Kanban API.
 *
 * @param {'GET'|'POST'|'PUT'|'DELETE'} method
 * @param {string} path - Path relative to base (e.g. '/tasks')
 * @param {object|null} body - Request body (serialized as JSON) or null.
 * @param {{ file?: { size: number, chunks: Iterable<Buffer> } }} [options] - file: bytes sent as they are.
 * @returns {Promise<object>} Parsed response body on success; error object on failure.
 */
function request(method, path, body = null, { file } = {}) {
  return new Promise((resolve) => {
    const target = resolveUrl(BASE_URL, path);
    if (!target) {
      resolve({ error: true, code: 'INVALID_URL', message: 'KANBAN_API_URL must be an http(s) URL, e.g. http://localhost:3000/api/v1' });
      return;
    }
    const payload = body !== null ? JSON.stringify(body) : null;
    const length = file?.size ?? (payload !== null ? Buffer.byteLength(payload) : null);
    const timeoutMs = file ? UPLOAD_SILENCE_MS : TIMEOUT_MS;

    const options = {
      method,
      headers: {
        'Content-Type': file ? 'application/octet-stream' : 'application/json; charset=utf-8',
        ...(length !== null && { 'Content-Length': length }),
        'X-Prism-Actor': process.env.PRISM_ACTOR ?? 'agent',
        ...(clientName && { 'X-Prism-Client': clientName }),
        ...(bearer() && { Authorization: `Bearer ${bearer()}` }),
      },
    };

    const req = target.transport.request(target.url, options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        // Answered before it had all of the file: the rest is not wanted.
        if (!req.writableFinished) req.destroy();
        let parsed;
        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          resolve({
            error:   true,
            code:    'INTERNAL_ERROR',
            message: `Server returned non-JSON response with status ${res.statusCode}`,
          });
          return;
        }

        if (res.statusCode >= 400) {
          const apiError = parsed.error ?? {};
          resolve({
            error:   true,
            code:    apiError.code    ?? 'API_ERROR',
            message: apiError.message ?? `Request failed with status ${res.statusCode}`,
            // Who has an issue that is taken.
            ...(apiError.worker && { worker: apiError.worker }),
          });
          return;
        }

        resolve(parsed);
      });
    });

    // A request with no news for a while is given up (ADR-001 §3.4).
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve({ error: true, code: 'TIMEOUT', message: `Request timed out after ${timeoutMs / 1000}s` });
    });

    req.on('error', (err) => {
      if (err.code === 'ECONNREFUSED') {
        resolve({
          error:   true,
          code:    'SERVER_UNAVAILABLE',
          message: 'Kanban server is not running. Start it with: node server.js',
        });
        return;
      }
      if (!req.destroyed) {
        resolve({
          error:   true,
          code:    'REQUEST_ERROR',
          message: err.message,
        });
      }
    });

    if (file) {
      pipeline(Readable.from(file.chunks), req)
        .catch((err) => resolve({ error: true, code: 'UPLOAD_FAILED', message: err.message }));
      return;
    }
    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}

// ---------------------------------------------------------------------------
// Path helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the tasks base path for a given optional spaceId.
 * When spaceId is provided, returns the canonical space-scoped path.
 * When omitted, returns the legacy /tasks path (default space shim).
 *
 * @param {string|undefined} spaceId
 * @returns {string}
 */
function tasksBasePath(spaceId) {
  return spaceId ? `/spaces/${spaceId}/tasks` : '/tasks';
}

// ---------------------------------------------------------------------------
// Public API — Task operations
// ---------------------------------------------------------------------------

/**
 * List tasks with optional filtering and cursor-based pagination.
 *
 * @param {{ column?: string, assigned?: string, spaceId?: string, limit?: number, cursor?: string }} [filters]
 * @returns {Promise<object>}
 */
export async function listTasks(filters = {}) {
  const { column, assigned, spaceId, limit, cursor } = filters;

  const qs = new URLSearchParams();
  if (column)   qs.set('column',   column);
  if (assigned) qs.set('assigned', assigned);
  if (limit)    qs.set('limit',    String(limit));
  if (cursor)   qs.set('cursor',   cursor);

  const queryString = qs.toString() ? `?${qs.toString()}` : '';
  return request('GET', `${tasksBasePath(spaceId)}${queryString}`);
}

/**
 * Find issues of a space by what they are, in any order, a page at a time.
 *
 * @param {object} query - spaceId, then status, assignee, type, priority, epic and label as
 *   lists (any of them; an empty assignee or epic means none), due, q, sort, dir, offset, limit.
 * @returns {Promise<{ tasks: object[], total: number }>}
 */
export async function findIssues({ spaceId, ...query } = {}) {
  const qs = new URLSearchParams();
  for (const [field, value] of Object.entries(query)) {
    if (value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value]) qs.append(field, String(one));
  }
  const queryString = qs.size > 0 ? `?${qs}` : '';
  return request('GET', `/spaces/${spaceId ?? 'default'}/issues${queryString}`);
}

/**
 * Get a single task by ID or key, such as WEB-142, searching all statuses.
 *
 * When spaceId is provided the issue is read from that space.
 * When omitted, all spaces are iterated in order and the first match is
 * read. The response always includes a `spaceId` field so callers know
 * which space the task belongs to.
 *
 * @param {string} id      - Task UUID.
 * @param {string} [spaceId] - Optional space ID.
 * @returns {Promise<object>}
 */
export async function getTask(id, spaceId) {
  const wantedKey = String(id).toUpperCase();

  /** A key its space used to have is not on the board any more, but still finds the issue. */
  async function findByOldKey() {
    const notFound = { error: true, code: 'TASK_NOT_FOUND', message: `Task with id '${id}' not found` };
    if (!/^[A-Z][A-Z0-9]{1,9}-\d+$/.test(wantedKey)) return notFound;
    const issue = await request('GET', `/issues/${wantedKey}`);
    if (issue.error || (spaceId && issue.spaceId !== spaceId)) return notFound;
    return { ...issue, column: issue.statusId };
  }

  /** Search a single space's task-list response, keyed by status, for `id` or a key. */
  function findInResult(result, sid) {
    for (const [column, tasks] of Object.entries(result)) {
      if (!Array.isArray(tasks)) continue;
      const task = tasks.find((t) => t.id === id || t.key === wantedKey);
      if (task) return { ...task, column, spaceId: sid };
    }
    return null;
  }

  /** The issue as its own route gives it, or what to answer if it cannot. */
  async function readIssue(sid, taskId) {
    const issue = await request('GET', `${tasksBasePath(sid)}/${encodeURIComponent(taskId)}`);
    return issue.error ? issue : { ...issue, column: issue.statusId, spaceId: sid };
  }

  if (spaceId) {
    // Explicit space — read only there.
    const issue = await readIssue(spaceId, id);
    return issue.code === 'TASK_NOT_FOUND' ? findByOldKey() : issue;
  }

  // No spaceId — iterate every space until the task is found.
  const spaces = await listSpaces();
  if (spaces.error) return spaces;

  for (const space of spaces) {
    const result = await request('GET', tasksBasePath(space.id));
    if (result.error) continue; // Skip unreachable spaces.
    const found = findInResult(result, space.id);
    if (!found) continue;
    const issue = await readIssue(space.id, found.id);
    return issue.error ? found : issue;
  }

  return findByOldKey();
}

/**
 * Create a new issue in the first to-do status of its space.
 *
 * @param {{ title: string, type: string, description?: string, assigned?: string }} data
 * @param {string} [spaceId]
 * @returns {Promise<object>}
 */
export async function createTask(data, spaceId) {
  return request('POST', tasksBasePath(spaceId), data);
}

/**
 * Update one or more fields of an existing task.
 *
 * @param {string} id
 * @param {{ title?: string, type?: string, description?: string, assigned?: string }} data
 * @param {string} [spaceId]
 * @returns {Promise<object>}
 */
export async function updateTask(id, data, spaceId) {
  return request('PUT', `${tasksBasePath(spaceId)}/${id}`, data);
}

/**
 * Move a task to another status of its space.
 *
 * @param {string} id
 * @param {string} to - Status id, such as 'in-review'.
 * @param {string} [spaceId]
 * @returns {Promise<object>}
 */
export async function moveTask(id, to, spaceId) {
  return request('PUT', `${tasksBasePath(spaceId)}/${id}/move`, { to });
}

/**
 * Permanently delete a task.
 *
 * @param {string} id
 * @param {string} [spaceId]
 * @returns {Promise<object>}
 */
export async function deleteTask(id, spaceId) {
  return request('DELETE', `${tasksBasePath(spaceId)}/${id}`);
}

/**
 * Update the attachments array for a task.
 *
 * @param {string} id
 * @param {Array} attachments
 * @param {string} [spaceId]
 * @param {'merge'|'replace'} [mode] - Defaults to 'merge' (PATCH — upsert by name, keep existing).
 *   Pass 'replace' to overwrite the entire array via PUT; an empty array clears all attachments.
 * @returns {Promise<object>}
 */
export async function updateAttachments(id, attachments, spaceId, mode) {
  const body = { attachments };
  if (mode === 'replace') {
    return request('PUT', `${tasksBasePath(spaceId)}/${id}/attachments`, body);
  }
  return request('PATCH', `${tasksBasePath(spaceId)}/${id}/attachments`, body);
}

/**
 * Delete all tasks from every column, clearing the entire board of a space.
 *
 * @param {string} [spaceId] - When omitted, clears the default space (legacy shim).
 * @returns {Promise<{ deleted: number }|{ error: true, code: string, message: string }>}
 */
export async function clearBoard(spaceId) {
  return request('DELETE', tasksBasePath(spaceId), null);
}

// ---------------------------------------------------------------------------
// Public API — Space management
// ---------------------------------------------------------------------------

/**
 * List all spaces.
 * @returns {Promise<object[]|{ error: true, code: string, message: string }>}
 */
export async function listSpaces() {
  return request('GET', '/spaces');
}

/**
 * The rules every agent follows with Prism, as this server serves them, with what its
 * installation adds.
 * @returns {Promise<{ text: string }|{ error: true, code: string, message: string }>}
 */
export function getAgentInstructions() {
  return request('GET', '/agent-instructions');
}

/**
 * Create a new space.
 * @param {string} name
 * @returns {Promise<object|{ error: true, code: string, message: string }>}
 */
export async function createSpace(name) {
  const body = { name };
  return request('POST', '/spaces', body);
}

/**
 * Rename a space.
 * @param {string} id
 * @param {string} name
 * @returns {Promise<object|{ error: true, code: string, message: string }>}
 */
export async function renameSpace(id, name) {
  const body = { name };
  return request('PUT', `/spaces/${id}`, body);
}

/**
 * Delete a space and all its tasks.
 * @param {string} id
 * @returns {Promise<{ deleted: boolean, id: string }|{ error: true, code: string, message: string }>}
 */
export async function deleteSpace(id) {
  return request('DELETE', `/spaces/${id}`);
}

// ---------------------------------------------------------------------------
// Comments — T-001 / T-002 (task-comments feature)
// ---------------------------------------------------------------------------

/**
 * Create a comment on a task.
 *
 * @param {{ spaceId: string, taskId: string, text: string, type: 'note', author?: string, parentId?: string }} params
 * @returns {Promise<object|{ error: true, code: string, message: string }>}
 */
export async function addComment({ spaceId, taskId, text, type, author = 'user', parentId }) {
  const body = { text, type, author };
  if (parentId    !== undefined) body.parentId    = parentId;
  return request('POST', `/spaces/${spaceId}/tasks/${taskId}/comments`, body);
}

// ---------------------------------------------------------------------------
// Working an issue: claim, report, block, hand in, let go
// ---------------------------------------------------------------------------

const taskPath = (spaceId, id) => `${tasksBasePath(spaceId)}/${encodeURIComponent(id)}`;

/** Take an issue. @returns {Promise<object>} The issue, or CLAIMED with who has it. */
export function claimTask({ id, spaceId, model, branch }) {
  return request('POST', `${taskPath(spaceId, id)}/claim`, { ...(model && { model }), ...(branch && { branch }) });
}

export function reportProgress({ id, spaceId, text }) {
  return request('POST', `${taskPath(spaceId, id)}/progress`, { text });
}

export function blockTask({ id, spaceId, reason, waitsFor, options }) {
  return request('POST', `${taskPath(spaceId, id)}/block`, { reason, ...(waitsFor && { waitsFor }), ...(options && { options }) });
}

export function submitTask({ id, spaceId, prUrl, summary, reviewer }) {
  return request('POST', `${taskPath(spaceId, id)}/submit`, { prUrl, ...(summary && { summary }), ...(reviewer && { reviewer }) });
}

export function answerTask({ id, spaceId, approved, text, questionId }) {
  return request('POST', `${taskPath(spaceId, id)}/answer`, { approved, text, questionId });
}

/** All that waits for whoever the token is of, in every space it reaches: up to the most Prism gives at once. */
export function listWaiting() {
  return request('GET', '/waiting?limit=100');
}

export function releaseTask({ id, spaceId, reason }) {
  return request('DELETE', `${taskPath(spaceId, id)}/claim`, reason ? { reason } : {});
}

// ---------------------------------------------------------------------------
// Search — cross-space full-text search
// ---------------------------------------------------------------------------

/**
 * Search tasks across all spaces: those with every word of the query, best match first.
 * Calls GET /tasks/search?q=<query>[&limit=<n>].
 *
 * @param {{ q: string, limit?: number }} params
 * @returns {Promise<{ query: string, count: number, results: Array<{task: object, spaceId: string, spaceName: string, column: string}> }|{ error: true, code: string, message: string }>}
 */
export async function searchTasks({ q, limit }) {
  const qs = new URLSearchParams({ q });
  if (limit) qs.set('limit', String(limit));
  return request('GET', `/tasks/search?${qs.toString()}`);
}

// ---------------------------------------------------------------------------
// Activity feed — ADR-1 (Activity Feed) §T-008
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// Artifacts: documents of a space, such as a design that tasks come from
// ---------------------------------------------------------------------------

const artifactsPath = (spaceId) => `/spaces/${encodeURIComponent(spaceId ?? 'default')}/artifacts`;

/**
 * Upload a document as an artifact of a space, optionally as the source or the result of a task,
 * or as the next version of another one.
 *
 * @param {{ spaceId?: string, name: string, file: { size: number, chunks: Iterable<Buffer> }, taskId?: string, as?: 'source'|'result', replaces?: string }} input
 * @returns {Promise<object>} { artifact, created, sameName } or an error.
 */
export function addArtifact({ spaceId, name, file, taskId, as, replaces }) {
  const query = new URLSearchParams({ name });
  if (taskId) query.set('taskId', taskId);
  if (as) query.set('as', as);
  if (replaces) query.set('replaces', replaces);
  return request('POST', `${artifactsPath(spaceId)}?${query}`, null, { file });
}

/** Where the bytes of an artifact are, for whoever has a token. */
export function artifactContentUrl({ spaceId, id }) {
  return resolveUrl(BASE_URL, `${artifactsPath(spaceId)}/${encodeURIComponent(id)}/content`).url;
}

/** What an artifact is, and the tasks that came from it. */
export function getArtifact({ spaceId, id }) {
  return request('GET', `${artifactsPath(spaceId)}/${encodeURIComponent(id)}`);
}

/** A page of the words of an artifact: { name, mime, version, replacedBy, text, offset, nextOffset, total }. */
export function readArtifactText({ spaceId, id, offset, limit, raw }) {
  const query = new URLSearchParams();
  if (offset !== undefined) query.set('offset', String(offset));
  if (limit !== undefined) query.set('limit', String(limit));
  if (raw) query.set('raw', '1');
  return request('GET', `${artifactsPath(spaceId)}/${encodeURIComponent(id)}/text${query.size ? `?${query}` : ''}`);
}

/** The artifacts of a space, newest first; with taskId, the results of that task. */
export function listArtifacts({ spaceId, taskId }) {
  return request('GET', `${artifactsPath(spaceId)}${taskId ? `?taskId=${encodeURIComponent(taskId)}` : ''}`);
}
