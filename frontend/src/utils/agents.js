/**
 * The agents an issue can be assigned to. An assignee is either the name of a person or the
 * id of one of these.
 */
export const AGENT_IDS = ['claude', 'opencode', 'pi', 'hermes'];
export const AGENT_NAMES = {
    claude: 'Claude Code',
    opencode: 'opencode',
    pi: 'pi',
    hermes: 'Hermes',
};
export function agentOf(assigned) {
    return AGENT_IDS.includes(assigned) ? assigned : null;
}
/** How an assignee reads: agents by their name, people as they are. */
export function assigneeLabel(assigned) {
    const agent = agentOf(assigned);
    return agent ? AGENT_NAMES[agent] : assigned;
}
export function agentIsOn(space, agent) {
    return space?.hooks?.agents?.[agent]?.enabled === true;
}
