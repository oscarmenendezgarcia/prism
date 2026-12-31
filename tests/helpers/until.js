'use strict';

/** Whether something comes to be, looked at every few milliseconds. */
async function until(what, ms = 3000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 5))) if (await what()) return true;
  return false;
}

module.exports = { until };
