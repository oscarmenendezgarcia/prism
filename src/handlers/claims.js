'use strict';

/**
 * What an external agent does with an issue: claim it, report, say whom it waits for, hand it
 * in or let it go; and the answer of whoever an issue waits for. The state lives in
 * services/claims.js and services/waits.js. Here is who may, and what is asked. A progress note
 * after a block puts the agent back to work.
 *
 *   POST   …/tasks/:id/claim     { model?, branch? }
 *   POST   …/tasks/:id/progress  { text }
 *   POST   …/tasks/:id/block     { reason, waitsFor?, options? }: the name of a person or bot of the team, or «process»;
 *                                and the answers to pick from
 *   POST   …/tasks/:id/submit    { prUrl?, summary?, reviewer? }: one of the first two at least.
 *                                A person asks for the review of an issue with { reviewer, summary? }
 *   POST   …/tasks/:id/answer    { approved?, text?, questionId? }: from whoever it waits for, person or agent;
 *                                questionId when several questions of the issue are theirs to answer
 *   DELETE …/tasks/:id/claim     { reason? }
 *
 * Each answers with the issue. A server without accounts, which tests start, takes the
 * harness from the body (default 'other'); one with them takes it from the agent's token.
 */

const { sendJSON, sendError, parseBody, readActor, readMember, readWorker } = require('../utils/http');
const { PROCESS, isProcess, findTeammate } = require('../utils/teammates');

const TEXT_MAX = 5000;
const REASON_MAX = 1000;
const SHORT_MAX = 200;
const URL_MAX = 2048;
const OPTIONS_MAX = 6;
const OPTION_MAX = 100;

const STATUS_OF = {
  TASK_NOT_FOUND: 404, CLAIMED: 409, NOT_CLAIMED: 409, NOT_CLAIMABLE: 409, NOT_REVIEWABLE: 409, NOT_WAITING: 409, REVIEWER_KEPT: 409, WHICH_QUESTION: 409,
  NOT_YOURS_TO_ANSWER: 403, OWN_WORK: 403,
};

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

/** @returns {string|null} Why these are not answers to pick from. */
function optionsProblem(options) {
  const areTexts = Array.isArray(options) && options.every((option) => typeof option === 'string' && option.trim());
  if (!areTexts || options.length > OPTIONS_MAX) return `options must be a list of up to ${OPTIONS_MAX} answers, each a non-empty string`;
  return options.some((option) => option.trim().length > OPTION_MAX) ? `each of options must not exceed ${OPTION_MAX} characters: what it means goes in reason` : null;
}

/** @returns {string|null} Why this is not an address of a pull request. */
function prUrlProblem(value) {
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
    if (!worker) sendError(res, 403, 'AGENT_TOKEN_REQUIRED', 'Only an agent token can do this. A member connects one in Agents & API, in the account menu.');
    return worker;
  }

  /** Reads the body and checks its texts, or null after answering what is wrong. */
  async function readTexts(req, res, checks) {
    const body = await readBody(req, res);
    if (!body) return null;
    const problem = checks.map(([name, max, required]) => textProblem(name, body[name], max, required)).filter(Boolean).join('; ');
    if (!problem) return body;
    sendError(res, 400, 'VALIDATION_ERROR', problem);
    return null;
  }

  /**
   * Whom a name stands for.
   *
   * @returns {{ id: string, name: string }|undefined|null} Undefined without a name; null after
   *   answering that it is nobody an issue of this space can wait for.
   */
  function teammate(req, res, name) {
    if (!name?.trim()) return undefined;
    // Without accounts there is nobody to check against.
    if (req.user?.unverified) return { id: `local:${name.trim()}`, name: name.trim() };
    const { member, problem } = findTeammate(store.accounts, spaceId, name);
    if (problem) sendError(res, 400, 'UNKNOWN_TEAMMATE', problem);
    return member ?? null;
  }

  /** Reads the body and the worker, and checks the fields: what the call needs, or null. */
  async function prepare(req, res, checks) {
    const body = await readTexts(req, res, checks);
    if (!body) return null;
    const worker = workerOf(req, res, body);
    return worker ? { body, worker } : null;
  }

  async function handleClaim(req, res, taskId) {
    const asked = await prepare(req, res, [['model', SHORT_MAX], ['branch', SHORT_MAX]]);
    if (!asked) return;
    const { body, worker } = asked;
    const client = String(req.headers['x-prism-client'] ?? '').trim().slice(0, SHORT_MAX) || undefined;
    reply(res, store.claimTask(spaceId, taskId, worker, { model: body.model?.trim(), branch: body.branch?.trim(), client }));
  }

  async function handleProgress(req, res, taskId) {
    const asked = await prepare(req, res, [['text', TEXT_MAX, true]]);
    if (asked) reply(res, store.reportProgress(spaceId, taskId, asked.worker, asked.body.text.trim()));
  }

  async function handleBlock(req, res, taskId) {
    const asked = await prepare(req, res, [['reason', REASON_MAX, true], ['waitsFor', SHORT_MAX]]);
    if (!asked) return;
    const { body, worker } = asked;
    const forProcess = isProcess(body.waitsFor ?? '');
    const options = body.options ?? [];
    const problem = optionsProblem(options) ?? (forProcess && options.length > 0 ? 'options are answers to a question: nobody answers a process' : null);
    if (problem) return sendError(res, 400, 'VALIDATION_ERROR', problem);
    const waitsFor = forProcess ? PROCESS : teammate(req, res, body.waitsFor);
    if (waitsFor !== null) reply(res, store.blockClaim(spaceId, taskId, worker, { reason: body.reason.trim(), waitsFor, options: [...new Set(options.map((option) => option.trim()))] }));
  }

  async function handleSubmit(req, res, taskId) {
    const body = await readTexts(req, res, [['prUrl', URL_MAX], ['summary', TEXT_MAX], ['reviewer', SHORT_MAX]]);
    if (!body) return;
    const summary = body.summary?.trim() || undefined;
    const member = readMember(req, body);
    if (!member.worker && body.reviewer?.trim()) {
      const reviewer = teammate(req, res, body.reviewer);
      if (reviewer) reply(res, store.askReview(spaceId, taskId, { member, reviewer, summary }));
      return;
    }
    const worker = workerOf(req, res, body);
    if (!worker) return;
    const prUrl = body.prUrl?.trim() || undefined;
    if (!prUrl && !summary) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Without a prUrl, summary is required: say what came out of the work and where it is');
    }
    const problem = prUrl && prUrlProblem(prUrl);
    if (problem) return sendError(res, 400, 'VALIDATION_ERROR', problem);
    const reviewer = teammate(req, res, body.reviewer);
    if (reviewer !== null) reply(res, store.submitClaim(spaceId, taskId, worker, { prUrl, summary, reviewer }));
  }

  async function handleAnswer(req, res, taskId) {
    const body = await readTexts(req, res, [['text', TEXT_MAX], ['questionId', SHORT_MAX]]);
    if (!body) return;
    if (body.approved !== undefined && typeof body.approved !== 'boolean') {
      return sendError(res, 400, 'VALIDATION_ERROR', 'approved must be true or false');
    }
    reply(res, store.answerWait(spaceId, taskId, readMember(req, body), { approved: body.approved, text: body.text?.trim() || undefined, questionId: body.questionId || undefined }));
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

  return { handleClaim, handleProgress, handleBlock, handleSubmit, handleAnswer, handleRelease };
}

module.exports = { createClaimHandlers };
