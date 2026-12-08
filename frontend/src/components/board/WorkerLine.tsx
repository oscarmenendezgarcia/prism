/**
 * What the agent of a card is doing, in one line under its chip: its last progress note or how
 * it goes, the question it asks (with a way to answer) or why it is blocked. After it delivers,
 * who did and the pull request.
 */

import type { Task } from '@/types';
import { WorkerChip } from '@/components/shared/WorkerChip';
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import { useNow } from '@/hooks/useNow';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { WORKER_STATE_TEXT, workerView } from '@/utils/workers';

/** The text of an open question: the card carries the first one, and the whole issue its comments. */
const openQuestion = (task: Task) => task.pendingQuestionText ?? task.comments?.find((c) => c.type === 'question' && !c.resolved)?.text;

const LINE_TONE = { working: 'text-text-secondary', waiting: 'text-warning-on', blocked: 'text-error', stale: 'text-text-tertiary' } as const;

export function WorkerLine({ task }: { task: Task }) {
  const openDetailPanel = useAppStore((s) => s.openDetailPanel);
  const canEdit = useCanEdit();
  const { worker, lastWorker } = task;
  const now = useNow(60_000, Boolean(worker));

  if (worker) {
    const view = workerView(worker, now);
    const seen = formatRelativeTime(worker.lastSeenAt, now);
    const question = view === 'waiting' ? openQuestion(task) : undefined;
    const progress = view === 'working' ? worker.lastProgress?.text : undefined;
    const text = view === 'blocked'
      ? `Blocked${worker.blockReason ? `: ${worker.blockReason}` : ''}`
      : view === 'waiting'
        ? `${WORKER_STATE_TEXT.waiting}${question ? `: ${question}` : ': asked a question'}`
        : `${WORKER_STATE_TEXT[view]} · ${seen}`;
    return (
      <div className="flex flex-col items-start gap-1 min-w-0 w-full" data-testid="worker-line">
        <WorkerChip worker={worker} view={view} details={[`since ${formatRelativeTime(worker.claimedAt, now)}`]} />
        {progress ? (
          <p data-testid="worker-status" className={`flex min-w-0 max-w-full text-xs leading-snug ${LINE_TONE.working}`}>
            <span data-testid="worker-progress" className="truncate" title={progress}>{progress}</span>
            <span className="flex-shrink-0 whitespace-pre"> · {seen}</span>
          </p>
        ) : (
          <p data-testid="worker-status" className={`text-xs leading-snug line-clamp-2 ${LINE_TONE[view]}`}>{text}</p>
        )}
        {view === 'waiting' && canEdit && (
          <Button
            variant="secondary"
            size="sm"
            data-testid="worker-answer"
            aria-label={`Answer ${worker.harnessLabel}`}
            onClick={(e) => { e.stopPropagation(); openDetailPanel(task); }}
          >
            Answer
          </Button>
        )}
      </div>
    );
  }

  if (lastWorker) {
    const prUrl = task.prUrl ?? lastWorker.pr?.url;
    return (
      <div className="flex items-center gap-2 min-w-0 flex-wrap" data-testid="worker-line">
        <WorkerChip worker={lastWorker} details={[`delivered ${formatRelativeTime(lastWorker.submittedAt)}`]} />
        {prUrl && (
          <a
            href={prUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="worker-pr"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-0.5 text-xs text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-sm"
          >
            <span className="material-symbols-outlined text-sm leading-none" aria-hidden="true">call_merge</span>
            {lastWorker.pr?.number ? `PR #${lastWorker.pr.number}` : 'Pull request'}
          </a>
        )}
      </div>
    );
  }
  return null;
}

/** The chip and its state in one line, for where there is no room for more (the top of a detail on mobile). */
export function WorkerLineCompact({ task }: { task: Task }) {
  const now = useNow(60_000, Boolean(task.worker));
  const who = task.worker ?? task.lastWorker;
  if (!who) return null;
  const view = task.worker ? workerView(task.worker, now) : undefined;
  return (
    <span className="flex items-center gap-2 min-w-0" data-testid="worker-line-compact">
      <WorkerChip worker={who} view={view} className="min-w-0" />
      <span className={`truncate text-xs ${view ? LINE_TONE[view] : 'text-text-secondary'}`}>
        {view
          ? `${WORKER_STATE_TEXT[view]} · ${formatRelativeTime(task.worker!.lastSeenAt, now)}`
          : `Delivered ${formatRelativeTime(task.lastWorker!.submittedAt, now)}`}
      </span>
    </span>
  );
}
