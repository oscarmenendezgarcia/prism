/**
 * Prism — who is behind what a request changes, typed: a person (member), an agent of some
 * harness, the command bar, or Prism itself. It comes from the session or the token of the
 * request, never from what the request says, so that the history can tell them apart and
 * what agents propose and people correct can be learnt from.
 *
 * The request is kept for the code it calls, so that the history reads it where it writes,
 * without every caller passing it along.
 */

'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');

const ACTOR_KINDS = ['member', 'agent', 'command_bar', 'system'];

const requests = new AsyncLocalStorage();

/** What Prism does on its own: ending the claim of an agent without a key, a status that goes. */
const SYSTEM_ACTOR = Object.freeze({ kind: 'system', memberId: null, harness: null, requestId: null, trusted: true });

const ON_ITS_OWN = Object.freeze({ system: true });

/** Requests that carry out a suggestion of the ⌘K bar, once the server has checked it. */
const proposals = new WeakMap();

/**
 * From here on, what this request changes was suggested by the command bar and accepted by its
 * person. Only for handlers/commandBar.js, which checks that it is so.
 *
 * @param {{ id: string, model: string|null }} proposal
 */
const actForCommandBar = (req, proposal) => { proposals.set(req, proposal); };

/** Run fn with req as the request of whatever it calls. */
const withRequest = (req, fn) => requests.run(req, fn);

/**
 * Run fn as Prism itself, even inside a request that set it off (deleting the key of an agent).
 * The only way to be system: a name, such as a person called «Prism», is never enough.
 */
const asSystem = (fn) => requests.run(ON_ITS_OWN, fn);

/** What groups the acts of one order, such as one of the command bar: an id the client makes. */
function requestIdOf(req) {
  const id = req.headers?.['x-prism-request-id'];
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

/**
 * Who acts now. Without a request it is Prism: a timer, a start-up. On a server without
 * accounts nobody is known for sure, so what is recorded there is not to be trusted.
 *
 * What the command bar suggested carries the id of the suggestion as its requestId, and its model.
 *
 * @returns {{ kind: string, memberId: string|null, harness: string|null, requestId: string|null, trusted: boolean, model?: string|null }}
 */
function currentActor() {
  const req = requests.getStore();
  if (!req || req === ON_ITS_OWN) return SYSTEM_ACTOR;
  const user = req.user;
  // A request nobody is behind yet (sign-up, a public route) changes nothing of issues.
  if (!user) return { kind: 'member', memberId: null, harness: null, requestId: null, trusted: false };
  const proposal = proposals.get(req);
  if (proposal) {
    return { kind: 'command_bar', memberId: user.unverified ? null : user.id, harness: null, requestId: proposal.id, trusted: !user.unverified, model: proposal.model };
  }
  const requestId = requestIdOf(req);
  if (user.unverified) return { kind: 'member', memberId: null, harness: null, requestId, trusted: false };
  if (user.agent) return { kind: 'agent', memberId: user.id, harness: user.agent.harness, requestId, trusted: true };
  // An agent Prism runs itself (the executor, off in 2.0). Its token does not say who started it.
  if (user.run) return { kind: 'agent', memberId: null, harness: null, requestId, trusted: true };
  return { kind: 'member', memberId: user.id, harness: null, requestId, trusted: true };
}

module.exports = { ACTOR_KINDS, SYSTEM_ACTOR, actForCommandBar, asSystem, currentActor, withRequest };
