import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Space settings: which agents can work in this space. Saved with the rest of the space by
 * the modal's Save button.
 */
import { useEffect } from 'react';
import { useTaskRunStore } from '@/stores/useTaskRunStore';
import { AGENT_IDS, AGENT_NAMES } from '@/utils/agents';
import { HarnessIcon } from './HarnessIcon';
const CLAUDE_MODELS = ['sonnet', 'opus', 'haiku'];
const FIELD = 'w-full px-2 py-1 rounded-lg bg-surface-variant border border-border text-xs text-text-primary placeholder:text-text-tertiary focus:outline-hidden focus:border-primary transition-colors duration-fast';
export function SpaceAgentsSection({ agents, onChange }) {
    const harnesses = useTaskRunStore((s) => s.harnesses);
    useEffect(() => { void useTaskRunStore.getState().loadHarnesses(); }, []);
    const update = (agent, change) => {
        const current = agents[agent] ?? { enabled: false };
        const model = change.model ?? current.model ?? (agent === 'claude' ? 'sonnet' : undefined);
        onChange({ ...agents, [agent]: { ...current, ...change, ...(model && { model }) } });
    };
    return (_jsxs("fieldset", { className: "flex flex-col gap-2 border-t border-border pt-3", "data-testid": "agents-section", children: [_jsx("legend", { className: "text-sm font-medium text-text-primary", children: "Agents in this space" }), _jsx("p", { className: "text-xs text-text-secondary leading-snug border-l-2 border-error pl-2", children: "An agent runs on this server with full permissions. It can read and run anything the server's user can, and text in an issue could try to trick it. Turn agents on only where you trust everyone who can write." }), AGENT_IDS.map((agent) => {
                const setting = agents[agent];
                const missing = harnesses?.find((h) => h.cliTool === agent)?.available === false;
                return (_jsxs("div", { className: `flex items-center gap-2 min-h-8 ${missing ? 'opacity-60' : ''}`, "data-testid": `agent-row-${agent}`, children: [_jsxs("label", { className: "flex items-center gap-2 text-sm text-text-primary cursor-pointer min-w-0 flex-1", children: [_jsx("input", { type: "checkbox", className: "accent-primary", checked: !!setting?.enabled, disabled: missing && !setting?.enabled, onChange: (e) => update(agent, { enabled: e.target.checked }) }), _jsx(HarnessIcon, { cliTool: agent }), _jsx("span", { className: "truncate", children: AGENT_NAMES[agent] })] }), missing && _jsx("span", { className: "text-xs text-text-secondary", children: "Not installed" }), setting?.enabled && (_jsx("div", { className: "w-40 flex-shrink-0", children: agent === 'claude' ? (_jsx("select", { className: FIELD, value: setting.model ?? 'sonnet', "aria-label": `Model of ${AGENT_NAMES[agent]}`, onChange: (e) => update(agent, { model: e.target.value }), children: CLAUDE_MODELS.map((m) => _jsx("option", { value: m, children: m }, m)) })) : (_jsx("input", { className: FIELD, value: setting.model ?? '', placeholder: "provider/model", "aria-label": `Model of ${AGENT_NAMES[agent]}`, onChange: (e) => update(agent, { model: e.target.value }) })) }))] }, agent));
            })] }));
}
