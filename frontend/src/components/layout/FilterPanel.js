import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Choose what the board and the list show. Each choice applies at once.
 */
import { useEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useDebounce } from '@/hooks/useDebounce';
import { AGENT_IDS, AGENT_NAMES } from '@/utils/agents';
import { PRIORITIES, TYPES } from '@/utils/issues';
import { hasFilters } from '@/utils/issueFilters';
export const DUE_OPTIONS = [
    { id: 'overdue', label: 'Overdue' },
    { id: 'week', label: 'Next 7 days' },
    { id: 'none', label: 'No date' },
];
const NO_STATUSES = [];
/** Whatever the server cannot be asked for, so that the facet still shows what is chosen. */
const NO_HARNESSES = [];
/** A field with several values to choose from: a heading and a list of checkboxes. */
function Choices({ title, options, chosen, onChange }) {
    if (options.length === 0)
        return null;
    return (_jsxs("fieldset", { className: "min-w-0", children: [_jsx("legend", { className: "mb-1 text-[11px] font-medium text-text-secondary", children: title }), _jsx("div", { className: "flex flex-col max-h-36 overflow-y-auto", children: options.map(({ id, label }) => {
                    const on = chosen?.includes(id) ?? false;
                    return (_jsxs("label", { className: "flex items-center gap-2 min-h-7 px-1 rounded text-xs text-text-primary cursor-pointer hover:bg-surface-variant", children: [_jsx("input", { type: "checkbox", checked: on, onChange: () => onChange(on ? (chosen ?? []).filter((v) => v !== id) : [...(chosen ?? []), id]), className: "accent-primary flex-shrink-0" }), _jsx("span", { className: "truncate", children: label })] }, id || '-none'));
                }) })] }));
}
export function FilterPanel({ onClose, anchorRef }) {
    const filters = useAppStore((s) => s.filters);
    const setFilters = useAppStore((s) => s.setFilters);
    const statuses = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId)?.statuses) ?? NO_STATUSES;
    const epics = useAppStore((s) => s.epics);
    const activeSpaceId = useAppStore((s) => s.activeSpaceId);
    const people = useAuthStore((s) => s.people);
    const loadPeople = useAuthStore((s) => s.loadPeople);
    const [labels, setLabels] = useState([]);
    const [harnesses, setHarnesses] = useState(NO_HARNESSES);
    const [text, setText] = useState(filters.q ?? '');
    const debouncedText = useDebounce(text, 250);
    const panelRef = useRef(null);
    const textRef = useRef(null);
    useEffect(() => { void loadPeople(); }, [loadPeople]);
    useEffect(() => { textRef.current?.focus(); }, []);
    useEffect(() => {
        let current = true;
        api.getLabels(activeSpaceId).then((found) => { if (current)
            setLabels(found); }).catch(() => { });
        return () => { current = false; };
    }, [activeSpaceId]);
    useEffect(() => {
        let current = true;
        api.getWorkerHarnesses().then((found) => { if (current)
            setHarnesses(found.map((h) => ({ id: h.id, label: h.label }))); }).catch(() => { });
        return () => { current = false; };
    }, []);
    useEffect(() => {
        const { filters: now, setFilters: apply } = useAppStore.getState();
        if ((now.q ?? '') !== debouncedText.trim())
            apply({ ...now, q: debouncedText });
    }, [debouncedText]);
    // Its token removed while this is open: the box must not bring it back.
    useEffect(() => {
        if ((filters.q ?? '') !== debouncedText.trim())
            setText(filters.q ?? '');
        // Only when the filter changes: what is being typed is ahead of it.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filters.q]);
    // Closed right after typing: what was typed still counts.
    const typed = useRef(text);
    typed.current = text;
    useEffect(() => () => {
        const { filters: now, setFilters: apply } = useAppStore.getState();
        if ((now.q ?? '') !== typed.current.trim())
            apply({ ...now, q: typed.current });
    }, []);
    useEffect(() => {
        const onPointer = (e) => {
            const target = e.target;
            if (!panelRef.current?.contains(target) && !anchorRef.current?.contains(target))
                onClose();
        };
        const onKey = (e) => {
            if (e.key !== 'Escape')
                return;
            onClose();
            anchorRef.current?.focus();
        };
        document.addEventListener('pointerdown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [onClose, anchorRef]);
    const assignees = [
        { id: '', label: 'Unassigned' },
        ...people.filter((p) => p.active).map((p) => ({ id: p.name, label: p.name })),
        ...AGENT_IDS.map((agent) => ({ id: agent, label: AGENT_NAMES[agent] })),
    ];
    // A value chosen before, or in a link, stays visible until someone removes it.
    const withChosen = (options, chosen, gone) => [
        ...options,
        ...(chosen ?? []).filter((id) => !options.some((o) => o.id === id)).map((id) => ({ id, label: gone ?? id })),
    ];
    const update = (change) => setFilters({ ...useAppStore.getState().filters, ...change });
    return (_jsxs("div", { ref: panelRef, role: "dialog", "aria-label": "Filter issues", "data-testid": "filter-panel", className: "fixed sm:absolute inset-x-2 sm:inset-x-auto top-[9.5rem] sm:top-9 sm:left-0 z-40 sm:w-[36rem] max-h-[calc(100vh-10rem)] sm:max-h-[70vh] overflow-y-auto p-3 rounded-lg border border-border bg-surface-elevated shadow-lg", children: [hasFilters(filters) && (_jsx("button", { type: "button", onClick: () => { setText(''); setFilters({}); }, "data-testid": "filter-clear-panel", className: "sm:hidden float-right text-xs text-primary", children: "Clear all" })), _jsxs("label", { className: "block mb-3", children: [_jsx("span", { className: "block mb-1 text-[11px] font-medium text-text-secondary", children: "Text" }), _jsx("input", { ref: textRef, type: "text", value: text, maxLength: 200, onChange: (e) => setText(e.target.value), placeholder: "Title or key", "data-testid": "filter-text", className: "w-full h-8 px-2 rounded-md border border-border bg-surface text-sm text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:ring-primary/50" })] }), _jsxs("div", { className: "grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3", children: [_jsx(Choices, { title: "Status", options: withChosen(statuses.map((s) => ({ id: s.id, label: s.name })), filters.status, 'Deleted status'), chosen: filters.status, onChange: (status) => update({ status }) }), _jsx(Choices, { title: "Assignee", options: withChosen(assignees, filters.assignee), chosen: filters.assignee, onChange: (assignee) => update({ assignee }) }), _jsx(Choices, { title: "Type", options: TYPES.map((t) => ({ id: t.id, label: t.label })), chosen: filters.type, onChange: (type) => update({ type: type }) }), _jsx(Choices, { title: "Priority", options: PRIORITIES.map((p) => ({ id: p.id, label: p.label })), chosen: filters.priority, onChange: (priority) => update({ priority: priority }) }), _jsx(Choices, { title: "Epic", options: withChosen([{ id: '', label: 'No epic' }, ...[...epics].sort((a, b) => a.title.localeCompare(b.title)).map((e) => ({ id: e.id, label: e.title }))], filters.epic, 'Deleted epic'), chosen: filters.epic, onChange: (epic) => update({ epic }) }), _jsx(Choices, { title: "Label", options: withChosen(labels.map((l) => ({ id: l, label: l })), filters.label), chosen: filters.label, onChange: (label) => update({ label }) }), _jsx(Choices, { title: "Agent", options: withChosen(harnesses, filters.harness), chosen: filters.harness, onChange: (harness) => update({ harness: harness }) }), _jsx(Choices, { title: "On behalf of", options: withChosen(people.filter((p) => p.active).map((p) => ({ id: p.id, label: p.name })), filters.workingFor, 'Former member'), chosen: filters.workingFor, onChange: (workingFor) => update({ workingFor }) }), _jsxs("fieldset", { className: "min-w-0", children: [_jsx("legend", { className: "mb-1 text-[11px] font-medium text-text-secondary", children: "Agents" }), [['waiting', 'Waiting for you'], ['claimable', 'Open to agents']].map(([field, label]) => (_jsxs("label", { className: "flex items-center gap-2 min-h-7 px-1 rounded text-xs text-text-primary cursor-pointer hover:bg-surface-variant", children: [_jsx("input", { type: "checkbox", checked: filters[field] === true, onChange: (e) => update({ [field]: e.target.checked || undefined }), className: "accent-primary flex-shrink-0" }), label] }, field)))] }), _jsxs("fieldset", { className: "min-w-0", children: [_jsx("legend", { className: "mb-1 text-[11px] font-medium text-text-secondary", children: "Due" }), _jsx("div", { className: "flex flex-col", children: [{ id: undefined, label: 'Any' }, ...DUE_OPTIONS].map(({ id, label }) => (_jsxs("label", { className: "flex items-center gap-2 min-h-7 px-1 rounded text-xs text-text-primary cursor-pointer hover:bg-surface-variant", children: [_jsx("input", { type: "radio", name: "filter-due", checked: filters.due === id, onChange: () => update({ due: id }), className: "accent-primary flex-shrink-0" }), label] }, label))) })] })] })] }));
}
