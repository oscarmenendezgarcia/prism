import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Who an issue is assigned to: a person or an agent. A native list, because it works the same
 * with a mouse, a keyboard and a phone, and finds names as you type.
 */
import { useEffect } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { AGENT_IDS, AGENT_NAMES, agentIsOn, agentOf } from '@/utils/agents';
const NOT_CHOSEN = '\u0000';
export function AssigneeSelect({ id, value, onChange, className, 'aria-label': ariaLabel, placeholder, disabled }) {
    const people = useAuthStore((s) => s.people);
    const loadPeople = useAuthStore((s) => s.loadPeople);
    const space = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId));
    useEffect(() => { void loadPeople(); }, [loadPeople]);
    const active = people.filter((p) => p.active);
    // Someone who left, or a name from before accounts: it stays until someone changes it.
    const elsewhere = !!value && !agentOf(value) && !active.some((p) => p.name === value);
    return (_jsxs("select", { id: id, value: placeholder ? NOT_CHOSEN : value, onChange: (e) => onChange(e.target.value), className: className, "aria-label": ariaLabel, disabled: disabled, children: [placeholder && _jsx("option", { value: NOT_CHOSEN, disabled: true, children: placeholder }), _jsx("option", { value: "", children: "Unassigned" }), elsewhere && _jsxs("option", { value: value, children: [value, " (no account)"] }), _jsx("optgroup", { label: "People", children: active.map((p) => _jsx("option", { value: p.name, children: p.name }, p.id)) }), _jsx("optgroup", { label: "Agents", children: AGENT_IDS.map((agent) => {
                    const on = agentIsOn(space, agent);
                    return _jsxs("option", { value: agent, disabled: !on && value !== agent, children: [AGENT_NAMES[agent], on ? '' : ' (off here)'] }, agent);
                }) })] }));
}
