/**
 * Prism — how long an agent may go quiet before what it had is not its own any more: its claim on
 * an issue (services/claims.js), or an answer or work sent back that it did not pick up
 * (services/waits.js).
 */

'use strict';

const LEASE_MS = 30 * 60 * 1000;

/** The lease can be shortened with PRISM_CLAIM_LEASE_MS, for tests of what happens at its end. */
function leaseMs() {
  const wanted = Number(process.env.PRISM_CLAIM_LEASE_MS);
  return Number.isFinite(wanted) && wanted > 0 ? wanted : LEASE_MS;
}

module.exports = { leaseMs };
