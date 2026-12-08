/**
 * Who works on an issue, or delivered it: «Codex · Pam», a monogram of the harness and, while
 * the agent holds the issue, a dot for its state. The state is also in words (the title and a
 * hidden text), never in the colour alone. Without a state it reads as authorship.
 */

import type { WorkerIdentity } from '@/types';
import { HARNESS_TONES, MARK_INK, WORKER_STATE_TEXT, workerName, workerTitle, type WorkerView } from '@/utils/workers';

interface WorkerChipProps {
  worker: WorkerIdentity;
  /** Left out for whoever delivered: the chip is then authorship, with no dot. */
  view?: WorkerView;
  /** For list rows. */
  compact?: boolean;
  /** More lines for the tooltip, such as since when. */
  details?: string[];
  className?: string;
}

const DOT: Record<WorkerView, string> = {
  working: 'bg-success motion-safe:animate-run-pulse',
  waiting: 'bg-warning',
  blocked: 'bg-error',
  stale: 'border-[1.5px] border-text-tertiary',
};

export function WorkerChip({ worker, view, compact = false, details, className = '' }: WorkerChipProps) {
  const tone = HARNESS_TONES[worker.harness] ?? HARNESS_TONES.other;
  const name = workerName(worker);
  const state = view ? WORKER_STATE_TEXT[view] : 'Delivered';
  return (
    <span
      data-testid="worker-chip"
      data-state={view ?? 'authorship'}
      title={workerTitle(worker, [view ? state : 'Delivered', ...(details ?? [])])}
      className={`inline-flex items-center gap-1.5 max-w-full rounded-full border border-border bg-surface-variant text-text-primary ${compact ? 'h-5 pr-2 text-[11px]' : 'h-6 pr-2.5 text-xs'} pl-[3px] ${className}`}
    >
      <span
        aria-hidden="true"
        data-testid="worker-mark"
        className={`flex-shrink-0 grid place-items-center rounded-[5px] font-bold leading-none ${MARK_INK} ${compact ? 'w-3.5 h-3.5 text-[9px]' : 'w-[18px] h-[18px] text-[10px]'} ${tone.className}`}
      >
        {tone.mark}
      </span>
      <span className="truncate" aria-hidden="true">
        {worker.harnessLabel}
        <span className="text-text-tertiary"> · </span>
        <span className="text-text-secondary">{worker.member.name}</span>
      </span>
      {view && <span data-testid="worker-dot" aria-hidden="true" className={`flex-shrink-0 w-[7px] h-[7px] rounded-full ${DOT[view]}`} />}
      <span className="sr-only">{`${name}, ${state}`}</span>
    </span>
  );
}
