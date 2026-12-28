/**
 * Prism — how long an agent may go quiet before what it had is not for it alone: its claim on an
 * issue, that another agent may then take (services/claims.js), or an answer or work sent back that
 * it did not pick up (services/waits.js).
 */

'use strict';

const LEASE_MS = 30 * 60 * 1000;

/** The lease can be shortened with PRISM_CLAIM_LEASE_MS, for tests of what happens at its end. */
function leaseMs() {
  const wanted = Number(process.env.PRISM_CLAIM_LEASE_MS);
  return Number.isFinite(wanted) && wanted > 0 ? wanted : LEASE_MS;
}

/** Whether a claim is quiet, from its row. One that waits never is: the agent has nothing to do meanwhile. */
const isQuiet = ({ state, expires_at: expiresAt }) => state !== 'blocked' && Date.parse(expiresAt) <= Date.now();
/** The same in SQL, over task_claims as tc, with the time in @fNow. */
const IS_QUIET = "(tc.state != 'blocked' AND tc.expires_at <= @fNow)";

module.exports = { leaseMs, isQuiet, IS_QUIET };
