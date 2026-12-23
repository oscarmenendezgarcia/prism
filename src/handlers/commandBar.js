/**
 * Prism — the ⌘K bar's model: it suggests, and a person accepts.
 *
 *   GET  /api/v1/command-bar                         → whether this server has a model for the bar
 *   POST /api/v1/command-bar/interpret               {spaceId, text, taskId?} → what the model suggests
 *   POST /api/v1/command-bar/interpret/:id/verdict   {verdict} → what the person did with it
 *   X-Prism-Proposal: <id>                           on the route that does it: accepts the suggestion
 *
 * Interpreting runs nothing: it answers a suggestion (a tool of ALLOWED and its arguments) for
 * the person to confirm, and keeps every phrase, answer and outcome to learn from. Accepting is
 * the usual request of the usual route, with the person's own permissions, naming the suggestion:
 * it goes through only if it is what was suggested, once, and on an issue that has not changed
 * since. Off unless PRISM_COMMAND_BAR_MODEL_URL is set (src/services/commandBar/model.js).
 */

'use strict';

const { isDeepStrictEqual } = require('node:util');

const { sendJSON, sendError, parseBody, readActor } = require('../utils/http');
const { workerHarnesses } = require('../utils/workerHarnesses');
const { ModelError, askModel, modelConfig } = require('../services/commandBar/model');
const { checkAllowed, translate } = require('../services/commandBar/translate');
const { COMMAND_BAR_VERDICTS } = require('../services/store');
const { mayRequest } = require('../utils/permissions');
const { actForCommandBar, currentActor } = require('../utils/requestActor');

const INTERPRET_PATH = '/api/v1/command-bar/interpret';

/** About the longest a phrase in the training set gets, with room to spare. */
const MAX_PHRASE_CHARS = 500;

async function readBody(req, res) {
  try {
    const body = await parseBody(req);
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
    sendError(res, 400, 'VALIDATION_ERROR', 'The body must be a JSON object.');
  } catch (err) {
    if (err.message === 'PAYLOAD_TOO_LARGE') sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'The body is too large.');
    else if (err.message === 'ACCESS_CHANGED') sendError(res, 403, 'FORBIDDEN', 'Your access changed while this was on its way.');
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
  const { spaceId, taskId } = body;
  const phrase = typeof body.text === 'string' ? body.text.trim() : '';
  if (typeof spaceId !== 'string' || !spaceId) return sendError(res, 400, 'VALIDATION_ERROR', 'spaceId is required.');
  if (!phrase) return sendError(res, 400, 'VALIDATION_ERROR', 'text is required.');
  if (phrase.length > MAX_PHRASE_CHARS) return sendError(res, 400, 'VALIDATION_ERROR', `text is at most ${MAX_PHRASE_CHARS} characters.`);
  const space = spaceManager.getSpace(spaceId);
  if (!space.ok) return sendError(res, 404, 'SPACE_NOT_FOUND', space.message);
  if (taskId !== undefined && (typeof taskId !== 'string' || !store.getTask(spaceId, taskId))) {
    return sendError(res, 404, 'TASK_NOT_FOUND', 'The issue chosen is not in this space.');
  }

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

  const tasks = store.listTaskRefs(spaceId);
  const board = {
    spaceId,
    tasks,
    statuses: store.getStatuses(spaceId),
    roster: rosterOf(req, store),
    assignees: store.assignees(),
    chosen: tasks.find((task) => task.id === taskId),
  };
  const outcome = translate(raw, phrase, board);
  const id = store.logCommandBar({
    ...entry, rawOutput: raw, latencyMs, result: outcome.result, reason: outcome.reason,
    confidence: outcome.confidence, proposed: outcome.action, issue: outcome.issue,
  });
  return sendJSON(res, 200, {
    id,
    result: outcome.result,
    action: outcome.action ?? null,
    issue: outcome.issue ?? null,
    confidence: outcome.confidence ?? null,
    ...(outcome.question !== undefined && { question: outcome.question }),
    ...(outcome.reason !== undefined && { reason: outcome.reason }),
    ...(outcome.problem !== undefined && { problem: outcome.problem }),
    latencyMs,
  });
}

/**
 * How each tool that changes something is asked of the API: the route, and the arguments that go
 * in the body. `changes` is what it replaces of the issue, which must still be what the person saw.
 */
const ROUTES = {
  kanban_create_task: { method: 'POST', path: ({ spaceId }) => `/api/v1/spaces/${spaceId}/tasks`, body: ({ spaceId, ...fields }) => fields, changes: () => [] },
  kanban_update_task: { method: 'PUT', path: ({ spaceId, id }) => `/api/v1/spaces/${spaceId}/tasks/${id}`, body: ({ spaceId, id, ...fields }) => fields, changes: ({ spaceId, id, ...fields }) => Object.keys(fields) },
  kanban_move_task: { method: 'PUT', path: ({ spaceId, id }) => `/api/v1/spaces/${spaceId}/tasks/${id}/move`, body: ({ to }) => ({ to }), changes: () => ['statusId'] },
  kanban_add_comment: { method: 'POST', path: ({ spaceId, taskId }) => `/api/v1/spaces/${spaceId}/tasks/${taskId}/comments`, body: ({ text, type }) => ({ text, type }), changes: () => [] },
};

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
  const by = readActor(req);
  if (ROUTES[entry.proposed.tool]) {
    // Accepting something that changes issues is doing it: see handleAccept.
    if (body.verdict !== 'rejected') return sendError(res, 409, 'PROPOSAL_NOT_RUN', 'To accept this suggestion, send its request with X-Prism-Proposal.');
    if (!store.settleCommandBarProposal(id, body.verdict, by)) return sendError(res, 409, 'PROPOSAL_USED', 'This suggestion was already accepted or rejected.');
  } else {
    store.setCommandBarVerdict(id, body.verdict, by);
  }
  const updated = store.getCommandBarEntry(id);
  return sendJSON(res, 200, { id: updated.id, verdict: updated.verdict, verdictBy: updated.verdictBy, verdictAt: updated.verdictAt });
}

/** Whether the issue of a suggestion is still as the person saw it: which one it is, and what would change. */
function isCurrent({ proposed: { tool, args }, issue }, store) {
  if (!issue) return true;
  const now = store.listTaskRefs(args.spaceId).find((task) => task.id === issue.id);
  return !!now && ['key', 'title', ...ROUTES[tool].changes(args)].every((field) => isDeepStrictEqual(now[field], issue[field]));
}

/**
 * Carry out a suggestion: a request to the route that does it, naming it in X-Prism-Proposal. What
 * it changes is then recorded as the command bar's, for its person, which nothing else can do.
 * Only a new issue may differ from what was suggested, in the fields the bar may fill.
 *
 * From the check to the write nothing else runs: the body is already here, and the handlers write
 * without waiting for anything. And a suggestion is settled before it is run, so two requests
 * for the same one cannot both pass.
 *
 * @param {string} id - The suggestion's.
 * @param {() => Promise<void>} run - The request itself, as if it had no such header.
 */
async function handleAccept(req, res, store, id, run) {
  // An agent acts as its member, but the bar is for people.
  if (!req.user || !mayRequest(req.user, 'POST', INTERPRET_PATH)) return sendError(res, 403, 'FORBIDDEN', 'Only who may ask the ⌘K bar can accept what it suggests.');
  const mismatch = () => sendError(res, 409, 'PROPOSAL_MISMATCH', 'This request is not what the ⌘K bar suggested.');
  const entry = store.getCommandBarEntry(id);
  if (!entry || entry.memberId !== memberIdOf(req)) return sendError(res, 404, 'PROPOSAL_NOT_FOUND', 'You have no such suggestion.');
  const route = entry.proposed && ROUTES[entry.proposed.tool];
  if (!route) return mismatch();
  const { tool, args } = entry.proposed;
  if (req.method !== route.method || req.url !== route.path(args)) return mismatch();
  const body = await readBody(req, res);
  if (!body) return;

  const asSuggested = isDeepStrictEqual(body, route.body(args));
  const mayDiffer = tool === 'kanban_create_task' && !('spaceId' in body) && !checkAllowed(tool, { ...body, spaceId: args.spaceId });
  if (!asSuggested && !mayDiffer) return mismatch();
  if (entry.verdict) return sendError(res, 409, 'PROPOSAL_USED', 'This suggestion was already accepted or rejected.');
  if (!isCurrent(entry, store)) return sendError(res, 409, 'PROPOSAL_STALE', 'The issue has changed since this was suggested.');
  if (!store.settleCommandBarProposal(id, asSuggested ? 'accepted' : 'edited', readActor(req))) {
    return sendError(res, 409, 'PROPOSAL_USED', 'This suggestion was already accepted or rejected.');
  }

  actForCommandBar(req, { id, model: entry.model });
  await run();
  // Refused, so nothing was done: it can be accepted again. After a failure of the server nobody
  // knows, and doing it twice would be worse.
  if (res.statusCode >= 400 && res.statusCode < 500) store.reopenCommandBarProposal(id);
}

/** Whether this server has a model for the bar: the interface offers it only then. */
function handleStatus(res) {
  return sendJSON(res, 200, { model: modelConfig() !== null });
}

module.exports = { MAX_PHRASE_CHARS, handleAccept, handleInterpret, handleStatus, handleVerdict };
