/**
 * The pull request of an issue, in its detail: how it is going, what the agent said of it when it
 * delivered, how much it changes, and what happened to it. All but the summary comes from GitHub, as
 * Prism last read it: when it cannot, the block says why, and what it shows is from when.
 */

import { useId, useState } from 'react';
import type { PullRequestChanges, PullRequestEvent, PullRequestFacts, Task } from '@/types';
import * as api from '@/api/client';
import { SECTION_LABEL } from '@/components/artifacts/ArtifactProgress';
import { PullRequestPill } from '@/components/board/PullRequestPill';
import { Button } from '@/components/shared/Button';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { useNow } from '@/hooks/useNow';
import { usePolled } from '@/hooks/usePolled';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { plainText } from '@/utils/plainText';
import { checksLine, deliverySummary, filesText, problemText } from '@/utils/pullRequest';

/** What shows of what happened before asking for the rest. */
const EVENTS_SHOWN = 5;

const GROUP_NAMES: Record<PullRequestChanges['name'], string> = { code: 'Code', tests: 'Tests', docs: 'Docs' };

function Lines({ additions, deletions }: Pick<PullRequestChanges, 'additions' | 'deletions'>) {
  return (
    <>
      <span className="font-semibold text-success">+{additions}</span>
      {deletions > 0 && <> <span className="font-semibold text-error">−{deletions}</span></>}
    </>
  );
}

type Read = PullRequestFacts & { number: number | null };

const share = (lines: number, of: number) => `${(lines / of) * 100}%`;
const AMOUNT = 'text-right font-semibold tabular-nums';

/** How much changes of each kind, each against the largest. No track behind: a full green bar on one looks like something finished. */
function Kinds({ groups }: { groups: PullRequestChanges[] }) {
  const size = ({ additions, deletions }: PullRequestChanges) => Math.max(1, additions + deletions);
  const largest = Math.max(...groups.map(size));
  return (
    <ul className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-2.5 gap-y-2 pt-2.5 text-[13px]">
      {groups.map((group) => (
        <li key={group.name} className="contents">
          <span className="text-text-primary">{GROUP_NAMES[group.name]}</span>
          <svg width={share(size(group), largest)} className="block h-2 min-w-1 rounded-full" aria-hidden="true">
            <rect width={share(group.additions, size(group))} height="100%" className="fill-success-dot" />
            <rect x={share(group.additions, size(group))} width={share(group.deletions, size(group))} height="100%" className="fill-error" />
          </svg>
          <span className={`${AMOUNT} text-success`}>{group.additions > 0 && `+${group.additions}`}</span>
          <span className={`${AMOUNT} text-error`}>{group.deletions > 0 && `−${group.deletions}`}</span>
        </li>
      ))}
    </ul>
  );
}

/** How much it changes and, when asked, of what. With one kind there is nothing more to tell. */
function Changes({ pullRequest }: { pullRequest: Read }) {
  const { groups, files } = pullRequest;
  const [isOpen, setIsOpen] = useState(false);
  const kindsId = useId();
  const total = <span><Lines {...pullRequest} /> in {filesText(files)}</span>;
  if (!groups || groups.length < 2) return <p className="text-[13.5px] text-text-secondary">{total}</p>;
  return (
    <div data-testid="pull-request-changes">
      <button type="button" aria-expanded={isOpen} aria-controls={kindsId} onClick={() => setIsOpen(!isOpen)} className="flex items-center gap-1 max-sm:touch-hit rounded-xs text-[13.5px] text-text-secondary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary">
        {total}
        <span className={`material-symbols-outlined text-[18px] leading-none transition-transform ease-out ${isOpen ? 'rotate-180 duration-base' : 'duration-exit'}`} aria-hidden="true">expand_more</span>
      </button>
      <div id={kindsId} className={`grid transition-[grid-template-rows,opacity,visibility] ease-out ${isOpen ? 'grid-rows-[1fr] duration-base' : 'grid-rows-[0fr] opacity-0 invisible duration-exit'}`}>
        <div className="min-h-0 overflow-hidden"><Kinds groups={groups} /></div>
      </div>
    </div>
  );
}

const TONES = {
  plain: 'bg-surface-variant text-text-secondary',
  running: 'bg-info-container text-info-on',
  passed: 'bg-success-container text-success',
  failed: 'bg-error-container text-error',
  merged: 'bg-primary-container text-on-primary-container',
  changes: 'bg-warning-container text-warning-on',
};
const CHECK_ICONS = { running: 'schedule', passed: 'check', failed: 'close' };

const strong = (text: string | number | null | undefined) => <b className="font-semibold">{text}</b>;

interface EventLook { icon: string; tone?: keyof typeof TONES; text: React.ReactNode; detail?: React.ReactNode }

function lookOf(event: PullRequestEvent, { number, base, branch, hasChecks }: Read): EventLook {
  const who = strong(event.who ?? 'Someone');
  const said = event.text && plainText(event.text);
  switch (event.kind) {
    case 'opened': return { icon: 'call_split', text: <>{who} opened {strong(`#${number}`)}</>, detail: <><span className="font-mono text-xs">{branch}</span>{event.commits ? ` · ${event.commits} ${event.commits === 1 ? 'commit' : 'commits'}` : ''}</> };
    case 'commit': return { icon: 'commit', text: event.text };
    case 'checks': {
      const { state, name, text, detail } = checksLine(event.checks ?? [], event.total ?? 0, hasChecks !== null);
      return { icon: CHECK_ICONS[state], tone: state, text: name ? <>{strong(name)} {text}</> : text, detail };
    }
    case 'comment': return { icon: 'chat_bubble', text: <>{who} commented</>, detail: said };
    case 'approved': return { icon: 'check', tone: 'passed', text: <>{who} approved it</>, detail: said };
    case 'changes': return { icon: 'undo', tone: 'changes', text: <>{who} asked for changes</>, detail: said };
    case 'reviewed': return { icon: 'rate_review', text: <>{who} reviewed it</>, detail: said };
    case 'dismissed': return { icon: 'rate_review', text: <>The review of {who} was dismissed</> };
    case 'merged': return { icon: 'call_merge', tone: 'merged', text: <>Merged into {strong(base)}</>, detail: event.who };
    case 'closed': return { icon: 'block', text: 'Closed without merging', detail: event.who };
    case 'reopened': return { icon: 'adjust', text: <>{who} reopened it</> };
  }
}

function Activity({ pullRequest, now }: { pullRequest: Read; now: number }) {
  const events = pullRequest.activity;
  const [showsAll, setShowsAll] = useState(false);
  const shown = showsAll ? events : events.slice(0, EVENTS_SHOWN);
  return (
    <div className="flex flex-col gap-1">
      <ul data-testid="pull-request-activity">
        {shown.map((event, i) => {
          const { icon, tone = 'plain', text, detail: more } = lookOf(event, pullRequest);
          return (
            <li key={`${event.kind}-${event.at}-${events.length - i}`} className="group/event relative grid grid-cols-[26px_minmax(0,1fr)_auto] gap-2.5 py-2 text-[13.5px] leading-[1.45] text-text-primary">
              <span className="absolute left-[12.5px] top-[34px] -bottom-2 w-px bg-border group-last/event:hidden" aria-hidden="true" />
              <span className={`w-[26px] h-[26px] rounded-full grid place-items-center ${TONES[tone]}`} aria-hidden="true">
                <span className="material-symbols-outlined text-[15px] leading-none">{icon}</span>
              </span>
              <span className="min-w-0 pt-[3px] break-words">
                <span className="line-clamp-2">{text}</span>
                {more && <span className="block text-[12.5px] text-text-secondary line-clamp-2">{more}</span>}
              </span>
              {event.at && <time dateTime={event.at} title={formatTimestamp(event.at)} className="pt-1 text-xs text-text-tertiary whitespace-nowrap">{formatRelativeTime(event.at, now)}</time>}
            </li>
          );
        })}
      </ul>
      {events.length > EVENTS_SHOWN && (
        <Button variant="ghost" size="sm" className="self-start ml-6 max-sm:touch-hit" aria-expanded={showsAll} onClick={() => setShowsAll(!showsAll)}>
          {showsAll ? 'Show less' : `Show ${events.length - EVENTS_SHOWN} more`}
        </Button>
      )}
    </div>
  );
}

/** What GitHub says of it: how much it changes, and what happened to it. */
function Facts({ pullRequest, now }: { pullRequest: Read; now: number }) {
  const { status, hasChecks } = pullRequest;
  return (
    <>
      <Changes pullRequest={pullRequest} />
      {hasChecks === false && status === 'open' && <Note>Nothing tests it on GitHub.</Note>}
      {hasChecks === null && <Note>Prism could not read all its tests.</Note>}
      <Activity pullRequest={pullRequest} now={now} />
    </>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="text-[13px] text-text-secondary">{children}</p>;

export function PullRequestPanel({ task, spaceId }: { task: Task & { prUrl: string }; spaceId: string }) {
  const headingId = useId();
  const now = useNow(60_000);
  const { data: detail, failed } = usePolled(`${spaceId}/${task.id}/${task.prUrl}`, (etag) => api.getPullRequest(spaceId, task.id, etag));

  const facts = detail?.status ? detail : null;
  const state = facts ?? task.pullRequest;
  const summary = deliverySummary(task.comments ?? [], task.lastWorker);
  // Whoever has to review it reads it just above.
  const isAbove = task.waitingFor?.kind === 'review' && task.waitingFor.text === summary;
  const number = detail?.number ?? task.lastWorker?.pr?.number;

  return (
    <section className="flex flex-col gap-2" aria-labelledby={headingId} data-testid="pull-request">
      <h3 id={headingId} className={SECTION_LABEL}>Pull request</h3>
      <div className="flex flex-col gap-3.5 rounded-[14px] bg-surface shadow-card px-4 py-3.5">
        <div className="flex items-center flex-wrap gap-x-2.5 gap-y-2">
          {state && <PullRequestPill pullRequest={state} />}
          <a href={task.prUrl} target="_blank" rel="noopener noreferrer" className="ml-auto max-sm:touch-hit rounded-xs text-[13.5px] font-semibold text-on-primary-container underline-offset-2 hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary">
            {number ? `#${number}` : 'Open it'}{detail?.problem?.code === 'not-github' ? '' : ' on GitHub'}
          </a>
        </div>
        {summary && !isAbove && <MarkdownViewer content={summary} variant="comment" allowImages={false} />}
        {!detail && (failed ? <Note>Prism could not load it. Trying again…</Note> : (
          // About as tall as what comes, for what is under it not to move.
          <div role="status" className="h-72 rounded-note bg-surface-variant/60 motion-safe:animate-pulse"><span className="sr-only">Reading it from GitHub</span></div>
        ))}
        {detail?.problem && (
          <div className="flex gap-2 rounded-note bg-surface-variant px-3 py-2.5 text-[13px] leading-[1.45] text-text-secondary" data-testid="pull-request-problem">
            <span className="material-symbols-outlined text-[17px] leading-[1.1]" aria-hidden="true">info</span>
            <div>
              <p role="status">{problemText(detail.problem)}</p>
              {/* Apart, or a screen reader would say it all again every minute. */}
              {detail.readAt && <p>What you see is from {formatRelativeTime(detail.readAt, now)}.</p>}
            </div>
          </div>
        )}
        {facts && <Facts pullRequest={facts} now={now} />}
      </div>
    </section>
  );
}
