/**
 * Prism — the ⌘K bar's model, in shadow mode.
 *
 *   POST /api/v1/command-bar/interpret               {spaceId, text} → what the model suggests
 *   POST /api/v1/command-bar/interpret/:id/verdict   {verdict}       → what the person did with it
 *
 * Interpreting runs nothing: it answers a suggestion (a tool of ALLOWED and its arguments) for
 * the person to confirm, and keeps every phrase, answer and outcome to learn from. Off unless
 * PRISM_COMMAND_BAR_MODEL_URL is set (src/services/commandBar/model.js).
 */

'use strict';

const { sendJSON, sendError, parseBody, readActor } = require('../utils/http');
const { workerHarnesses } = require('../utils/workerHarnesses');
const { ModelError, askModel, modelConfig } = require('../services/commandBar/model');
const { translate } = require('../services/commandBar/translate');
const { COMMAND_BAR_VERDICTS } = require('../services/store');
const { currentActor } = require('../utils/requestActor');

/** About the longest a phrase in the training set gets, with room to spare. */
const MAX_PHRASE_CHARS = 500;

async function readBody(req, res) {
  try {
    const body = await parseBody(req);
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
    sendError(res, 400, 'VALIDATION_ERROR', 'The body must be a JSON object.');
  } catch (err) {
    if (err.message === 'PAYLOAD_TOO_LARGE') sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'The body is too large.');
    else sendError(res, 400, 'INVALID_JSON', 'Request body must be valid JSON');
  }
  return null;
}

/** Who issues may be assigned to: the active people, and the harnesses agents work from. */
function rosterOf(req, store) {
  const people = store.accounts.listUsers().filter((u) => u.active).map((u) => u.name);
  const harnesses = workerHarnesses().filter((h) => h.id !== 'other').map((h) => h.label);
  // Without accounts there is nobody to check against but whoever issues already have.
  const known = req.user?.unverified ? store.assignees() : [];
  return [...new Set([...people, ...harnesses, ...known])];
}

/** Who asks, as the log keeps it. */
function memberIdOf(req) {
  return req.user && !req.user.unverified ? req.user.id : null;
}

async function handleInterpret(req, res, store, spaceManager) {
  const config = modelConfig();
  if (!config) {
    return sendError(res, 404, 'COMMAND_BAR_MODEL_OFF', 'The ⌘K bar has no model on this server. Set PRISM_COMMAND_BAR_MODEL_URL to turn it on.');
  }
  const body = await readBody(req, res);
  if (!body) return;
  const { spaceId } = body;
  const phrase = typeof body.text === 'string' ? body.text.trim() : '';
  if (typeof spaceId !== 'string' || !spaceId) return sendError(res, 400, 'VALIDATION_ERROR', 'spaceId is required.');
  if (!phrase) return sendError(res, 400, 'VALIDATION_ERROR', 'text is required.');
  if (phrase.length > MAX_PHRASE_CHARS) return sendError(res, 400, 'VALIDATION_ERROR', `text is at most ${MAX_PHRASE_CHARS} characters.`);
  const space = spaceManager.getSpace(spaceId);
  if (!space.ok) return sendError(res, 404, 'SPACE_NOT_FOUND', space.message);

  // X-Prism-Request-Id, to tie the suggestion to what is done with it once it can be applied.
  const entry = { actor: readActor(req), memberId: memberIdOf(req), requestId: currentActor().requestId, spaceId, phrase, model: config.model };
  const started = Date.now();
  let raw;
  try {
    raw = await askModel(config, phrase);
  } catch (err) {
    if (!(err instanceof ModelError)) throw err;
    const latencyMs = Date.now() - started;
    const id = store.logCommandBar({ ...entry, latencyMs, result: 'model_error', reason: err.message });
    const status = err.kind === 'timeout' ? 504 : 502;
    return sendError(res, status, err.kind === 'timeout' ? 'COMMAND_BAR_MODEL_TIMEOUT' : 'COMMAND_BAR_MODEL_ERROR', err.message, { id });
  }
  const latencyMs = Date.now() - started;

  const board = {
    spaceId,
    tasks: store.listTaskRefs(spaceId),
    statuses: store.getStatuses(spaceId),
    roster: rosterOf(req, store),
  };
  const outcome = translate(raw, phrase, board);
  const id = store.logCommandBar({
    ...entry, rawOutput: raw, latencyMs, result: outcome.result, reason: outcome.reason,
    confidence: outcome.confidence, proposed: outcome.action,
  });
  return sendJSON(res, 200, {
    id,
    result: outcome.result,
    action: outcome.action ?? null,
    confidence: outcome.confidence ?? null,
    ...(outcome.question !== undefined && { question: outcome.question }),
    ...(outcome.reason !== undefined && { reason: outcome.reason }),
    latencyMs,
  });
}

async function handleVerdict(req, res, store, id) {
  const entry = store.getCommandBarEntry(id);
  if (!entry) return sendError(res, 404, 'NOT_FOUND', 'There is no such interpretation.');
  const own = !entry.memberId || entry.memberId === memberIdOf(req) || req.user?.role === 'admin';
  if (!own) return sendError(res, 403, 'FORBIDDEN', 'Only whoever asked, or an admin, says what became of it.');
  // Only a suggestion can be accepted, edited or rejected: not a question, nothing, or an error.
  if (entry.result !== 'ok') return sendError(res, 409, 'NO_SUGGESTION', `This interpretation suggested nothing (${entry.result}).`);
  const body = await readBody(req, res);
  if (!body) return;
  if (!COMMAND_BAR_VERDICTS.includes(body.verdict)) {
    return sendError(res, 400, 'VALIDATION_ERROR', `verdict must be one of: ${COMMAND_BAR_VERDICTS.join(', ')}.`);
  }
  const updated = store.setCommandBarVerdict(id, body.verdict, readActor(req));
  return sendJSON(res, 200, { id: updated.id, verdict: updated.verdict, verdictBy: updated.verdictBy, verdictAt: updated.verdictAt });
}

module.exports = { MAX_PHRASE_CHARS, handleInterpret, handleVerdict };
