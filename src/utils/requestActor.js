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

/** Run fn with req as the request of whatever it calls. */
const withRequest = (req, fn) => requests.run(req, fn);

/** What groups the acts of one order, such as one of the command bar: an id the client makes. */
function requestIdOf(req) {
  const id = req.headers?.['x-prism-request-id'];
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

/**
 * Who acts now. Without a request it is Prism: a timer, a start-up. On a server without
 * accounts nobody is known for sure, so what is recorded there is not to be trusted.
 *
 * @returns {{ kind: string, memberId: string|null, harness: string|null, requestId: string|null, trusted: boolean }}
 */
function currentActor() {
  const req = requests.getStore();
  const user = req?.user;
  if (!user) return { kind: 'system', memberId: null, harness: null, requestId: null, trusted: true };
  const requestId = requestIdOf(req);
  if (user.unverified) return { kind: 'member', memberId: null, harness: null, requestId, trusted: false };
  if (user.agent) return { kind: 'agent', memberId: user.id, harness: user.agent.harness, requestId, trusted: true };
  // An agent Prism runs itself (the executor, off in 2.0): it acts for whoever started it.
  if (user.run) return { kind: 'agent', memberId: null, harness: null, requestId, trusted: true };
  return { kind: 'member', memberId: user.id, harness: null, requestId, trusted: true };
}

module.exports = { ACTOR_KINDS, currentActor, withRequest };
