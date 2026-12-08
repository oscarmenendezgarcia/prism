import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { WorkerChip } from '@/components/shared/WorkerChip';
import { useNow } from '@/hooks/useNow';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { WORKER_STATE_TEXT, WORKER_STATE_TONE, workerStateLine, workerView } from '@/utils/workers';
export function WorkerLine({ task }) {
    const { worker, lastWorker } = task;
    const now = useNow(60_000, Boolean(worker));
    if (worker) {
        const view = workerView(worker, now);
        const seen = formatRelativeTime(worker.lastSeenAt, now);
        const progress = view === 'working' ? worker.lastProgress?.text : undefined;
        const waiting = view === 'blocked' ? workerStateLine(worker, view) : undefined;
        return (_jsxs("div", { className: "flex flex-col items-start gap-1 min-w-0 w-full", "data-testid": "worker-line", children: [_jsx(WorkerChip, { worker: worker, view: view, details: [`since ${formatRelativeTime(worker.claimedAt, now)}`] }), progress ? (_jsxs("p", { "data-testid": "worker-status", className: `flex min-w-0 max-w-full text-xs leading-snug ${WORKER_STATE_TONE.working}`, children: [_jsx("span", { "data-testid": "worker-progress", className: "truncate", title: progress, children: progress }), _jsxs("span", { className: "flex-shrink-0 whitespace-pre", children: [" \u00B7 ", seen] })] })) : waiting ? (_jsxs("p", { "data-testid": "worker-status", className: `flex items-end min-w-0 max-w-full text-xs leading-snug ${WORKER_STATE_TONE.blocked}`, children: [_jsx("span", { className: "min-w-0 line-clamp-2", title: waiting, children: waiting }), _jsxs("span", { "data-testid": "worker-waiting-since", className: "flex-shrink-0 whitespace-pre", children: [" \u00B7 ", seen] })] })) : (_jsx("p", { "data-testid": "worker-status", className: `text-xs leading-snug line-clamp-2 ${WORKER_STATE_TONE[view]}`, children: `${WORKER_STATE_TEXT[view]} · ${seen}` }))] }));
    }
    if (lastWorker) {
        const prUrl = task.prUrl ?? lastWorker.pr?.url;
        return (_jsxs("div", { className: "flex items-center gap-2 min-w-0 flex-wrap", "data-testid": "worker-line", children: [_jsx(WorkerChip, { worker: lastWorker, details: [`delivered ${formatRelativeTime(lastWorker.submittedAt)}`] }), prUrl && (_jsxs("a", { href: prUrl, target: "_blank", rel: "noopener noreferrer", "data-testid": "worker-pr", onClick: (e) => e.stopPropagation(), className: "inline-flex items-center gap-0.5 text-xs text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-sm", children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none", "aria-hidden": "true", children: "call_merge" }), lastWorker.pr?.number ? `PR #${lastWorker.pr.number}` : 'Pull request'] }))] }));
    }
    return null;
}
/**
 * The chip and, under it, its state, for the top of a detail on mobile. The chip keeps its own
 * line so it never shrinks; the state below takes two lines at most.
 */
export function WorkerLineCompact({ task }) {
    const now = useNow(60_000, Boolean(task.worker));
    const who = task.worker ?? task.lastWorker;
    if (!who)
        return null;
    const view = task.worker ? workerView(task.worker, now) : undefined;
    const seen = task.worker ? formatRelativeTime(task.worker.lastSeenAt, now) : '';
    const state = view === 'blocked'
        ? `${workerStateLine(task.worker, view)} · ${seen}`
        : view ? `${WORKER_STATE_TEXT[view]} · ${seen}` : `Delivered ${formatRelativeTime(task.lastWorker.submittedAt, now)}`;
    return (_jsxs("span", { className: "flex flex-col items-start gap-1 min-w-0 text-left", "data-testid": "worker-line-compact", children: [_jsx(WorkerChip, { worker: who, view: view, className: "flex-shrink-0" }), _jsx("span", { "data-testid": "worker-line-compact-state", className: `line-clamp-2 text-xs leading-snug ${view ? WORKER_STATE_TONE[view] : 'text-text-secondary'}`, children: state })] }));
}
