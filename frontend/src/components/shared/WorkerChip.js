import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { HARNESS_TONES, MARK_INK, WORKER_STATE_TEXT, workerName, workerTitle } from '@/utils/workers';
const DOT = {
    working: 'bg-success motion-safe:animate-run-pulse',
    blocked: 'bg-warning',
    stale: 'border-[1.5px] border-text-tertiary',
};
/** The monogram of a harness on its tone. `avatar` is the size of a comment's avatar. */
export function WorkerMark({ worker, size = 'chip' }) {
    const tone = HARNESS_TONES[worker.harness] ?? HARNESS_TONES.other;
    const box = size === 'avatar' ? 'w-8 h-8 rounded-[9px] text-[13px]' : size === 'compact' ? 'w-3.5 h-3.5 rounded-[5px] text-[9px]' : 'w-[18px] h-[18px] rounded-[5px] text-[10px]';
    return (_jsx("span", { "aria-hidden": "true", "data-testid": "worker-mark", className: `flex-shrink-0 grid place-items-center font-bold leading-none select-none ${MARK_INK} ${box} ${tone.className}`, children: tone.mark }));
}
export function WorkerChip({ worker, view, compact = false, details, className = '' }) {
    const name = workerName(worker);
    const state = view ? WORKER_STATE_TEXT[view] : 'Delivered';
    return (_jsxs("span", { "data-testid": "worker-chip", "data-state": view ?? 'authorship', title: workerTitle(worker, [view ? state : 'Delivered', ...(details ?? [])]), className: `inline-flex items-center gap-1.5 max-w-full rounded-full border border-border bg-surface-variant text-text-primary ${compact ? 'h-5 pr-2 text-[11px]' : 'h-6 pr-2.5 text-xs'} pl-[3px] ${className}`, children: [_jsx(WorkerMark, { worker: worker, size: compact ? 'compact' : 'chip' }), _jsxs("span", { className: "truncate", "aria-hidden": "true", children: [worker.harnessLabel, _jsx("span", { className: "text-text-tertiary", children: " \u00B7 " }), _jsx("span", { className: "text-text-secondary", children: worker.member.name })] }), view && _jsx("span", { "data-testid": "worker-dot", "aria-hidden": "true", className: `flex-shrink-0 w-[7px] h-[7px] rounded-full ${DOT[view]}` }), _jsx("span", { className: "sr-only", children: [name, state, ...(details ?? [])].join(', ') })] }));
}
