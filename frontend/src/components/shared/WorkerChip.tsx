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
  working: 'bg-success-dot motion-safe:animate-run-pulse',
  blocked: 'bg-warning',
  stale: 'border-[1.5px] border-text-tertiary',
};

/** The monogram of a harness on its tone. `avatar` is the size of a comment's avatar. */
export function WorkerMark({ worker, size = 'chip' }: { worker: WorkerIdentity; size?: 'compact' | 'chip' | 'avatar' }) {
  return <HarnessMark harness={worker.harness} size={size} />;
}

/** The same monogram for a harness alone, such as an issue assigned to «Codex». */
export function HarnessMark({ harness, size = 'chip' }: { harness: string; size?: 'card' | 'compact' | 'chip' | 'avatar' }) {
  const tone = HARNESS_TONES[harness as WorkerIdentity['harness']] ?? HARNESS_TONES.other;
  const box = size === 'avatar' ? 'w-6 h-6 rounded-[7px] text-[12px]'
    : size === 'compact' ? 'w-3.5 h-3.5 rounded-[5px] text-[9px]'
    : size === 'card' ? 'w-4 h-4 rounded-[5px] text-[9px]'
    : 'w-[18px] h-[18px] rounded-[5px] text-[10px]';
  return (
    // Square, where a person is round: who is an agent reads without reading.
    <span aria-hidden="true" data-testid="worker-mark" className={`flex-shrink-0 grid place-items-center font-extrabold leading-none select-none ${MARK_INK} ${box} ${tone.className}`}>
      {tone.mark}
    </span>
  );
}

export function WorkerChip({ worker, view, compact = false, details, className = '' }: WorkerChipProps) {
  const name = workerName(worker);
  const state = view ? WORKER_STATE_TEXT[view] : 'Delivered';
  return (
    <span
      data-testid="worker-chip"
      data-state={view ?? 'authorship'}
      title={workerTitle(worker, [view ? state : 'Delivered', ...(details ?? [])])}
      // «B · Papel»: no pill around it, a row of dot, mark and name.
      className={`inline-flex items-center gap-1.5 max-w-full text-text-primary ${compact ? 'h-5 text-xs' : 'h-6 text-[13px]'} ${className}`}
    >
      {view && <span data-testid="worker-dot" aria-hidden="true" className={`flex-shrink-0 w-2 h-2 rounded-full ${DOT[view]}`} />}
      <WorkerMark worker={worker} size={compact ? 'compact' : 'chip'} />
      <span className="truncate" aria-hidden="true">
        <span className="font-bold">{worker.harnessLabel}</span>
        <span className="text-text-tertiary"> · </span>
        <span className="font-semibold text-text-secondary">{worker.member.name}</span>
      </span>
      <span className="sr-only">{[name, state, ...(details ?? [])].join(', ')}</span>
    </span>
  );
}
