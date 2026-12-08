import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Space settings: the statuses of its board. Saved with the rest by the modal's Save button.
 */
import { own } from '@/utils/issues';
import { useRef } from 'react';
import { Button } from '@/components/shared/Button';
const CATEGORY_LABELS = [
    { id: 'todo', label: 'To do' },
    { id: 'in-progress', label: 'In progress' },
    { id: 'done', label: 'Done' },
];
const STATUSES_MAX = 12;
const fieldClass = 'bg-surface border border-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-ui duration-fast';
const iconButton = 'w-6 h-7 flex-shrink-0 flex items-center justify-center rounded-sm text-text-secondary hover:text-primary hover:bg-surface-variant disabled:opacity-30 disabled:cursor-not-allowed transition-colors duration-fast';
export function toStatusRows(statuses) {
    return (statuses ?? []).map((s) => ({ ...s, rowKey: s.id }));
}
export function StatusesEditor({ rows, onChange, counts, removed, moves, onRemove, onMoveChange }) {
    const nextKey = useRef(0);
    const update = (rowKey, patch) => onChange(rows.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r)));
    const moveRow = (from, to) => {
        if (from === to || to < 0 || to >= rows.length)
            return;
        const next = [...rows];
        const [row] = next.splice(from, 1);
        next.splice(to, 0, row);
        onChange(next);
    };
    const saved = rows.filter((r) => r.id);
    return (_jsxs("fieldset", { className: "flex flex-col gap-1.5 min-w-0", "data-testid": "statuses-editor", children: [_jsx("legend", { className: "block text-sm font-medium text-text-primary mb-0.5", children: "Statuses" }), _jsx("p", { className: "text-xs text-text-disabled mb-1", children: "The category says what a status means for dependencies and agents." }), rows.map((row, i) => (_jsxs("div", { className: "flex items-center gap-1.5 px-2 py-1.5 border border-border rounded-lg bg-surface", "data-testid": "status-row", children: [_jsx("input", { type: "text", value: row.name, maxLength: 30, "aria-label": `Status name ${i + 1}`, onChange: (e) => update(row.rowKey, { name: e.target.value }), className: `${fieldClass} flex-1 min-w-0` }), _jsx("select", { value: row.category, "aria-label": `Category of ${row.name || 'this status'}`, onChange: (e) => update(row.rowKey, { category: e.target.value }), className: `${fieldClass} w-[118px] flex-shrink-0`, children: CATEGORY_LABELS.map((c) => _jsx("option", { value: c.id, children: c.label }, c.id)) }), _jsx("button", { type: "button", className: iconButton, disabled: i === 0, "aria-label": `Move ${row.name} up`, onClick: () => moveRow(i, i - 1), children: _jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "arrow_upward" }) }), _jsx("button", { type: "button", className: iconButton, disabled: i === rows.length - 1, "aria-label": `Move ${row.name} down`, onClick: () => moveRow(i, i + 1), children: _jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "arrow_downward" }) }), _jsx("button", { type: "button", className: `${iconButton} hover:text-error`, disabled: rows.length === 1, "aria-label": `Remove ${row.name}`, onClick: () => onRemove(row), children: _jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "delete" }) })] }, row.rowKey))), removed.filter((s) => (own(counts, s.id) ?? 0) > 0).map((status) => (_jsxs("label", { className: "flex items-center gap-2 px-2 py-1.5 rounded-lg bg-warning/10 text-xs text-text-primary", "data-testid": "status-move", children: [_jsxs("span", { className: "flex-1", children: ["\u00AB", status.name, "\u00BB is being removed. Move its ", own(counts, status.id), " issue", counts[status.id] === 1 ? '' : 's', " to"] }), _jsxs("select", { value: moves[status.id] ?? '', onChange: (e) => onMoveChange(status.id, e.target.value), "aria-label": `Where the issues of ${status.name} go`, className: fieldClass, children: [_jsx("option", { value: "", disabled: true, children: "Choose\u2026" }), saved.map((r) => _jsx("option", { value: r.id, children: r.name }, r.id))] })] }, status.id))), _jsxs(Button, { type: "button", variant: "ghost", size: "sm", disabled: rows.length >= STATUSES_MAX, onClick: () => onChange([...rows, { rowKey: `new-${nextKey.current++}`, name: '', category: 'in-progress' }]), "data-testid": "add-status", className: "self-start", children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none", "aria-hidden": "true", children: "add" }), "Add status"] })] }));
}
