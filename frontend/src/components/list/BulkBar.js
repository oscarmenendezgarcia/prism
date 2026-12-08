import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Change the selected issues. Native lists, as elsewhere for the assignee: they work the same
 * with a mouse, a keyboard and a phone. There is no undo, and the arrow keys change a closed list
 * on some systems, so it always asks first.
 */
import { useEffect, useRef, useState } from 'react';
import { AssigneeSelect } from '@/components/shared/AssigneeSelect';
import { Button } from '@/components/shared/Button';
import { LabelsInput } from '@/components/shared/LabelsInput';
import { useAppStore } from '@/stores/useAppStore';
import { useListStore } from '@/stores/useListStore';
import { assigneeLabel } from '@/utils/agents';
import { PRIORITIES } from '@/utils/issues';
const NO_STATUSES = [];
const SELECT = 'h-7 max-w-[7.5rem] pl-2 pr-1 rounded-md border border-border bg-surface text-xs text-text-primary cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50';
const LABEL_INPUT = 'w-full h-8 px-2 rounded-md border border-border bg-surface text-sm text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:ring-primary/50';
export function BulkBar({ onDone }) {
    const statuses = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId)?.statuses) ?? NO_STATUSES;
    const selected = useListStore((s) => s.selected);
    const clearSelection = useListStore((s) => s.clearSelection);
    const changeSelected = useListStore((s) => s.changeSelected);
    const [pending, setPending] = useState(null);
    const [busy, setBusy] = useState(false);
    const barRef = useRef(null);
    const cancelRef = useRef(null);
    const [labelsOpen, setLabelsOpen] = useState(false);
    const [adding, setAdding] = useState([]);
    const [removing, setRemoving] = useState([]);
    // The list that opened this is gone. Cancel, because Enter on a list must not confirm it.
    const asking = pending !== null;
    useEffect(() => { if (asking)
        cancelRef.current?.focus(); }, [asking]);
    const apply = async (changes) => {
        setBusy(true);
        setPending(null);
        const worked = await changeSelected(changes);
        setBusy(false);
        if (worked) {
            onDone();
            setLabelsOpen(false);
            setAdding([]);
            setRemoving([]);
        }
    };
    const ask = (changes, says) => setPending({ changes, says });
    const n = selected.size;
    const things = `${n} ${n === 1 ? 'issue' : 'issues'}`;
    return (_jsxs("div", { ref: barRef, tabIndex: -1, role: "region", "aria-label": `${n} issues selected`, "data-testid": "bulk-bar", className: "absolute bottom-4 inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-max z-20 rounded-lg outline-none border border-border bg-surface-elevated shadow-lg", children: [labelsOpen && !pending && (_jsxs("div", { "data-testid": "bulk-labels", className: "flex flex-col gap-2 p-3 border-b border-border", children: [_jsxs("div", { children: [_jsx("span", { className: "block mb-1 text-[11px] font-medium text-text-secondary", children: "Add labels" }), _jsx(LabelsInput, { labels: adding, onChange: setAdding, disabled: busy, inputClassName: LABEL_INPUT })] }), _jsxs("div", { children: [_jsx("span", { className: "block mb-1 text-[11px] font-medium text-text-secondary", children: "Remove labels" }), _jsx(LabelsInput, { label: "Remove a label", labels: removing, onChange: setRemoving, disabled: busy, inputClassName: LABEL_INPUT })] }), _jsx("div", { className: "flex justify-end", children: _jsx(Button, { variant: "primary", size: "sm", disabled: busy || (adding.length === 0 && removing.length === 0), onClick: () => ask({ ...(adding.length > 0 && { addLabels: adding }), ...(removing.length > 0 && { removeLabels: removing }) }, [adding.length > 0 && `add ${adding.join(', ')}`, removing.length > 0 && `remove ${removing.join(', ')}`].filter(Boolean).join(' and ')), children: "Apply" }) })] })), pending ? (_jsxs("div", { className: "flex flex-wrap items-center gap-2 px-3 py-2", "data-testid": "bulk-confirm", children: [_jsxs("span", { className: "text-xs text-text-primary", children: ["Change ", things, ": ", pending.says, "?"] }), _jsx(Button, { ref: cancelRef, variant: "ghost", size: "sm", onClick: () => { setPending(null); barRef.current?.focus(); }, children: "Cancel" }), _jsxs(Button, { variant: "primary", size: "sm", onClick: () => void apply(pending.changes), children: ["Change ", things] })] })) : (_jsxs("div", { className: "flex flex-wrap items-center gap-2 px-3 py-2", children: [_jsxs("span", { role: "status", "data-testid": "bulk-count", className: "text-xs font-medium text-text-primary whitespace-nowrap", children: [n, " selected"] }), _jsxs("select", { value: "", disabled: busy, "aria-label": "Change status", "data-testid": "bulk-status", className: SELECT, onChange: (e) => {
                            const status = statuses.find((s) => s.id === e.target.value);
                            if (status)
                                ask({ statusId: status.id }, `move to ${status.name}`);
                        }, children: [_jsx("option", { value: "", disabled: true, children: "Status" }), statuses.map((s) => _jsx("option", { value: s.id, children: s.name }, s.id))] }), _jsx("span", { className: "inline-flex", "data-testid": "bulk-assignee", children: _jsx(AssigneeSelect, { id: "bulk-assignee", value: "", placeholder: "Assignee", disabled: busy, "aria-label": "Change assignee", className: SELECT, onChange: (assigned) => ask({ assigned }, assigned ? `assign to ${assigneeLabel(assigned)}` : 'unassign') }) }), _jsxs("select", { value: "", disabled: busy, "aria-label": "Change priority", "data-testid": "bulk-priority", className: SELECT, onChange: (e) => {
                            const priority = PRIORITIES.find((p) => p.id === e.target.value);
                            if (priority)
                                ask({ priority: priority.id }, `set priority to ${priority.label}`);
                        }, children: [_jsx("option", { value: "", disabled: true, children: "Priority" }), PRIORITIES.map((p) => _jsx("option", { value: p.id, children: p.label }, p.id))] }), _jsx(Button, { variant: "secondary", size: "sm", onClick: () => setLabelsOpen((was) => !was), "aria-expanded": labelsOpen, "data-testid": "bulk-labels-button", children: "Labels" }), _jsx("button", { type: "button", onClick: () => { clearSelection(); onDone(); }, "aria-label": "Clear selection", "data-testid": "bulk-clear", className: "flex items-center justify-center w-7 h-7 rounded-md text-text-secondary hover:bg-surface-variant hover:text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50 transition-colors duration-fast", children: _jsx("span", { className: "material-symbols-outlined text-lg leading-none", "aria-hidden": "true", children: "close" }) })] }))] }));
}
