import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * The row above the board and the list: which of the two, what they are filtered by, and how
 * many issues that leaves.
 */
import { useRef, useState } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { useListStore } from '@/stores/useListStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { assigneeLabel } from '@/utils/agents';
import { PRIORITIES, TYPES } from '@/utils/issues';
import { HARNESS_NAMES } from '@/utils/workers';
import { filterCount, hasFilters } from '@/utils/issueFilters';
import { FilterPanel, DUE_OPTIONS } from './FilterPanel';
import { SavedFilters } from './SavedFilters';
const VIEWS = [
    { id: 'board', label: 'Board', icon: 'view_kanban' },
    { id: 'list', label: 'List', icon: 'table_rows' },
];
const NO_STATUSES = [];
/** What each active filter reads as, in the order of the panel. */
function useTokens(filters) {
    const statuses = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId)?.statuses) ?? NO_STATUSES;
    const epics = useAppStore((s) => s.epics);
    const people = useAuthStore((s) => s.people);
    const tokens = [];
    const add = (field, name, values) => {
        if (values && values.length > 0)
            tokens.push({ field, name, value: values.join(', ') });
    };
    if (filters.q)
        tokens.push({ field: 'q', name: 'Text', value: filters.q });
    add('status', 'Status', filters.status?.map((id) => statuses.find((s) => s.id === id)?.name ?? 'Deleted status'));
    add('assignee', 'Assignee', filters.assignee?.map((name) => (name === '' ? 'Unassigned' : assigneeLabel(name))));
    add('type', 'Type', filters.type?.map((id) => TYPES.find((t) => t.id === id)?.label ?? id));
    add('priority', 'Priority', filters.priority?.map((id) => PRIORITIES.find((p) => p.id === id)?.label ?? id));
    add('epic', 'Epic', filters.epic?.map((id) => (id === '' ? 'No epic' : epics.find((e) => e.id === id)?.title ?? 'Deleted epic')));
    add('label', 'Label', filters.label);
    add('harness', 'Agent', filters.harness?.map((id) => HARNESS_NAMES[id] ?? id));
    add('workingFor', 'On behalf of', filters.workingFor?.map((id) => people.find((p) => p.id === id)?.name ?? 'Former member'));
    if (filters.waiting)
        tokens.push({ field: 'waiting', name: 'Agents', value: 'Waiting for you' });
    if (filters.claimable)
        tokens.push({ field: 'claimable', name: 'Agents', value: 'Open to agents' });
    if (filters.due)
        tokens.push({ field: 'due', name: 'Due', value: DUE_OPTIONS.find((o) => o.id === filters.due)?.label ?? filters.due });
    return tokens;
}
export function FilterBar() {
    const view = useAppStore((s) => s.view);
    const setView = useAppStore((s) => s.setView);
    const filters = useAppStore((s) => s.filters);
    const setFilters = useAppStore((s) => s.setFilters);
    const columnTotals = useAppStore((s) => s.columnTotals);
    const listTotal = useListStore((s) => s.total);
    // One at a time, by mouse or by keyboard: they take the same place on a phone.
    const [open, setOpen] = useState(null);
    const buttonRef = useRef(null);
    const tokens = useTokens(filters);
    const count = filterCount(filters);
    const total = view === 'list' ? listTotal : Object.values(columnTotals).reduce((sum, n) => sum + n, 0);
    return (_jsxs("div", { "data-testid": "filter-bar", className: "relative z-20 flex items-center gap-2 h-10 px-4 flex-shrink-0 border-b border-border bg-surface-elevated", children: [_jsx("div", { role: "group", "aria-label": "View", className: "flex items-center gap-0.5 flex-shrink-0", children: VIEWS.map(({ id, label, icon }) => (_jsxs("button", { type: "button", onClick: () => setView(id), "aria-pressed": view === id, "data-testid": `view-${id}`, className: `flex items-center gap-1 h-7 px-2 rounded-md text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 transition-colors duration-fast ${view === id ? 'bg-primary/15 text-primary' : 'text-text-secondary hover:bg-surface-variant hover:text-text-primary'}`, children: [_jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: icon }), label] }, id))) }), _jsx("span", { className: "w-px h-5 bg-border flex-shrink-0", "aria-hidden": "true" }), _jsxs("div", { className: "relative flex-shrink-0", children: [_jsxs("button", { ref: buttonRef, type: "button", onClick: () => setOpen((was) => (was === 'filter' ? null : 'filter')), "aria-expanded": open === 'filter', "aria-haspopup": "dialog", "data-testid": "filter-button", className: `flex items-center gap-1 h-7 px-2 rounded-md border text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 transition-colors duration-fast ${count > 0
                            ? 'bg-primary/15 border-primary/40 text-primary'
                            : 'bg-surface border-border text-text-secondary hover:border-primary/30 hover:text-text-primary'}`, children: [_jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "filter_list" }), "Filter", count > 0 && _jsxs("span", { children: [" \u00B7 ", count] })] }), open === 'filter' && _jsx(FilterPanel, { onClose: () => setOpen(null), anchorRef: buttonRef })] }), _jsx(SavedFilters, { open: open === 'saved', onOpenChange: (now) => setOpen(now ? 'saved' : null) }), _jsxs("button", { type: "button", onClick: () => setFilters({ ...filters, waiting: filters.waiting ? undefined : true }), "aria-pressed": filters.waiting === true, "aria-label": "Waiting for you", title: "Issues where an agent waits for you", "data-testid": "filter-waiting", className: `flex items-center gap-1 h-7 px-2 rounded-md border text-xs font-medium whitespace-nowrap flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 transition-colors duration-fast ${filters.waiting ? 'bg-warning/15 border-warning/40 text-warning-on' : 'bg-surface border-border text-text-secondary hover:border-primary/30 hover:text-text-primary'}`, children: [_jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "hourglass_top" }), _jsx("span", { className: "hidden min-[480px]:inline", children: "Waiting for you" })] }), _jsxs("div", { className: "hidden sm:flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]", children: [tokens.map(({ field, name, value }) => (_jsxs("span", { "data-testid": `filter-token-${field}`, className: "flex items-center gap-1 h-6 pl-2 pr-1 rounded-md bg-surface border border-border text-xs text-text-primary whitespace-nowrap max-w-[16rem]", children: [_jsx("span", { className: "text-text-secondary", children: name }), _jsx("span", { className: "truncate", children: value }), _jsx("button", { type: "button", "aria-label": `Remove filter ${name}: ${value}`, onClick: () => setFilters({ ...filters, [field]: undefined }), className: "flex items-center text-text-secondary hover:text-error focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded transition-colors duration-fast", children: _jsx("span", { className: "material-symbols-outlined text-sm leading-none", "aria-hidden": "true", children: "close" }) })] }, field))), hasFilters(filters) && (_jsx("button", { type: "button", onClick: () => setFilters({}), "data-testid": "filter-clear", className: "h-6 px-1.5 rounded text-xs text-text-secondary hover:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 whitespace-nowrap transition-colors duration-fast", children: "Clear" }))] }), _jsx("span", { className: "sm:hidden flex-1" }), total !== null && (_jsxs("span", { "data-testid": "filter-total", className: "text-xs text-text-secondary whitespace-nowrap flex-shrink-0", children: [total.toLocaleString('en-US'), _jsxs("span", { className: "hidden min-[400px]:inline", children: [" ", total === 1 ? 'issue' : 'issues'] })] }))] }));
}
