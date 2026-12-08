/**
 * What the agent of a card is doing, in one line under its chip: its last progress note or how
 * it goes, or that it waits for a person and why (the person answers it in its own harness).
 * After it delivers, who did and the pull request.
 */

import type { Task } from '@/types';
import { WorkerChip } from '@/components/shared/WorkerChip';
import { useNow } from '@/hooks/useNow';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { WORKER_STATE_TEXT, WORKER_STATE_TONE, workerStateLine, workerView } from '@/utils/workers';

export function WorkerLine({ task }: { task: Task }) {
  const { worker, lastWorker } = task;
  const now = useNow(60_000, Boolean(worker));

  if (worker) {
    const view = workerView(worker, now);
    const seen = formatRelativeTime(worker.lastSeenAt, now);
    const progress = view === 'working' ? worker.lastProgress?.text : undefined;
    const waiting = view === 'blocked' ? workerStateLine(worker, view) : undefined;
    return (
      <div className="flex flex-col items-start gap-1 min-w-0 w-full" data-testid="worker-line">
        <WorkerChip worker={worker} view={view} details={[`since ${formatRelativeTime(worker.claimedAt, now)}`]} />
        {progress ? (
          <p data-testid="worker-status" className={`flex min-w-0 max-w-full text-xs leading-snug ${WORKER_STATE_TONE.working}`}>
            <span data-testid="worker-progress" className="truncate" title={progress}>{progress}</span>
            <span className="flex-shrink-0 whitespace-pre"> · {seen}</span>
          </p>
        ) : waiting ? (
          <p data-testid="worker-status" className={`flex items-end min-w-0 max-w-full text-xs leading-snug ${WORKER_STATE_TONE.blocked}`}>
            <span className="min-w-0 line-clamp-2" title={waiting}>{waiting}</span>
            <span data-testid="worker-waiting-since" className="flex-shrink-0 whitespace-pre"> · since {seen}</span>
          </p>
        ) : (
          <p data-testid="worker-status" className={`text-xs leading-snug line-clamp-2 ${WORKER_STATE_TONE[view]}`}>{`${WORKER_STATE_TEXT[view]} · ${seen}`}</p>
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
  const seen = task.worker ? formatRelativeTime(task.worker.lastSeenAt, now) : '';
  return (
    <span className="flex items-center gap-2 min-w-0" data-testid="worker-line-compact">
      <WorkerChip worker={who} view={view} className="min-w-0" />
      {view === 'blocked' ? (
        <span className={`flex min-w-0 text-xs ${WORKER_STATE_TONE.blocked}`}>
          <span className="truncate">{workerStateLine(task.worker!, view)}</span>
          <span className="flex-shrink-0 whitespace-pre"> · since {seen}</span>
        </span>
      ) : (
        <span className={`truncate text-xs ${view ? WORKER_STATE_TONE[view] : 'text-text-secondary'}`}>
          {view ? `${WORKER_STATE_TEXT[view]} · ${seen}` : `Delivered ${formatRelativeTime(task.lastWorker!.submittedAt, now)}`}
        </span>
      )}
    </span>
  );
}
