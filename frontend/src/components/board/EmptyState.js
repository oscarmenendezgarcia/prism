import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
const COLUMN_EMPTY = {
    'todo': {
        icon: 'inbox',
        iconColor: 'text-text-disabled',
        title: 'No issues here',
        subtitle: 'New issues start in the first to-do status',
    },
    'in-progress': {
        icon: 'hourglass_empty',
        iconColor: 'text-text-disabled',
        title: 'Nothing here',
        subtitle: 'Issues move here as work goes on',
    },
    'done': {
        icon: 'check_circle',
        iconColor: 'text-text-disabled',
        title: 'Nothing done yet',
        subtitle: 'Finished issues appear here',
    },
};
export function EmptyState({ column }) {
    const { icon, iconColor, title, subtitle } = COLUMN_EMPTY[column];
    return (_jsxs("div", { className: "flex flex-col items-center justify-center flex-1 py-12 px-4 text-center select-none", children: [_jsx("span", { className: `material-symbols-outlined text-5xl mb-4 ${iconColor}`, "aria-hidden": "true", children: icon }), _jsx("p", { className: "text-sm font-medium text-text-secondary mb-1", children: title }), _jsx("p", { className: "text-xs text-text-disabled", children: subtitle })] }));
}
