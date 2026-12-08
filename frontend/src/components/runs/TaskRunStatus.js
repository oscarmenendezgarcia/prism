import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Button } from '@/components/shared/Button';
export function StatusLine({ view }) {
    switch (view.status) {
        case 'working':
            return _jsx(Line, { icon: "dot", className: "text-text-secondary", children: "Working" });
        case 'checking':
            return _jsx(Line, { icon: "dot", className: "text-text-secondary", children: view.hook?.name ? `Checking: ${view.hook.name}` : 'Saving' });
        case 'question':
            return _jsx(Line, { icon: "help", className: "text-warning", children: "Has a question" });
        case 'failed':
            return _jsx(Line, { icon: "error", className: "text-error", children: view.failure && view.hook?.name && view.failure.kind !== 'agent' && view.failure.kind !== 'save' ? `Failed: ${view.hook.name}` : 'Failed' });
        case 'stopped':
            return _jsx(Line, { icon: "stop_circle", className: "text-text-secondary", children: "Stopped" });
        case 'done':
            return _jsx(Line, { icon: "check_circle", className: "text-success", children: "Finished" });
        default:
            return null;
    }
}
function Line({ icon, className, children }) {
    return (_jsxs("span", { className: `inline-flex items-center gap-1.5 text-xs font-medium min-w-0 ${className}`, "data-testid": "run-status", children: [icon === 'dot'
                ? _jsx("span", { className: "w-1.5 h-1.5 rounded-full bg-primary animate-run-pulse flex-shrink-0", "aria-hidden": "true" })
                : _jsx("span", { className: "material-symbols-outlined text-sm leading-none flex-shrink-0", "aria-hidden": "true", children: icon }), _jsx("span", { className: "truncate", children: children })] }));
}
export function ResultLine({ view }) {
    const { result } = view;
    if (!result || result.fileCount === null)
        return null;
    return (_jsxs("div", { className: "flex items-center gap-2 text-xs text-text-secondary min-w-0", "data-testid": "run-result", children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none flex-shrink-0", "aria-hidden": "true", children: "difference" }), _jsxs("span", { className: "flex-shrink-0", children: [result.fileCount, " ", result.fileCount === 1 ? 'file' : 'files'] }), _jsxs("span", { className: "text-success flex-shrink-0", children: ["+", result.additions] }), _jsxs("span", { className: "text-error flex-shrink-0", children: ["\u2212", result.deletions] }), _jsx("span", { className: "flex-1 min-w-0 truncate text-right font-mono text-[11px] text-text-secondary", title: result.branch, children: result.branch })] }));
}
/** A link to the run's pull request, or the button that creates it or pushes what is new. */
export function PullRequestAction({ view, busy, onCreate }) {
    const { result } = view;
    if (!result || result.fileCount === null || result.fileCount === 0 && !result.pr)
        return null;
    const pr = result.pr;
    const behind = !!pr && !!result.head && pr.pushedHead !== result.head;
    return (_jsxs("span", { className: "inline-flex items-center gap-2 flex-shrink-0", "data-testid": "run-pr", children: [pr && (_jsxs("a", { href: pr.url, target: "_blank", rel: "noreferrer", onClick: (e) => e.stopPropagation(), className: "inline-flex items-center gap-1 text-xs text-primary hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-sm", children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none", "aria-hidden": "true", children: "call_merge" }), "PR #", pr.number] })), (!pr || behind) && (_jsx(Button, { variant: "ghost", size: "sm", disabled: busy, onClick: (e) => { e.stopPropagation(); onCreate(); }, children: pr ? 'Push changes' : 'Create PR' }))] }));
}
/** Why a run failed, in the user's terms. Null when it did not fail. */
export function failureMessage(view) {
    const { failure, hook } = view;
    if (!failure)
        return null;
    if (failure.kind === 'save')
        return 'The work could not be saved to the branch, so the task stays open.';
    if (failure.kind === 'pr')
        return `The pull request could not be opened.`;
    if (failure.kind === 'check') {
        if (failure.timedOut)
            return `"${hook?.name}" took too long and was stopped.`;
        if (failure.exitCode === null)
            return `"${hook?.name}" could not run.`;
        return `"${hook?.name}" failed with exit code ${failure.exitCode}.`;
    }
    if (failure.reason === 'binary_missing')
        return 'This agent is not installed on this machine.';
    if (failure.reason === 'worktree_unavailable')
        return 'The task\'s worktree could not be restored.';
    if (failure.reason)
        return `The agent stopped: ${failure.reason.replaceAll('_', ' ')}.`;
    return `The agent exited with code ${failure.exitCode ?? 'unknown'}.`;
}
export function SaveErrorNote({ view }) {
    if (!view.result?.saveError)
        return null;
    return (_jsx("p", { className: "text-xs text-error leading-snug", role: "alert", "data-testid": "save-error", children: "Some work could not be saved to the branch. It stays in the worktree." }));
}
