/**
 * The agent of a card («B · Papel»): one row with a dot for its state, the monogram of its
 * harness, «Codex · Pam» and how long ago it gave a sign; under it, its last note in one line, or
 * the question it waits on in an amber box (the person answers it in its own harness).
 * After it delivers: who did, in grey, and the pull request. The state is also in words, never in
 * the colour alone.
 */

import type { Task, WorkerIdentity } from '@/types';
import { WorkerMark } from '@/components/shared/WorkerChip';
import { useNow } from '@/hooks/useNow';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { WORKER_STATE_TEXT, WORKER_STATE_TONE, workerStateLine, workerTitle, workerView, type WorkerView } from '@/utils/workers';

/** The tone of the line around a card an agent holds: green while it works, amber while it waits. */
export function agentTone(task: Pick<Task, 'worker'>, now = Date.now()): 'working' | 'waiting' | null {
  if (!task.worker) return null;
  const view = workerView(task.worker, now);
  return view === 'working' ? 'working' : view === 'blocked' ? 'waiting' : null;
}

const DOT: Record<WorkerView, string> = {
  working: 'bg-success-dot motion-safe:animate-run-pulse',
  blocked: 'bg-warning',
  stale: 'border-[1.5px] border-text-tertiary',
};

/** «Codex · Pam»: the harness in bold, the member beside it. */
function AgentName({ who, quiet = false }: { who: WorkerIdentity; quiet?: boolean }) {
  return (
    <span className={`truncate min-w-0 text-[13px] ${quiet ? 'font-semibold text-text-secondary' : 'font-bold text-text-primary'}`} aria-hidden="true">
      {who.harnessLabel}{' '}
      <span className="font-normal text-text-tertiary">·</span>{' '}
      <span className={quiet ? 'font-medium text-text-secondary' : 'font-semibold text-text-secondary'}>{who.member.name}</span>
    </span>
  );
}

export function WorkerLine({ task }: { task: Task }) {
  const { worker, lastWorker } = task;
  const now = useNow(60_000, Boolean(worker));

  if (worker) {
    const view = workerView(worker, now);
    const seen = formatRelativeTime(worker.lastSeenAt, now);
    const progress = view === 'working' ? worker.lastProgress?.text : undefined;
    const state = WORKER_STATE_TEXT[view];
    return (
      <div className="min-w-0 w-full" data-testid="worker-line">
        <div
          data-testid="worker-chip"
          data-state={view}
          title={workerTitle(worker, [state, `since ${formatRelativeTime(worker.claimedAt, now)}`])}
          className="flex items-center gap-[7px] min-w-0"
        >
          <span data-testid="worker-dot" aria-hidden="true" className={`flex-shrink-0 w-2 h-2 rounded-full ${DOT[view]}`} />
          <WorkerMark worker={worker} />
          <AgentName who={worker} />
          <span className="sr-only">{`${worker.harnessLabel} · ${worker.member.name}, ${state}`}</span>
          <time data-testid="worker-time" dateTime={worker.lastSeenAt} className="ml-auto pl-1.5 flex-shrink-0 text-xs text-text-tertiary whitespace-nowrap">{seen}</time>
        </div>
        {view === 'blocked' ? (
          <p
            data-testid="worker-status"
            className="mt-[7px] px-2.5 py-[7px] rounded-note bg-warning-container text-warning-ink text-[12.5px] leading-[1.4] line-clamp-2"
            title={workerStateLine(worker, view)}
          >
            <b className={`font-bold ${WORKER_STATE_TONE.blocked}`}>{WORKER_STATE_TEXT.blocked}{worker.blockReason ? ':' : ''}</b>
            {worker.blockReason ? ` ${worker.blockReason}` : ''}
          </p>
        ) : progress ? (
          <p data-testid="worker-status" className={`min-w-0 mt-[3px] text-[12.5px] leading-[1.4] line-clamp-1 break-words ${WORKER_STATE_TONE.working}`}>
            <span data-testid="worker-progress" title={progress}>{progress}</span>
          </p>
        ) : view === 'stale' ? (
          <p data-testid="worker-status" className={`mt-[3px] text-[12.5px] leading-[1.4] ${WORKER_STATE_TONE.stale}`}>{state}</p>
        ) : null}
      </div>
    );
  }

  if (lastWorker) {
    const prUrl = task.prUrl ?? lastWorker.pr?.url;
    return (
      <div
        className="flex items-center gap-[7px] min-w-0"
        data-testid="worker-line"
      >
        <span
          data-testid="worker-chip"
          data-state="authorship"
          title={workerTitle(lastWorker, ['Delivered', `delivered ${formatRelativeTime(lastWorker.submittedAt)}`])}
          className="flex items-center gap-[7px] min-w-0"
        >
          <WorkerMark worker={lastWorker} />
          <AgentName who={lastWorker} quiet />
          <span className="sr-only">{`${lastWorker.harnessLabel} · ${lastWorker.member.name}, Delivered`}</span>
        </span>
        {prUrl && (
          <a
            href={prUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="worker-pr"
            onClick={(e) => e.stopPropagation()}
            className="group/pr ml-auto inline-flex items-center gap-0.5 flex-shrink-0 text-[12.5px] font-bold text-on-primary-container whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
          >
            <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">call_merge</span>
            <span className="group-hover/pr:underline underline-offset-2">{lastWorker.pr?.number ? `PR #${lastWorker.pr.number}` : 'Pull request'}</span>
          </a>
        )}
      </div>
    );
  }
  return null;
}

/**
 * The chip and, under it, its state, for the top of a detail on mobile. The chip keeps its own
 * line so it never shrinks; the state below takes two lines at most.
 */
export function WorkerLineCompact({ task }: { task: Task }) {
  const now = useNow(60_000, Boolean(task.worker));
  const who = task.worker ?? task.lastWorker;
  if (!who) return null;
  const view = task.worker ? workerView(task.worker, now) : undefined;
  const seen = task.worker ? formatRelativeTime(task.worker.lastSeenAt, now) : '';
  const state = view === 'blocked'
    ? `${workerStateLine(task.worker!, view)} · ${seen}`
    : view ? `${WORKER_STATE_TEXT[view]} · ${seen}` : `Delivered ${formatRelativeTime(task.lastWorker!.submittedAt, now)}`;
  return (
    <span className="flex flex-col items-start gap-1 min-w-0 text-left" data-testid="worker-line-compact">
      <span data-testid="worker-chip" data-state={view ?? 'authorship'} className="flex items-center gap-[7px] flex-shrink-0 max-w-full">
        {view && <span data-testid="worker-dot" aria-hidden="true" className={`flex-shrink-0 w-2 h-2 rounded-full ${DOT[view]}`} />}
        <WorkerMark worker={who} />
        <AgentName who={who} quiet={!view} />
      </span>
      <span data-testid="worker-line-compact-state" className={`line-clamp-2 text-xs leading-snug ${view ? WORKER_STATE_TONE[view] : 'text-text-secondary'}`}>{state}</span>
    </span>
  );
}
