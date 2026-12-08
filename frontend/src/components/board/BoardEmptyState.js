import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Button } from '@/components/shared/Button';
import { useCanEdit } from '@/stores/useAuthStore';
function Step({ n, icon, title, body, className = '' }) {
    return (_jsxs("li", { className: `flex gap-3 animate-fade-in-up ${className}`, children: [_jsx("div", { className: "flex-shrink-0 mt-0.5 w-5 h-5 rounded-full bg-primary/10 text-primary text-[11px] font-semibold flex items-center justify-center", "aria-hidden": "true", children: n }), _jsxs("div", { className: "flex-1 min-w-0 pb-4 border-b border-border last:border-0", children: [_jsxs("div", { className: "flex items-center gap-1.5 mb-0.5", children: [_jsx("span", { className: "material-symbols-outlined text-[15px] text-text-tertiary", "aria-hidden": "true", children: icon }), _jsx("span", { className: "text-sm font-medium text-text-primary", children: title })] }), _jsx("p", { className: "text-xs text-text-secondary leading-relaxed", children: body })] })] }));
}
const STEPS = [
    {
        n: 1,
        icon: 'dashboard',
        title: 'Create a space',
        body: 'Spaces group related tasks. Pick one from the tabs, or create a new one with the + button.',
    },
    {
        n: 2,
        icon: 'add_task',
        title: 'Add a task',
        body: 'Describe what you want to build, fix, or research.',
    },
    {
        n: 3,
        icon: 'play_arrow',
        title: 'Give it to an agent',
        body: 'Pick an agent and hit Run. It works on its own branch and shows you the result.',
    },
];
export function BoardEmptyState({ onCreateTask }) {
    const canEdit = useCanEdit();
    return (_jsx("section", { "aria-labelledby": "onboarding-title", className: "flex flex-1 items-center justify-center px-8 py-12", children: _jsxs("div", { className: "w-full max-w-3xl grid grid-cols-1 md:grid-cols-[2fr_3fr] gap-10 md:gap-16 items-start", children: [_jsxs("div", { className: "flex flex-col gap-6 md:pt-1", children: [_jsxs("div", { className: "animate-fade-in-up", children: [_jsx("p", { className: "text-[11px] font-semibold text-text-tertiary uppercase tracking-widest mb-3", children: "Getting started" }), _jsx("h2", { id: "onboarding-title", className: "text-2xl sm:text-3xl font-semibold text-text-primary tracking-tight leading-tight", children: "Your board is empty" }), _jsx("p", { className: "mt-2 text-sm text-text-secondary leading-relaxed", children: "Three steps to your first task." })] }), canEdit && _jsx("div", { className: "animate-fade-in-up", children: _jsxs(Button, { variant: "primary", onClick: onCreateTask, "aria-label": "Add your first task to start using Prism", className: "min-h-[44px] active:scale-[0.97] transition-transform duration-fast", children: [_jsx("span", { className: "material-symbols-outlined text-lg", "aria-hidden": "true", children: "add" }), "Add first task"] }) })] }), _jsxs("ol", { className: "flex flex-col gap-0", children: [_jsx(Step, { ...STEPS[0], className: "[animation-delay:120ms]" }), _jsx(Step, { ...STEPS[1], className: "[animation-delay:190ms]" }), _jsx(Step, { ...STEPS[2], className: "[animation-delay:260ms]" })] })] }) }));
}
