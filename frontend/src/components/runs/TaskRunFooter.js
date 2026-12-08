import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * The part of a card that shows its agent: how to start it, how it is going, and
 * what came out of it.
 */
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit, useIsAdmin } from '@/stores/useAuthStore';
import { isAwaitingReview } from '@/utils/issues';
import { runProblem, useTaskRunStore } from '@/stores/useTaskRunStore';
import { agentOf } from '@/utils/agents';
import { HarnessIcon } from './HarnessIcon';
import { failureMessage, PullRequestAction, ResultLine, SaveErrorNote, StatusLine } from './TaskRunStatus';
export function TaskRunFooter({ task, column, spaceId }) {
    const view = useTaskRunStore((s) => s.views[task.id]);
    const busy = useTaskRunStore((s) => s.busyTaskIds.has(task.id));
    const harnesses = useTaskRunStore((s) => s.harnesses);
    const start = useTaskRunStore((s) => s.start);
    const retry = useTaskRunStore((s) => s.retry);
    const createPullRequest = useTaskRunStore((s) => s.createPullRequest);
    const openDetailPanel = useAppStore((s) => s.openDetailPanel);
    const openSpaceModal = useAppStore((s) => s.openSpaceModal);
    const space = useAppStore((s) => s.spaces.find((sp) => sp.id === spaceId));
    const canEdit = useCanEdit();
    const isAdmin = useIsAdmin();
    const missingHarness = column === 'in-progress' && view?.failure?.reason === 'binary_missing';
    // A card back in To do starts over, whatever its last run did. So does one whose
    // harness is not installed, since retrying could only fail the same way, and one
    // moved back to In progress by hand. One waiting for review has its result to look at.
    // So does one given to another agent since: its last run is not that agent's to go on with.
    const reassigned = !!view && !!agentOf(task.assigned) && task.assigned !== view.cliTool && ['failed', 'stopped'].includes(view.status);
    const canStart = column === 'todo' || missingHarness || (column !== 'done' && reassigned)
        || (column === 'in-progress' && (!view || (view.status === 'done' && !isAwaitingReview(task, space))));
    if (!canEdit)
        return null;
    if (canStart) {
        // Only an issue assigned to an agent can run.
        const agent = agentOf(task.assigned);
        if (!agent)
            return null;
        if (space && !space.workingDirectory) {
            if (!isAdmin)
                return null;
            return (_jsx("div", { className: "flex items-center mt-3 -ml-2 [@media(pointer:coarse)]:mt-0", "data-testid": "run-footer", children: _jsx(Button, { variant: "ghost", size: "sm", onClick: (e) => { e.stopPropagation(); openSpaceModal('rename', space); }, children: "Set a repository to run agents" }) }));
        }
        const problem = runProblem(agent, space, harnesses);
        return (_jsxs("div", { className: "flex flex-wrap items-center gap-1 mt-2 -ml-2 [@media(pointer:coarse)]:mt-0 [@media(pointer:coarse)]:ml-0", "data-testid": "run-footer", children: [missingHarness && _jsx("p", { className: "w-full ml-2 text-xs text-error leading-snug", children: "This agent is not installed on this machine." }), problem && !missingHarness && _jsx("p", { className: "flex-1 min-w-0 ml-2 text-xs text-text-secondary leading-snug", "data-testid": "run-problem", children: problem }), _jsx("span", { className: "flex-1" }), _jsxs(Button, { variant: "primary", size: "sm", disabled: busy || task.isBlocked || !!problem, title: task.isBlocked ? 'Blocked by unfinished dependencies' : (problem ?? undefined), onClick: (e) => { e.stopPropagation(); start(spaceId, task.id).catch(() => { }); }, children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none", "aria-hidden": "true", children: "play_arrow" }), "Run"] })] }));
    }
    if (!view)
        return null;
    if (view.status === 'question') {
        const question = task.pendingQuestionText;
        return (_jsxs("div", { className: "flex flex-col gap-2 mt-3 w-full", "data-testid": "run-footer", children: [question && _jsx("p", { className: "text-xs text-warning leading-snug line-clamp-3", children: question }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(Button, { variant: "primary", size: "sm", onClick: (e) => { e.stopPropagation(); openDetailPanel(task); }, children: "Answer" }), _jsx("span", { className: "flex-1" }), _jsx(HarnessIcon, { cliTool: view.cliTool })] })] }));
    }
    const canRetry = (view.status === 'failed' || view.status === 'stopped') && task.assigned === view.cliTool && !runProblem(view.cliTool, space, harnesses);
    const message = failureMessage(view);
    // A stopped run whose agent cannot go on says why there is no Retry.
    const blockedRetry = (view.status === 'failed' || view.status === 'stopped') && task.assigned === view.cliTool
        ? runProblem(view.cliTool, space, harnesses) : null;
    return (_jsxs("div", { className: "flex flex-col gap-2 mt-3 w-full", "data-testid": "run-footer", children: [view.status !== 'working' && view.status !== 'checking' && _jsx(ResultLine, { view: view }), _jsx(SaveErrorNote, { view: view }), message && _jsx("p", { className: "text-xs text-error leading-snug line-clamp-2", children: message }), blockedRetry && _jsx("p", { className: "text-xs text-text-secondary leading-snug", "data-testid": "run-problem", children: blockedRetry }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(HarnessIcon, { cliTool: view.cliTool }), _jsx(StatusLine, { view: view }), _jsx("span", { className: "flex-1" }), view.status === 'done' && (_jsx(PullRequestAction, { view: view, busy: busy, onCreate: () => { createPullRequest(spaceId, task.id).catch(() => { }); } })), canRetry && (_jsxs(Button, { variant: "secondary", size: "sm", disabled: busy, onClick: (e) => { e.stopPropagation(); retry(spaceId, task.id).catch(() => { }); }, children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none", "aria-hidden": "true", children: "refresh" }), "Retry"] }))] })] }));
}
