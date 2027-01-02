/**
 * Prism — the routes of the links that connect an agent (services/agentLinks.js).
 *
 *   POST  /agent-links       { spaceIds?, days? }   its person, signed in: a new link
 *   PATCH /agent-links/:id   { spaceIds?, days? }   what it will give, until it is used
 *   GET   /agent-links/:id                          the agents it has given a key to
 *   DELETE /agent-links/:id                         ends it, and those keys
 *   POST  /agent-links/look  { code }               anyone with the code: whose it is
 *   POST  /agent-links/use   { code, agents, computer }   and a key for each agent
 *
 * The code comes in the body, never in an address, which proxies write down.
 */

'use strict';

const { sendJSON, sendError } = require('../utils/http');
const { plainLine } = require('../utils/plainText');

/** The agents the command sets up (bin/join.js). */
const CONNECTS = ['claude-code', 'codex', 'pi', 'hermes'];
const LINK_ROUTE = /^\/api\/v1\/agent-links\/([^/]+)$/;
const PLACE_MAX = 50;
/** The one it uses, and another whose answer was lost. */
const KEYS_MAX = 2;

const WRONG_CODES_WINDOW_MS = 60 * 60 * 1000;
const WRONG_CODES_PER_ADDRESS = 20;

const WHY = {
  LINK_UNKNOWN: [404, 'This link is not one of this Prism. Check that you copied all of it.'],
  LINK_USED:    [410, 'This link was already used. Make a new one in Prism.'],
  LINK_EXPIRED: [410, 'This link has expired. Make a new one in Prism.'],
};

/** @returns {{ agents: object[], computer: string }|null} Who asks for keys, or null if that is not well said. */
function whoAsks({ agents, computer }) {
  if (!Array.isArray(agents) || agents.length === 0 || agents.length > CONNECTS.length) return null;
  if (!agents.every((agent) => CONNECTS.includes(agent?.harness))) return null;
  if (new Set(agents.map((agent) => agent.harness)).size !== agents.length) return null;
  return {
    computer: plainLine(computer, PLACE_MAX) || 'Unknown computer',
    agents: agents.map(({ harness, folder, keys }) => ({
      harness, folder: plainLine(folder, PLACE_MAX) || 'agent', keys: Array.isArray(keys) ? keys.filter((key) => typeof key === 'string').slice(0, KEYS_MAX) : [],
    })),
  };
}

/**
 * @param {object} deps
 * @param {import('../services/store').Store} deps.store
 * @param {Function} deps.readBody
 * @param {Function} deps.reachOf - The spaces and the days of a new token, checked.
 * @param {Function} deps.clientAddress
 * @param {Function} deps.createCounter
 * @returns {(req: object, res: object, urlPath: string) => Promise<boolean>} Whether it was one of these.
 */
function createAgentLinkRoutes({ store: { agentLinks }, readBody, reachOf, clientAddress, createCounter }) {
  const wrongCodes = createCounter({ windowMs: WRONG_CODES_WINDOW_MS });

  /** A good link is never held back, so nobody can close the door to the others. */
  function refuse(req, res, error) {
    if (error === 'LINK_UNKNOWN') {
      const address = clientAddress(req);
      if (wrongCodes.count(address) >= WRONG_CODES_PER_ADDRESS) {
        res.setHeader('Retry-After', String(WRONG_CODES_WINDOW_MS / 1000));
        return sendError(res, 429, 'TOO_MANY_ATTEMPTS', 'Too many wrong links. Try again in an hour.');
      }
      wrongCodes.bump(address);
    }
    const [status, message] = WHY[error];
    sendError(res, status, error, message);
  }

  async function handleWithCode(req, res, answer) {
    const body = await readBody(req, res);
    if (!body) return;
    const result = answer(typeof body.code === 'string' ? body.code : '', body);
    if (!result) return sendError(res, 400, 'VALIDATION_ERROR', `agents must be a list of { harness, folder }, one for each of: ${CONNECTS.join(', ')}.`);
    if (result.error) return refuse(req, res, result.error);
    sendJSON(res, 200, result);
  }

  function useLink(code, body) {
    const who = whoAsks(body);
    return who && agentLinks.use(code, who);
  }

  async function handleReach(req, res, id) {
    const body = await readBody(req, res);
    if (!body) return;
    const reach = reachOf(body);
    if (reach.error) return sendError(res, 400, 'VALIDATION_ERROR', reach.error);
    if (!id) return sendJSON(res, 201, agentLinks.create({ userId: req.user.id, ...reach }));
    if (!agentLinks.change(id, req.user.id, reach)) return sendError(res, 404, 'NOT_FOUND', 'You have no such link to change: it was used, or its time ran out.');
    sendJSON(res, 200, { id, ...reach });
  }

  return async function handle(req, res, urlPath) {
    const { method } = req;
    const id = LINK_ROUTE.exec(urlPath)?.[1];
    if (!id && urlPath !== '/api/v1/agent-links') return false;
    res.setHeader('Cache-Control', 'no-store');
    if (method === 'POST' && !id) await handleReach(req, res);
    else if (method === 'POST' && id === 'look') await handleWithCode(req, res, agentLinks.look);
    else if (method === 'POST' && id === 'use') await handleWithCode(req, res, useLink);
    else if (method === 'PATCH' && id) await handleReach(req, res, id);
    else if (method === 'GET' && id) {
      const status = agentLinks.statusOf(id, req.user.id);
      if (status) sendJSON(res, 200, status);
      else sendError(res, 404, 'NOT_FOUND', 'You have no such link.');
    } else if (method === 'DELETE' && id) {
      if (agentLinks.drop(id, req.user.id)) sendJSON(res, 200, { deleted: true, id });
      else sendError(res, 404, 'NOT_FOUND', 'You have no such link.');
    } else return false;
    return true;
  };
}

module.exports = { createAgentLinkRoutes };
