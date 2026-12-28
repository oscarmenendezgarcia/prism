/**
 * One of what waits for you: a line with who asks and what, and open, all it says, with its answer to give
 * there. A question is answered with one of the answers its agent proposes, or by writing one; work is
 * approved, or sent back with what has to change. Given, it is a line again, with a way to take it back
 * until it is sent. What asks for no answer, such as an agent that did not go on, only opens its issue.
 */

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { listArtifacts, type WaitAnswer } from '@/api/client';
import { AnswerLine } from '@/components/board/AnswerLine';
import { AnswerOptions } from '@/components/board/AnswerOptions';
import { Button } from '@/components/shared/Button';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { HarnessMark } from '@/components/shared/WorkerChip';
import { usePolled } from '@/hooks/usePolled';
import { useAnswers, type GivenAnswer } from '@/stores/useAnswers';
import { useReviewNotes } from '@/stores/useReviewNotes';
import type { User, WaitingIssue, WaitSide } from '@/types';
import { getGradient, getInitial } from '@/utils/avatar';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { plainText } from '@/utils/plainText';
import { notesWouldBeLost, type VideoNote } from '@/utils/reviewNotes';
import { isLate, isOwnWork, mayAnswer, sideName, waitKey, waitLead } from '@/utils/waits';

type Me = User | null | undefined;

/** The longest first paragraph of a question that reads as its title: over it, all of it is text. */
const LEAD_MAX = 160;

/** A small button, which a finger gets a little larger. */
const ACTION = 'pointer-coarse:h-control pointer-coarse:px-4 pointer-coarse:text-[13px] pointer-coarse:touch-hit';
const LINK = 'inline-flex items-center gap-1.5 min-w-0 max-w-full pointer-coarse:touch-hit rounded-xs hover:text-text-primary hover:underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary press';

/** Whose it is, and what it says: its title, if it has one, and the rest. */
interface Words { side: WaitSide; who: string; lead: string; rest: string }

function wordsOf(issue: WaitingIssue, me: Me): Words {
  const { kind, from, member, title } = issue;
  const text = issue.text ?? '';
  if (kind === 'question') {
    const [first] = text.split(/\n\s*\n/, 1);
    const isTitle = first.length <= LEAD_MAX;
    return { side: from, who: sideName(from), lead: isTitle ? plainText(first) : '', rest: isTitle ? text.slice(first.length).trim() : text };
  }
  if (kind === 'review') return { side: from, who: sideName(from), lead: title, rest: text };
  // An agent of yours that did not go on, or work of yours that was sent back.
  if (!member?.agent) return { side: from, who: waitLead(issue, me), lead: title, rest: text };
  const { name, turn } = member.agent;
  return { side: member, who: turn === 'gone' ? `${name} has no agent token left` : `${name} has not picked it up`, lead: title, rest: text };
}

/** An agent by the mark of its harness, a person by their initial. */
function Mark({ side: { agent, name } }: { side: WaitSide }) {
  if (agent) return <HarnessMark harness={agent.harness} size="avatar" />;
  return <span aria-hidden="true" className={`flex-shrink-0 grid place-items-center w-6 h-6 rounded-full text-[11px] font-bold leading-none text-harness-ink select-none ${getGradient(name)}`}>{getInitial(name)}</span>;
}

/** What the issue made, to see it before approving. */
function Results({ issue: { spaceId, id: taskId }, onOpen }: { issue: WaitingIssue; onOpen: (artifactId: string) => void }) {
  const { data } = usePolled(`${spaceId}/${taskId}`, (etag) => listArtifacts(spaceId, taskId, etag));
  return data?.artifacts.map((made) => {
    const { id, name } = made.replacedBy ?? made;
    return (
      <button key={id} type="button" onClick={() => onOpen(id)} data-testid="notification-result" className={`${LINK} text-field pointer-coarse:text-sm font-semibold text-text-primary`}>
        <span className="material-symbols-outlined text-lg leading-none text-text-secondary" aria-hidden="true">description</span>
        <span className="truncate">{name}</span>
      </button>
    );
  });
}

interface AnswerProps {
  issue: WaitingIssue;
  /** The id of what is asked. */
  askedId: string;
  /** `says` is what it reads until it is sent, and `notes` those that go away with it. */
  onGive: (answer: WaitAnswer, says: string, notes?: VideoNote[]) => void;
}

/** What is written for one, kept until it is sent. */
function useDraft(issue: WaitingIssue): [string, (text: string) => void] {
  const key = waitKey(issue);
  return [useAnswers((s) => s.drafts[key] ?? ''), (text) => useAnswers.getState().keepDraft(key, text)];
}

function QuestionAnswer({ issue: { options, questionId }, issue, askedId, onGive }: AnswerProps) {
  const [draft, setDraft] = useDraft(issue);
  const [writes, setWrites] = useState(draft !== '');
  const give = (text: string) => onGive({ text, questionId }, `Sending “${text}”`);
  const pick = (option: string) => {
    // Instead of what was being written.
    setDraft('');
    give(option);
  };

  if (!options || writes) return <AnswerLine label="Your answer" action="Send" text={draft} onChange={setDraft} onSend={give} onCancel={options && (() => setWrites(false))} describedBy={askedId} />;
  return (
    <AnswerOptions options={options} onPick={pick} describedBy={askedId}>
      <Button variant="ghost" size="sm" className={`${ACTION} text-text-secondary`} aria-label="Write another answer" onClick={() => setWrites(true)}>Other…</Button>
    </AnswerOptions>
  );
}

function ReviewAnswer({ issue, askedId, onGive, onOpen }: AnswerProps & { onOpen: () => void }) {
  const [draft, setDraft] = useDraft(issue);
  const [writes, setWrites] = useState(draft !== '');
  const notes = useReviewNotes(issue.id);
  const hasNotes = notes.length > 0;
  const approve = () => {
    setDraft('');
    onGive({ approved: true }, 'Approving', notes);
  };

  if (writes && !hasNotes) return <AnswerLine label="What has to change" action="Send back" text={draft} onChange={setDraft} onSend={(text) => onGive({ approved: false, text }, 'Sending back')} onCancel={() => setWrites(false)} describedBy={askedId} />;
  return (
    <>
      {hasNotes && <p className="text-xs text-text-primary">{notesWouldBeLost(notes.length)}</p>}
      <div className="flex gap-2">
        <Button variant="tonal" size="sm" className={ACTION} aria-label={`Approve ${issue.key}`} onClick={approve}>Approve</Button>
        {/* Notes are sent back from the issue, which shows them. */}
        <Button variant="ghost" size="sm" className={`${ACTION} text-text-secondary`} aria-label={`Send back ${issue.key}`} onClick={hasNotes ? onOpen : () => setWrites(true)}>Send back…</Button>
      </div>
    </>
  );
}

interface NotificationRowProps {
  issue: WaitingIssue;
  me: Me;
  now: number;
  isOpen: boolean;
  /** Its answer, not sent yet. */
  given?: GivenAnswer;
  /** Someone else settled it while an answer was being written. */
  isGone: boolean;
  onToggle: () => void;
  onGive: AnswerProps['onGive'];
  onTakeBack: () => void;
  /** Opens its issue, or something the issue made. */
  onOpen: (artifactId?: string) => void;
}

export function NotificationRow({ issue, me, now, isOpen, given, isGone, onToggle, onGive, onTakeBack, onOpen }: NotificationRowProps) {
  const [draft] = useDraft(issue);
  const rowRef = useRef<HTMLLIElement>(null);
  const askedId = useId();
  // All of it in sight, or at least its start.
  useLayoutEffect(() => {
    if (!isOpen) return;
    rowRef.current?.scrollIntoView?.({ block: 'nearest' });
    rowRef.current?.firstElementChild?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen]);

  const { side, who, lead, rest } = wordsOf(issue, me);
  const line = lead || plainText(rest);
  // For useCardMotion.
  const place = { ref: rowRef, 'data-id': waitKey(issue), 'data-column': 'waiting' };

  if (given) {
    return (
      <li {...place} data-testid="notification-given" className="flex items-center gap-2.5 px-2.5 py-1 min-h-10 text-field pointer-coarse:text-sm">
        <Mark side={side} />
        <p className="flex-1 min-w-0 truncate text-text-secondary"><b className="mr-2 font-semibold text-text-primary">{given.says}</b>{line}</p>
        {!given.isSending && <Button variant="ghost" size="sm" className={`${ACTION} -mr-3 pointer-coarse:-mr-4 text-text-secondary`} aria-label={`Undo: ${given.says}, ${issue.key}`} onClick={onTakeBack}>Undo</Button>}
      </li>
    );
  }
  return (
    <li {...place}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        data-testid="notification"
        className={`flex items-start gap-2.5 w-full pointer-coarse:touch-hit px-2.5 pt-2 pointer-coarse:pt-2.5 rounded-note text-left text-field pointer-coarse:text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary transition-ui ${isOpen ? '' : 'pb-2 pointer-coarse:pb-2.5 hover:bg-surface-variant'}`}
      >
        <Mark side={side} />
        <span className="flex-1 min-w-0">
          <span className="flex items-baseline gap-2">
            {/* Open, what is asked leads. */}
            <span className={`min-w-0 truncate font-semibold ${isOpen ? 'text-text-secondary' : 'text-text-primary'}`}>{who}</span>
            <time dateTime={issue.since} className={`ml-auto flex-shrink-0 text-xs pointer-coarse:text-[13px] tabular-nums ${isLate(issue, me, now) ? 'font-semibold text-warning-on' : 'text-text-secondary'}`}>{formatRelativeTime(issue.since, now)}</time>
          </span>
          {!isOpen && <span className="block truncate text-text-secondary">{issue.kind === 'review' && 'To review: '}{line}</span>}
        </span>
      </button>

      {isOpen && (
        <div data-testid="notification-body" className="flex flex-col gap-1 pl-11 pr-2.5 pb-4 animate-fade-in-up">
          <div id={askedId} className="flex flex-col gap-1">
            {lead && <p className="text-[15px] pointer-coarse:text-base leading-[1.35] pointer-coarse:leading-[1.35] font-semibold text-text-primary text-pretty break-words">{lead}</p>}
            {rest && <MarkdownViewer content={rest} variant="comment" className={`pointer-coarse:text-sm ${lead ? 'text-text-secondary' : 'text-text-primary'}`} />}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" onClick={() => onOpen()} aria-label={`Open ${issue.key}, ${issue.title}, in ${issue.spaceName}`} className={`${LINK} text-xs pointer-coarse:text-[13px] text-text-secondary`}>
              <span className="truncate">{issue.kind === 'question' ? `${issue.key} · ${issue.title}` : issue.key}</span>
            </button>
            {issue.kind === 'review' && <Results issue={issue} onOpen={onOpen} />}
          </div>
          {issue.kind === 'review' && isOwnWork(issue, me) && <p className="text-xs text-text-secondary">This is your own work: the history will say that you approved it.</p>}
          {isGone && (
            <div role="alert" className="flex flex-col gap-1 mt-2 text-field pointer-coarse:text-sm">
              <p className="font-semibold text-text-primary">It no longer waits for you. This was not sent:</p>
              <p className="whitespace-pre-wrap break-words text-text-secondary">{draft}</p>
            </div>
          )}
          {!isGone && mayAnswer(issue, me) && (
            <div data-answer className="flex flex-col gap-2 mt-2">
              {issue.kind === 'review'
                ? <ReviewAnswer issue={issue} askedId={askedId} onGive={onGive} onOpen={() => onOpen()} />
                : <QuestionAnswer issue={issue} askedId={askedId} onGive={onGive} />}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
