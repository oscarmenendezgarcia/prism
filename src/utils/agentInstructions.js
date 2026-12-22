/**
 * The rules every agent follows when it works with Prism, served by Prism itself: in the
 * `instructions` of the MCP server's `initialize`, and at GET /api/v1/agent-instructions for
 * agents that use the REST API. One text, so no bot keeps a copy of its own.
 *
 * The text is src/agent-instructions.md. An installation can add its own after it (which space
 * takes feedback on Prism, the repository and branch to work on…) in agent-instructions.md in
 * its data directory: whoever can write there already runs the server.
 */

'use strict';

const fs   = require('fs');
const path = require('path');

const BASE_FILE     = path.join(__dirname, '..', 'agent-instructions.md');
const INSTANCE_FILE = 'agent-instructions.md';

let base = null;

/** The rules Prism ships with, read once: they change with the package. */
function baseInstructions() {
  if (base === null) base = fs.readFileSync(BASE_FILE, 'utf8').trim();
  return base;
}

/**
 * The rules, and what this installation adds after them, read on every call: an admin can
 * change the file without restarting the server.
 *
 * @param {string} [dataDir]
 * @returns {string}
 */
function agentInstructions(dataDir) {
  let extra = '';
  if (dataDir) {
    try {
      extra = fs.readFileSync(path.join(dataDir, INSTANCE_FILE), 'utf8').trim();
    } catch (err) {
      // Unreadable (a directory, no permission): the rules still go out, without the addition.
      if (err.code !== 'ENOENT') console.warn(`[agent-instructions] ${path.join(dataDir, INSTANCE_FILE)} left out: ${err.code ?? err.message}`);
    }
  }
  return extra ? `${baseInstructions()}\n\n## On this Prism\n\n${extra}\n` : `${baseInstructions()}\n`;
}

module.exports = { agentInstructions, baseInstructions, INSTANCE_FILE };
