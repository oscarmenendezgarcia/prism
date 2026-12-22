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

/*
 * Not every harness puts the MCP server's `instructions` in the agent's context: Hermes leaves them
 * out, and pi shows only their first line (up to 250 characters). So the MCP server also gives the
 * rules as a tool, kanban_agent_rules, and says so where each of those agents looks: in the first
 * line of `instructions`, and in the description of the tools an agent calls to start working
 * (kanban_find_issues, kanban_claim_task), which every harness that declares tools shows.
 */

/** The tool that gives the rules, the same text as GET /api/v1/agent-instructions. */
const RULES_TOOL = 'kanban_agent_rules';

/** Said in the description of the tools an agent calls to start working. */
const RULES_REMINDER = `Before your first Prism task in a session, call ${RULES_TOOL} once and follow it.`;

/** The first line of the MCP `instructions`, before the rules: all that pi shows of them. */
const RULES_FIRST_LINE = `Before your first Prism task in a session, call ${RULES_TOOL} once and follow it, unless Prism's rules for agents are already below.`;

module.exports = { agentInstructions, baseInstructions, INSTANCE_FILE, RULES_TOOL, RULES_REMINDER, RULES_FIRST_LINE };
