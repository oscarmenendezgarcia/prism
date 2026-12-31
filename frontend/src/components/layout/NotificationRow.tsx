/**
 * One of what waits for you: a line with who asks and what, and open, all it says, with its answer to give
 * there. A question is answered with one of the answers its agent proposes, or by writing one; work is
 * approved, or sent back with what has to change. Given, it is a line again, with a way to take it back
 * until it is sent. What asks for no answer, such as an agent that did not go on, only opens its issue.
 */

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { listArtifacts, type WaitAnswer } from '@/api/client';
import { ANSWER_MAX } from '@/components/board/AnswerForm';
import { AnswerOptions } from '@/components/board/AnswerOptions';
import { Button } from '@/components/shared/Button';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { HarnessMark } from '@/components/shared/WorkerChip';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNoStrayTaps } from '@/hooks/useNoStrayTaps';
import { usePolled } from '@/hooks/usePolled';
import { useAnswers, type Failure, type GivenAnswer } from '@/stores/useAnswers';
import { useReviewNotes } from '@/stores/useReviewNotes';
import type { User, WaitingIssue, WaitSide } from '@/types';
import { getGradient, getInitial } from '@/utils/avatar';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { plainText } from '@/utils/plainText';
import { notesWouldBeLost, type VideoNote } from '@/utils/reviewNotes';
import { keepFieldFocus } from '@/utils/touch';
import { isLate, isOwnWork, mayAnswer, sideName, waitKey, waitLead } from '@/utils/waits';

type Me = User | null | undefined;

/** The longest first paragraph of a question that reads as its title: over it, all of it is text. */
const LEAD_MAX = 160;

/** What is quoted of an answer: a line has no room for more. */
const QUOTE_MAX = 60;
const quote = (text: string) => `“${text.length > QUOTE_MAX ? `${text.slice(0, QUOTE_MAX)}…` : text}”`;

/** A small button, which a finger gets a little larger. */
export const ACTION = 'pointer-coarse:h-control pointer-coarse:px-4 pointer-coarse:text-[13px] pointer-coarse:touch-hit';
/** Its zone grows away from the text over it, and under what comes next: text there is `relative`. */
const LINK = 'inline-flex items-center gap-1.5 min-w-0 max-w-full pointer-coarse:touch-hit pointer-coarse:touch-hit-down rounded-xs hover:text-text-primary hover:underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary press';
const ANSWER = 'flex flex-col gap-2 mt-2';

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

/** What is written for one, kept until it is sent, and whether its field takes the place of the buttons. */
function useWriting(issue: WaitingIssue) {
  const text = useAnswers((s) => s.drafts[waitKey(issue)]?.text ?? '');
  // Asked for, the field takes the focus; with something written from before, it is only there.
  const [field, setField] = useState<'asked' | 'kept' | null>(text ? 'kept' : null);
  const askRef = useRef<HTMLButtonElement>(null);
  return {
    text,
    onChange: (written: string) => useAnswers.getState().keepDraft(issue, written),
    field,
    askRef,
    ask: () => setField('asked'),
    stop: () => {
      setField(null);
      requestAnimationFrame(() => askRef.current?.focus());
    },
    onClickCapture: useNoStrayTaps(String(field)),
  };
}

interface WritingProps {
  label: string;
  /** The word of the button that sends it. */
  action: string;
  text: string;
  onChange: (text: string) => void;
  onSend: (text: string) => void;
  /** Shows Cancel, which Escape does too. Without it, Escape leaves the field. */
  onCancel?: () => void;
  autoFocus: boolean;
  /** The id of what is answered. */
  describedBy: string;
}

/** A field as tall as what is written in it, and under it its buttons, where those that opened it were. */
function Writing({ label, action, text, onChange, onSend, onCancel, autoFocus, describedBy }: WritingProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // On a phone, Enter is the only way to a new line.
  const entersToSend = useMediaQuery('(pointer: fine)');
  useLayoutEffect(() => {
    const field = ref.current!;
    field.style.height = '0';
    field.style.height = `${field.scrollHeight}px`;
    if (document.activeElement === field) field.scrollIntoView?.({ block: 'nearest' });
  }, [text]);

  const answer = text.trim();
  const send = () => { if (answer) onSend(answer); };
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <label className="flex pointer-coarse:touch-hit" onMouseDown={keepFieldFocus}>
        <textarea
          ref={ref}
          rows={1}
          value={text}
          placeholder={label}
          aria-label={label}
          aria-describedby={describedBy}
          autoFocus={autoFocus}
          maxLength={ANSWER_MAX}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && entersToSend && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
            if (e.key !== 'Escape') return;
            // The first Escape is for the field, not for the list.
            e.stopPropagation();
            if (onCancel) onCancel(); else e.currentTarget.blur();
          }}
          // In sight over the keyboard, with its buttons.
          className="w-full min-h-control max-h-33 scroll-mt-3.5 scroll-mb-15 px-3.5 py-2 rounded-doc bg-transparent shadow-[inset_0_0_0_1px_var(--color-border)] focus:shadow-[inset_0_0_0_2px_var(--color-primary)] text-field leading-5 text-text-primary placeholder:text-text-secondary resize-none outline-none transition-ui"
        />
      </label>
      <div className="flex gap-2">
        {/* Off while there is nothing to send, and still read: it says what the field is for. */}
        <Button type="submit" variant="tonal" size="sm" className={`${ACTION} disabled:opacity-100 disabled:text-text-tertiary`} disabled={!answer}>{action}</Button>
        {onCancel && <Button type="button" variant="ghost" size="sm" className={`${ACTION} text-text-secondary`} onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}

function QuestionAnswer({ issue: { options, questionId }, issue, askedId, onGive }: AnswerProps) {
  const { text, onChange, field, askRef, ask, stop, onClickCapture } = useWriting(issue);
  const give = (answer: string) => onGive({ text: answer, questionId }, `Sending ${quote(answer)}`);
  return (
    <div data-answer className={ANSWER} onClickCapture={onClickCapture}>
      {options && !field ? (
        <AnswerOptions options={options} onPick={give} describedBy={askedId}>
          <Button ref={askRef} variant="ghost" size="sm" className={`${ACTION} text-text-secondary`} onClick={ask}>Other…</Button>
        </AnswerOptions>
      ) : (
        <Writing label="Your answer" action="Send" text={text} onChange={onChange} onSend={give} onCancel={options && stop} autoFocus={field === 'asked'} describedBy={askedId} />
      )}
    </div>
  );
}

function ReviewAnswer({ issue, askedId, onGive, onOpen }: AnswerProps & { onOpen: () => void }) {
  const { text, onChange, field, askRef, ask, stop, onClickCapture } = useWriting(issue);
  const notes = useReviewNotes(issue.id);
  const hasNotes = notes.length > 0;
  return (
    <div data-answer className={ANSWER} onClickCapture={onClickCapture}>
      {hasNotes && <p className="relative text-xs text-text-primary">{notesWouldBeLost(notes.length)}</p>}
      {field && !hasNotes ? (
        <Writing label="What has to change" action="Send back" text={text} onChange={onChange} onSend={(why) => onGive({ approved: false, text: why }, 'Sending back')} onCancel={stop} autoFocus={field === 'asked'} describedBy={askedId} />
      ) : (
        <div className="flex gap-2">
          <Button variant="tonal" size="sm" className={ACTION} aria-label={`Approve ${issue.key}`} onClick={() => onGive({ approved: true }, 'Approving', notes)}>Approve</Button>
          {/* Notes are sent back from the issue, which shows them. */}
          <Button ref={askRef} variant="ghost" size="sm" className={`${ACTION} text-text-secondary`} aria-label={`Send back ${issue.key}`} onClick={hasNotes ? onOpen : ask}>Send back…</Button>
        </div>
      )}
    </div>
  );
}

/** It was settled while its answer was being written, or on its way: `why` says what is known. */
function NoLongerWaits({ issue, why }: { issue: WaitingIssue; why: string }) {
  const written = useAnswers((s) => s.drafts[waitKey(issue)]?.text);
  return (
    <div role="alert" className="flex flex-col items-start gap-1 mt-2 text-field pointer-coarse:text-sm">
      <p className="font-semibold text-text-primary">{why}. You had written:</p>
      <p className="max-w-full whitespace-pre-wrap break-words text-text-secondary">{written}</p>
      <Button variant="outlined" size="sm" className={`${ACTION} mt-1`} onClick={() => useAnswers.getState().keepDraft(issue, '')}>Dismiss</Button>
    </div>
  );
}

interface NotificationRowProps {
  issue: WaitingIssue;
  me: Me;
  now: number;
  isOpen: boolean;
  /** Its answer, not sent yet. */
  given?: GivenAnswer;
  /** What came of its last answer, when it has to be given again. */
  failure?: Failure;
  /** It was settled, and something was written for it. */
  isGone: boolean;
  onToggle: () => void;
  onGive: AnswerProps['onGive'];
  onTakeBack: () => void;
  /** Opens its issue, or something the issue made. */
  onOpen: (artifactId?: string) => void;
}

export function NotificationRow({ issue, me, now, isOpen, given, failure, isGone, onToggle, onGive, onTakeBack, onOpen }: NotificationRowProps) {
  const rowRef = useRef<HTMLLIElement>(null);
  const askedId = useId();
  // All of it in sight, or at least its start.
  useLayoutEffect(() => {
    if (!isOpen) return;
    rowRef.current?.scrollIntoView?.({ block: 'nearest' });
    rowRef.current?.firstElementChild?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen]);

  const isReview = issue.kind === 'review';
  const { side, who, lead, rest } = wordsOf(issue, me);
  const line = lead || plainText(rest);
  const canAnswer = !isGone && mayAnswer(issue, me);
  const gone = failure === 'Not confirmed' ? 'Your answer may have arrived' : 'It no longer waits for you';
  const toRetry = canAnswer && failure;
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
          {!isOpen && (toRetry
            ? <span className="block truncate text-error">{failure}. Open it to try again</span>
            : <span className="block truncate text-text-secondary">{isGone ? gone : `${isReview ? 'To review: ' : ''}${line}`}</span>)}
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
            {isReview && <Results issue={issue} onOpen={onOpen} />}
          </div>
          {isReview && isOwnWork(issue, me) && <p className="relative text-xs text-text-secondary">This is your own work: the history will say that you approved it.</p>}
          {isGone && <NoLongerWaits issue={issue} why={gone} />}
          {toRetry && <p className="relative mt-1 text-xs pointer-coarse:text-[13px] text-error">{failure}. Try again</p>}
          {canAnswer && (isReview
            ? <ReviewAnswer issue={issue} askedId={askedId} onGive={onGive} onOpen={() => onOpen()} />
            : <QuestionAnswer issue={issue} askedId={askedId} onGive={onGive} />)}
        </div>
      )}
    </li>
  );
}
