/**
 * Prism — the agents an issue can be assigned to. An assignee is either the name of a person
 * or the id of one of these.
 */

'use strict';

const { harnessOfAssignee } = require('./workerHarnesses');
const { isProcess } = require('./teammates');

const AGENT_IDS = ['claude', 'opencode', 'pi', 'hermes'];

const AGENT_DISPLAY_NAMES = { claude: 'Claude Code', opencode: 'opencode', pi: 'pi', hermes: 'Hermes' };

const isAgentId = (value) => AGENT_IDS.includes(value);

/** Whether this server runs agents itself (PRISM_EXECUTOR=1). Off in 2.0 unless asked for. */
const executorIsOn = () => process.env.PRISM_EXECUTOR === '1';

/**
 * An assignee that is an agent Prism runs, where this server runs them. Its ids are also those
 * of some harnesses («opencode», «pi»): with the executor off they name the harness.
 */
const isExecutorAgent = (value) => isAgentId(value) && executorIsOn();

/** The harness an issue is for, if its assignee names one and not an agent Prism runs. */
const harnessOfIssue = (assigned) => (isExecutorAgent(assigned) ? null : harnessOfAssignee(assigned));

/** Names people cannot take: they would read as an agent or a harness, in an assignee or a signature, or as no one, in a wait. */
function isReservedName(name) {
  const clean = String(name).trim().toLowerCase();
  return clean === 'prism' || isProcess(clean) || isAgentId(clean) || harnessOfAssignee(clean) !== null || Object.values(AGENT_DISPLAY_NAMES).some((label) => clean === label.toLowerCase()) || clean.includes('started by');
}

/** Whether a space has this agent turned on. They start off. */
const agentIsOn = (space, id) => space?.hooks?.agents?.[id]?.enabled === true;

module.exports = { AGENT_IDS, AGENT_DISPLAY_NAMES, isReservedName, isAgentId, isExecutorAgent, executorIsOn, harnessOfIssue, agentIsOn };
