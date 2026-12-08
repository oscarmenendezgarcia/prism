import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * The agent section of the task detail: start or stop it, see what it changed file
 * by file, and read the output of its check and its log.
 */
import { useEffect, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit, useIsAdmin } from '@/stores/useAuthStore';
import { runProblem, useTaskRunStore } from '@/stores/useTaskRunStore';
import { agentOf } from '@/utils/agents';
import { isAwaitingReview } from '@/utils/issues';
import { HarnessIcon, HARNESS_NAMES } from './HarnessIcon';
import { failureMessage, PullRequestAction, ResultLine, SaveErrorNote, StatusLine } from './TaskRunStatus';
function PatchView({ patch }) {
    return (_jsx("pre", { className: "text-[11px] leading-[1.45] font-mono overflow-x-auto bg-surface py-2", "data-testid": "file-patch", children: patch.split('\n').map((line, i) => {
            const isHeader = /^(diff |index |--- |\+\+\+ )/.test(line);
            let color = 'text-text-secondary';
            if (line.startsWith('@@'))
                color = 'text-info';
            else if (isHeader)
                color = 'text-text-disabled';
            else if (line.startsWith('+'))
                color = 'text-success bg-success/[0.08]';
            else if (line.startsWith('-'))
                color = 'text-error bg-error/[0.08]';
            return _jsx("span", { className: `block px-3 min-w-max ${color}`, children: line || ' ' }, i);
        }) }));
}
function FileRow({ runId, file }) {
    const [open, setOpen] = useState(false);
    const [patch, setPatch] = useState(null);
    const [truncated, setTruncated] = useState(false);
    const [error, setError] = useState(false);
    useEffect(() => {
        if (!open || patch !== null || file.binary)
            return;
        api.getRunFilePatch(runId, file.path)
            .then((d) => { setPatch(d.patch); setTruncated(d.truncated); })
            .catch(() => setError(true));
    }, [open, patch, runId, file]);
    return (_jsxs("div", { className: "border-b border-border/40 last:border-b-0", children: [_jsxs("button", { type: "button", onClick: () => setOpen((v) => !v), "aria-expanded": open, className: "flex items-center gap-2 w-full px-3 py-2 text-left text-xs hover:bg-surface-variant/50 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary", children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none text-text-disabled", "aria-hidden": "true", children: open ? 'expand_more' : 'chevron_right' }), _jsx("code", { className: "flex-1 min-w-0 truncate font-mono text-text-primary", title: file.path, children: file.path }), file.binary
                        ? _jsx("span", { className: "text-text-disabled flex-shrink-0", children: "binary" })
                        : (_jsxs(_Fragment, { children: [_jsxs("span", { className: "text-success flex-shrink-0", children: ["+", file.additions] }), _jsxs("span", { className: "text-error flex-shrink-0", children: ["\u2212", file.deletions] })] }))] }), open && (_jsxs(_Fragment, { children: [error && _jsx("p", { className: "px-3 pb-2 text-xs text-error", children: "The diff could not be loaded." }), file.binary && _jsx("p", { className: "px-3 pb-2 text-xs text-text-disabled", children: "Binary file." }), patch !== null && _jsx(PatchView, { patch: patch }), truncated && _jsx("p", { className: "px-3 py-2 text-xs text-text-disabled", children: "This diff is too long to show entirely." })] }))] }));
}
function ChangedFiles({ view }) {
    const [files, setFiles] = useState(null);
    const [error, setError] = useState(false);
    // Only what changes the patches: other writes to the run must not collapse an open
    // diff. Rows are keyed on it too, so one does not keep showing an earlier patch.
    const { result } = view;
    const stamp = `${view.runId}:${view.iteration}:${view.status}:${result?.ref}:${result?.fileCount}:${result?.additions}:${result?.deletions}`;
    useEffect(() => {
        let current = true;
        setError(false);
        api.getRunFiles(view.runId)
            .then((d) => { if (current)
            setFiles(d.files); })
            .catch(() => { if (current)
            setError(true); });
        return () => { current = false; };
    }, [stamp, view.runId]);
    if (error)
        return _jsx("p", { className: "text-xs text-error", children: "The list of files could not be loaded." });
    if (!files || files.length === 0)
        return null;
    return (_jsx("div", { className: "rounded-lg border border-border/60 overflow-hidden", "data-testid": "changed-files", children: files.map((file) => _jsx(FileRow, { runId: view.runId, file: file }, `${file.path}:${stamp}`)) }));
}
const LOG_POLL_MS = 3_000;
function RunLog({ runId, live }) {
    const [open, setOpen] = useState(false);
    const [log, setLog] = useState(null);
    useEffect(() => {
        if (!open)
            return undefined;
        let current = true;
        const load = () => {
            api.getRunLog(runId)
                .then((text) => { if (current)
                setLog(text); })
                .catch(() => { if (current)
                setLog(null); });
        };
        load();
        const id = live ? setInterval(load, LOG_POLL_MS) : undefined;
        return () => {
            current = false;
            clearInterval(id);
        };
    }, [open, runId, live]);
    return (_jsxs("details", { className: "text-xs text-text-secondary", onToggle: (e) => setOpen(e.currentTarget.open), "data-testid": "run-log", children: [_jsx("summary", { className: "cursor-pointer select-none hover:text-text-primary", children: "View log" }), log === null
                ? _jsx("p", { className: "mt-2 text-text-secondary", children: "No log yet." })
                : _jsx("pre", { className: "mt-2 max-h-72 overflow-auto rounded-lg bg-surface-variant/40 p-3 font-mono text-[11px] whitespace-pre-wrap break-words", children: log || 'The log is empty.' })] }));
}
export function TaskRunPanel({ task, column, spaceId }) {
    const view = useTaskRunStore((s) => s.views[task.id]);
    const busy = useTaskRunStore((s) => s.busyTaskIds.has(task.id));
    const harnesses = useTaskRunStore((s) => s.harnesses);
    const { start, stop, retry, close, createPullRequest } = useTaskRunStore.getState();
    const openSpaceModal = useAppStore((s) => s.openSpaceModal);
    const space = useAppStore((s) => s.spaces.find((sp) => sp.id === spaceId));
    const canEdit = useCanEdit();
    const isAdmin = useIsAdmin();
    const agent = agentOf(task.assigned);
    const problem = agent && runProblem(agent, space, harnesses);
    const startButton = (_jsxs("div", { className: "flex items-center gap-2", children: [problem && _jsx("span", { className: "text-xs text-text-secondary", "data-testid": "run-problem", children: problem }), _jsxs(Button, { variant: "primary", size: "sm", disabled: busy || task.isBlocked || !!problem, title: task.isBlocked ? 'Blocked by unfinished dependencies' : (problem ?? undefined), onClick: () => { start(spaceId, task.id).catch(() => { }); }, children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none", "aria-hidden": "true", children: "play_arrow" }), "Run"] })] }));
    if (!canEdit)
        return null;
    // An issue given to another agent starts over with it.
    const reassigned = !!view && !!agent && agent !== view.cliTool && ['failed', 'stopped'].includes(view.status) && column !== 'done';
    if (!view || column === 'todo' || reassigned || (column === 'in-progress' && view.status === 'done' && !isAwaitingReview(task, space))) {
        if (column === 'done' || !agent)
            return null;
        if (space && !space.workingDirectory) {
            if (!isAdmin)
                return null;
            return (_jsx("div", { className: "flex flex-col gap-2", "data-testid": "run-panel", children: _jsx("div", { children: _jsx(Button, { variant: "ghost", size: "sm", onClick: () => openSpaceModal('rename', space), children: "Set a repository to run agents" }) }) }));
        }
        return _jsx("div", { className: "flex flex-col gap-2", "data-testid": "run-panel", children: startButton });
    }
    const missingHarness = column === 'in-progress' && view.failure?.reason === 'binary_missing';
    const live = view.status === 'working' || view.status === 'checking';
    const ended = view.status === 'failed' || view.status === 'stopped' || view.status === 'done';
    const message = failureMessage(view);
    const hookOutput = view.failure?.kind === 'check' || view.failure?.kind === 'pr' ? view.hook?.outputTail : null;
    return (_jsxs("section", { className: "flex flex-col gap-3", "data-testid": "run-panel", "aria-label": "Agent run", children: [_jsxs("div", { className: "flex items-center gap-2 flex-wrap", children: [_jsx(HarnessIcon, { cliTool: view.cliTool }), _jsxs("span", { className: "text-xs text-text-secondary", children: [HARNESS_NAMES[view.cliTool] ?? view.cliTool, view.model ? ` · ${view.model}` : ''] }), _jsx(StatusLine, { view: view }), _jsx("span", { className: "flex-1" }), (live || view.status === 'question') && (_jsxs(Button, { variant: "secondary", size: "sm", disabled: busy, onClick: () => { stop(spaceId, task.id).catch(() => { }); }, children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none", "aria-hidden": "true", children: "stop" }), "Stop"] })), missingHarness && agent && startButton, (view.status === 'failed' || view.status === 'stopped') && !missingHarness && task.assigned === view.cliTool && !runProblem(view.cliTool, space, harnesses) && (_jsxs(Button, { variant: "primary", size: "sm", disabled: busy, onClick: () => { retry(spaceId, task.id).catch(() => { }); }, children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none", "aria-hidden": "true", children: "refresh" }), "Retry"] })), ended && !view.closedAt && (_jsx(Button, { variant: "ghost", size: "sm", disabled: busy, title: "Frees the disk space. The branch stays, and asking for changes brings it back.", onClick: () => { close(spaceId, task.id).catch(() => { }); }, children: "Remove worktree" }))] }), message && _jsx("p", { className: "text-xs text-error leading-snug", "data-testid": "run-failure", children: message }), _jsx(SaveErrorNote, { view: view }), hookOutput && (_jsx("pre", { className: "max-h-48 overflow-auto rounded-lg bg-error/[0.06] border border-error/20 p-3 font-mono text-[11px] text-text-secondary whitespace-pre-wrap break-words", "data-testid": "hook-output", children: hookOutput })), ended && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex items-center gap-2 min-w-0", children: [_jsx("div", { className: "flex-1 min-w-0", children: _jsx(ResultLine, { view: view }) }), _jsx(PullRequestAction, { view: view, busy: busy, onCreate: () => { createPullRequest(spaceId, task.id).catch(() => { }); } })] }), _jsx(ChangedFiles, { view: view })] })), _jsx(RunLog, { runId: view.runId, live: live })] }));
}
