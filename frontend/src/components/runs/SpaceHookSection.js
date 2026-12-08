import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
export const EMPTY_SPACE_HOOKS = { checkCommand: null, autoPr: false };
/** A space's settings. Anything else in the field, such as an older format, counts as empty. */
export function readSpaceHooks(hooks) {
    if (!hooks || typeof hooks !== 'object' || Array.isArray(hooks))
        return EMPTY_SPACE_HOOKS;
    const { checkCommand, autoPr } = hooks;
    return {
        checkCommand: typeof checkCommand === 'string' ? checkCommand : null,
        autoPr: autoPr === true,
    };
}
export function SpaceHookSection({ hooks, onChange, statuses, hasUnsavedStatuses, finishStatus, onFinishStatusChange }) {
    return (_jsxs("fieldset", { className: "flex flex-col gap-3 border-t border-border pt-3", "data-testid": "hook-section", children: [_jsx("legend", { className: "sr-only", children: "When an agent finishes" }), _jsxs("label", { className: "flex flex-col gap-1 text-xs text-text-secondary", children: ["Check command", _jsx("input", { type: "text", value: hooks.checkCommand ?? '', onChange: (e) => onChange({ ...hooks, checkCommand: e.target.value }), placeholder: "npm test", className: "w-full px-3 py-2 rounded-lg bg-surface-variant border border-border text-sm font-mono text-text-primary placeholder:text-text-tertiary focus:outline-hidden focus:border-primary transition-colors duration-fast" }), _jsx("span", { className: "text-text-disabled", children: "Runs in the task's worktree when the agent finishes. It must pass before the task moves on." })] }), _jsxs("label", { className: "flex items-center gap-2 text-sm text-text-primary cursor-pointer", children: [_jsx("input", { type: "checkbox", checked: hooks.autoPr, onChange: (e) => onChange({ ...hooks, autoPr: e.target.checked }), className: "accent-primary" }), "Open a pull request automatically"] }), statuses && statuses.length > 0 && (_jsxs("label", { className: "flex flex-col gap-1 text-xs text-text-secondary", children: ["When an agent finishes, move to", _jsx("select", { value: finishStatus ?? '', onChange: (e) => onFinishStatusChange?.(e.target.value), "data-testid": "finish-status", className: "w-full px-3 py-2 rounded-lg bg-surface-variant border border-border text-sm text-text-primary focus:outline-hidden focus:border-primary transition-colors duration-fast", children: statuses.map((s) => _jsx("option", { value: s.id, children: s.name }, s.id)) }), hasUnsavedStatuses && _jsx("span", { className: "text-text-disabled", children: "New statuses can be chosen after saving." })] }))] }));
}
