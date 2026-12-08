import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
export function ColumnTabBar({ statuses, activeColumn, taskCounts, onSelect }) {
    return (_jsx("div", { role: "tablist", "aria-label": "Kanban columns", className: "flex overflow-x-auto snap-x snap-mandatory gap-1 px-4 py-2 bg-surface border-b border-border", children: statuses.map(({ id: column, name: label }) => {
            const isActive = column === activeColumn;
            return (_jsxs("button", { role: "tab", "aria-selected": isActive, "aria-controls": `column-panel-${column}`, onClick: () => onSelect(column), className: [
                    'flex-shrink-0 snap-start flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition-ui duration-fast ease-default',
                    isActive
                        ? 'bg-primary/15 text-primary font-semibold border-b-2 border-primary'
                        : 'text-text-secondary hover:text-text-primary hover:bg-surface-variant',
                ].join(' '), children: [label, _jsx("span", { className: `text-xs tabular-nums px-1.5 py-0.5 rounded-full ${isActive ? 'bg-primary/20 text-primary' : 'bg-surface-variant text-text-secondary'}`, children: taskCounts[column] })] }, column));
        }) }));
}
