import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * The agent of an issue, in the sidebar of its detail: who works on it now and how, with a way
 * to free it; after it delivers, who did and the pull request. Also whether agents may take
 * the issue at all. An agent that waits for a person is answered in its own harness, not here.
 */
import { useId, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { Modal, ModalBody } from '@/components/shared/Modal';
import { WorkerChip } from '@/components/shared/WorkerChip';
import { useAppStore } from '@/stores/useAppStore';
import { formatRelativeTime, formatTimeUntil } from '@/utils/formatRelativeTime';
import { useNow } from '@/hooks/useNow';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { WORKER_STATE_TEXT, WORKER_STATE_TONE, workerStateLine, workerView } from '@/utils/workers';
function Fact({ term, children }) {
    return (_jsxs(_Fragment, { children: [_jsx("dt", { className: "text-text-tertiary", children: term }), _jsx("dd", { className: "m-0 min-w-0 break-words text-text-secondary", children: children })] }));
}
/** Frees the issue after asking, since the agent loses what it was doing. */
function ReleaseDialog({ onConfirm, onClose, busy }) {
    const labelId = useId();
    return (_jsx(Modal, { open: true, onClose: onClose, labelId: labelId, role: "alertdialog", maxWidth: "max-w-sm", children: _jsxs(ModalBody, { className: "flex flex-col gap-3", children: [_jsx("h2", { id: labelId, className: "text-base font-semibold text-text-primary", children: "Release this issue?" }), _jsx("p", { className: "text-sm text-text-secondary", children: "The agent stops holding it and the issue goes back to To do. What it did so far stays in the history." }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { variant: "ghost", onClick: onClose, disabled: busy, children: "Cancel" }), _jsx(Button, { variant: "danger", onClick: onConfirm, disabled: busy, "data-testid": "release-confirm", children: busy ? 'Releasing…' : 'Release' })] })] }) }));
}
export function WorkerPanel({ task, spaceId, canEdit, onChanged }) {
    const showToast = useAppStore((s) => s.showToast);
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const { worker, lastWorker } = task;
    const now = useNow(60_000, Boolean(worker));
    const run = async (call, done) => {
        setBusy(true);
        try {
            await call();
            showToast(done, 'success');
            setAsking(false);
            onChanged();
        }
        catch (err) {
            showToast(err instanceof Error ? err.message : 'It could not be done', 'error');
        }
        finally {
            setBusy(false);
        }
    };
    if (!worker && !lastWorker)
        return null;
    if (!worker && lastWorker) {
        const prUrl = task.prUrl ?? lastWorker.pr?.url;
        return (_jsxs("section", { "aria-label": "Delivered by", "data-testid": "worker-panel", className: "mb-3 rounded-lg border border-border bg-surface p-3 flex flex-col gap-2", children: [_jsx("h3", { className: "text-[11px] font-semibold uppercase tracking-wider text-text-tertiary", children: "Delivered by" }), _jsx(WorkerChip, { worker: lastWorker, className: "self-start" }), _jsxs("dl", { className: "grid grid-cols-[64px_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs m-0", children: [_jsx(Fact, { term: "When", children: _jsx("time", { dateTime: lastWorker.submittedAt, title: formatTimestamp(lastWorker.submittedAt), children: formatRelativeTime(lastWorker.submittedAt) }) }), lastWorker.model && _jsx(Fact, { term: "Model", children: lastWorker.model }), lastWorker.branch && _jsx(Fact, { term: "Branch", children: _jsx("span", { className: "font-mono", children: lastWorker.branch }) })] }), prUrl && (_jsxs("a", { href: prUrl, target: "_blank", rel: "noopener noreferrer", "data-testid": "worker-pr", className: "inline-flex items-center gap-1 text-xs text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-sm self-start", children: [_jsx("span", { className: "material-symbols-outlined text-sm leading-none", "aria-hidden": "true", children: "call_merge" }), lastWorker.pr?.number ? `Pull request #${lastWorker.pr.number}` : 'Pull request'] }))] }));
    }
    const live = worker;
    const view = workerView(live, now);
    const sinceSign = formatRelativeTime(live.lastSeenAt, now);
    return (_jsxs("section", { "aria-label": "Working now", "data-testid": "worker-panel", className: "mb-3 rounded-lg border border-border bg-surface p-3 flex flex-col gap-2", children: [_jsx("h3", { className: "text-[11px] font-semibold uppercase tracking-wider text-text-tertiary", children: "Working now" }), _jsx(WorkerChip, { worker: live, view: view, className: "self-start" }), _jsxs("dl", { className: "grid grid-cols-[64px_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs m-0", children: [_jsx("dt", { className: "text-text-tertiary", children: "State" }), _jsx("dd", { "data-testid": "worker-state", className: `m-0 min-w-0 break-words ${WORKER_STATE_TONE[view]}`, children: view === 'blocked'
                            ? `${workerStateLine(live, view)} · ${sinceSign}`
                            : `${WORKER_STATE_TEXT[view]}${view === 'stale' ? ` for ${sinceSign.replace(' ago', '')}` : ` · last signal ${sinceSign}`}` }), live.label && _jsx(Fact, { term: "Agent", children: live.label }), live.model && _jsx(Fact, { term: "Model", children: live.model }), _jsx(Fact, { term: "Since", children: _jsx("time", { dateTime: live.claimedAt, title: formatTimestamp(live.claimedAt), children: formatRelativeTime(live.claimedAt, now) }) }), _jsx(Fact, { term: "Claim", children: live.state === 'blocked'
                            ? _jsx("span", { "data-testid": "worker-expires", children: "Kept while it waits for you" })
                            : _jsx("span", { "data-testid": "worker-expires", title: formatTimestamp(live.expiresAt), children: `Ends ${formatTimeUntil(live.expiresAt, now)} if the agent stays quiet` }) }), live.branch && _jsx(Fact, { term: "Branch", children: _jsx("span", { className: "font-mono", children: live.branch }) })] }), canEdit && (_jsx("div", { className: "flex gap-2 mt-1", children: _jsx(Button, { variant: "outlined", size: "sm", disabled: busy, "data-testid": "worker-release", onClick: () => setAsking(true), children: "Release" }) })), asking && _jsx(ReleaseDialog, { busy: busy, onClose: () => setAsking(false), onConfirm: () => void run(() => api.releaseClaim(spaceId, task.id), 'Released') })] }));
}
