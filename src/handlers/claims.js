'use strict';

/**
 * What an external agent does with an issue: claim it, report, ask, get blocked, hand it in
 * or let it go. The state lives in services/claims.js. Here is who may, and what is asked.
 *
 *   POST   …/tasks/:id/claim     { model?, branch? }
 *   POST   …/tasks/:id/progress  { text }
 *   POST   …/tasks/:id/block     { reason }
 *   POST   …/tasks/:id/unblock
 *   POST   …/tasks/:id/submit    { prUrl, summary? }
 *   DELETE …/tasks/:id/claim     { reason? }
 *
 * Each answers with the issue. A server without accounts, which tests start, takes the
 * harness from the body (default 'other'); one with them takes it from the agent's token.
 */

const { sendJSON, sendError, parseBody, readActor, readWorker } = require('../utils/http');

const TEXT_MAX = 5000;
const REASON_MAX = 1000;
const SHORT_MAX = 200;
const URL_MAX = 2048;

const STATUS_OF = { TASK_NOT_FOUND: 404, CLAIMED: 409, NOT_CLAIMED: 409, NOT_CLAIMABLE: 409 };

/** @returns {Promise<object|null>} The body, or null after answering that it cannot be read. */
async function readBody(req, res) {
  try {
    return (await parseBody(req)) ?? {};
  } catch (err) {
    if (err.message === 'PAYLOAD_TOO_LARGE') sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds 512 KB limit');
    else sendError(res, 400, 'INVALID_JSON', 'Request body must be valid JSON');
    return null;
  }
}

/** A text of this length, or what is wrong with it. `required` false lets it be left out. */
function textProblem(name, value, max, required) {
  if (value === undefined || value === null) return required ? `${name} is required` : null;
  if (typeof value !== 'string' || (required && value.trim().length === 0)) return `${name} must be a${required ? ' non-empty' : ''} string`;
  return value.trim().length > max ? `${name} must not exceed ${max} characters` : null;
}

/** @returns {string|null} Why this is not an address of a pull request. */
function prUrlProblem(value) {
  if (typeof value !== 'string' || value.length > URL_MAX) return `prUrl must be an address of up to ${URL_MAX} characters`;
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol) ? null : 'prUrl must start with http:// or https://';
  } catch {
    return 'prUrl must be a valid address';
  }
}

/**
 * @param {object} deps
 * @param {import('../services/store').Store} deps.store
 * @param {string} deps.spaceId
 * @param {Function} deps.present - How an issue is sent: without the content of its files.
 */
function createClaimHandlers({ store, spaceId, present }) {
  function reply(res, result) {
    if (result.error) {
      const { code, message, ...extra } = result.error;
      return sendError(res, STATUS_OF[code] ?? 400, code, message, extra);
    }
    return sendJSON(res, 200, present(result.task));
  }

  /** The agent that asks, or the answer that it must be one. */
  function workerOf(req, res, body) {
    const worker = readWorker(req, { ...body, harness: body.harness ?? 'other' });
    if (!worker) sendError(res, 403, 'AGENT_TOKEN_REQUIRED', 'Only an agent token can do this. A member makes one in Settings, Agents.');
    return worker;
  }

  /** Reads the body and the worker, and checks the fields: what the call needs, or null. */
  async function prepare(req, res, checks) {
    const body = await readBody(req, res);
    if (!body) return null;
    const problems = checks.map(([name, max, required]) => textProblem(name, body[name], max, required)).filter(Boolean);
    if (!problems.length && checks.some(([name]) => name === 'prUrl')) problems.push(prUrlProblem(body.prUrl.trim()));
    const problem = problems.filter(Boolean).join('; ');
    if (problem) {
      sendError(res, 400, 'VALIDATION_ERROR', problem);
      return null;
    }
    const worker = workerOf(req, res, body);
    return worker ? { body, worker } : null;
  }

  async function handleClaim(req, res, taskId) {
    const asked = await prepare(req, res, [['model', SHORT_MAX], ['branch', SHORT_MAX]]);
    if (!asked) return;
    const { body, worker } = asked;
    const client = String(req.headers['x-prism-client'] ?? '').trim().slice(0, SHORT_MAX) || undefined;
    store.expireClaims();
    reply(res, store.claimTask(spaceId, taskId, worker, { model: body.model?.trim(), branch: body.branch?.trim(), client }));
  }

  async function handleProgress(req, res, taskId) {
    const asked = await prepare(req, res, [['text', TEXT_MAX, true]]);
    if (asked) reply(res, store.reportProgress(spaceId, taskId, asked.worker, asked.body.text.trim()));
  }

  async function handleBlock(req, res, taskId) {
    const asked = await prepare(req, res, [['reason', REASON_MAX, true]]);
    if (asked) reply(res, store.blockClaim(spaceId, taskId, asked.worker, asked.body.reason.trim()));
  }

  /** The agent itself, or a person who sorted what blocked it. */
  async function handleUnblock(req, res, taskId) {
    const body = await readBody(req, res);
    if (!body) return;
    const actor = readActor(req);
    if (req.user?.agent || (req.user?.unverified && body.harness)) {
      const worker = workerOf(req, res, body);
      if (worker) reply(res, store.unblockClaim(spaceId, taskId, { actor, worker }));
      return;
    }
    reply(res, store.unblockClaim(spaceId, taskId, { actor }));
  }

  async function handleSubmit(req, res, taskId) {
    const asked = await prepare(req, res, [['prUrl', URL_MAX, true], ['summary', TEXT_MAX]]);
    if (!asked) return;
    const { body, worker } = asked;
    reply(res, store.submitClaim(spaceId, taskId, worker, { prUrl: body.prUrl.trim(), summary: body.summary?.trim() || undefined }));
  }

  /** The agent that holds the issue, or a member or an admin who frees it. */
  async function handleRelease(req, res, taskId) {
    const body = await readBody(req, res);
    if (!body) return;
    const problem = textProblem('reason', body.reason, REASON_MAX, false);
    if (problem) return sendError(res, 400, 'VALIDATION_ERROR', problem);
    const reason = body.reason?.trim() || null;
    const actor = readActor(req);
    if (req.user?.agent || (req.user?.unverified && body.harness)) {
      const worker = workerOf(req, res, body);
      if (worker) reply(res, store.releaseClaim(spaceId, taskId, { actor, worker, reason }));
      return;
    }
    reply(res, store.releaseClaim(spaceId, taskId, { actor, reason }));
  }

  return { handleClaim, handleProgress, handleBlock, handleUnblock, handleSubmit, handleRelease };
}

module.exports = { createClaimHandlers };
