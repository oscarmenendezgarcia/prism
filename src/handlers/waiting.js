'use strict';

/**
 * GET /api/v1/waiting — all that waits for whoever asks, in every space they reach: reviews to
 * give, questions to answer, answers to what they asked and work sent back to them. For a
 * person, also the questions agents ask without naming anyone, and what an agent of theirs did
 * not pick up in time. See services/waits.js.
 *
 *   ?limit=1..100 (50) → { total, waiting: [{ id, key, title, spaceId, spaceName, kind, member, from, text, since }] }
 */

const { sendJSON, sendError, readMember } = require('../utils/http');

const LIMIT_DEFAULT = 50;
const LIMIT_MAX = 100;

/** @param {object[]} spaces - Those whoever asks may know of. */
function handleGetWaiting(req, res, store, spaces) {
  const asked = new URL(req.url, 'http://localhost').searchParams.get('limit');
  const limit = asked === null ? LIMIT_DEFAULT : Number(asked);
  if (!Number.isInteger(limit) || limit < 1 || limit > LIMIT_MAX) {
    return sendError(res, 400, 'VALIDATION_ERROR', `limit must be a whole number from 1 to ${LIMIT_MAX}`);
  }
  store.expireClaims();
  return sendJSON(res, 200, store.listWaitingFor({ member: readMember(req), spaceIds: spaces.map((space) => space.id), limit }));
}

module.exports = { handleGetWaiting };
