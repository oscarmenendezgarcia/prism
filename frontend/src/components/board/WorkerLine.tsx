/**
 * The agent of a card («B · Papel»): one row with a dot for its state, the monogram of its
 * harness, «Codex · Pam» and how long ago it gave a sign; under it, its last note in one line, or
 * when it was last seen if it went quiet.
 * Whom the issue waits for, and for what, is WaitNote's.
 * After it delivers: who did, in grey, and the pull request, with how it is going. The state is also
 * in words, never in the colour alone.
 */

import type { Task, WorkerIdentity } from '@/types';
import { PullRequestPill } from '@/components/board/PullRequestPill';
import { WorkerMark } from '@/components/shared/WorkerChip';
import { useNow } from '@/hooks/useNow';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { plainText } from '@/utils/plainText';
import { WORKER_STATE_DOT, WORKER_STATE_TONE, workerStateText, workerTitle, workerView } from '@/utils/workers';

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

interface WorkerLineProps {
  task: Task;
  /** Not where the pull request has a block of its own. */
  withPullRequest?: boolean;
}

export function WorkerLine({ task, withPullRequest = true }: WorkerLineProps) {
  const { worker, lastWorker } = task;
  const now = useNow(60_000, Boolean(worker));

  if (worker) {
    const view = workerView(worker, task.waitingFor, now);
    const progress = view === 'working' ? plainText(worker.lastProgress?.text ?? '') : '';
    const state = workerStateText(view, worker, now);
    return (
      <div className="min-w-0 w-full" data-testid="worker-line">
        <div
          data-testid="worker-chip"
          data-state={view}
          title={workerTitle(worker, [state, `claimed ${formatRelativeTime(worker.claimedAt, now)}`])}
          className="flex items-center gap-[7px] min-w-0"
        >
          <span data-testid="worker-dot" aria-hidden="true" className={`flex-shrink-0 w-2 h-2 rounded-full ${WORKER_STATE_DOT[view]}`} />
          <WorkerMark worker={worker} />
          <AgentName who={worker} />
          <span className="sr-only">{`${worker.harnessLabel} · ${worker.member.name}, ${state}`}</span>
          {view !== 'stale' && <time data-testid="worker-time" dateTime={worker.lastSeenAt} className="ml-auto pl-1.5 flex-shrink-0 text-xs text-text-tertiary whitespace-nowrap">{formatRelativeTime(worker.lastSeenAt, now)}</time>}
        </div>
        {progress ? (
          <p data-testid="worker-status" className={`min-w-0 mt-[3px] text-[12.5px] leading-[1.4] line-clamp-1 break-words ${WORKER_STATE_TONE.working}`}>
            <span data-testid="worker-progress" title={progress}>{progress}</span>
          </p>
        ) : view === 'stale' ? (
          // Read out above, with the name.
          <p data-testid="worker-status" aria-hidden="true" className={`mt-[3px] text-[12.5px] leading-[1.4] ${WORKER_STATE_TONE.stale}`}>{state}</p>
        ) : null}
      </div>
    );
  }

  if (lastWorker) {
    const prUrl = task.prUrl ?? lastWorker.pr?.url;
    const prName = lastWorker.pr?.number ? `PR #${lastWorker.pr.number}` : 'Pull request';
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
        {withPullRequest && prUrl && (
          <a
            href={prUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="worker-pr"
            onClick={(e) => e.stopPropagation()}
            title={prName}
            className="group/pr ml-auto max-sm:touch-hit inline-flex items-center gap-0.5 flex-shrink-0 text-[12.5px] font-bold text-on-primary-container whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-full"
          >
            {task.pullRequest ? <><span className="sr-only">{prName}: </span><PullRequestPill pullRequest={task.pullRequest} /></> : (
              <>
                <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">call_merge</span>
                <span className="group-hover/pr:underline underline-offset-2">{prName}</span>
              </>
            )}
          </a>
        )}
      </div>
    );
  }
  return null;
}
