/**
 * Whom an issue waits for, at the top of its detail, with the answer for whoever may give it: a
 * review is approved or sent back with what has to change, and a question is answered, each one on
 * its own when there are several. So may be what waits for a process, though nobody has to. What was
 * sent back to an agent says so, with a way to free it for others.
 */

import { useId, useRef } from 'react';
import type { IssueWait } from '@/types';
import * as api from '@/api/client';
import { AnswerForm } from '@/components/board/AnswerForm';
import { AnswerOptions } from '@/components/board/AnswerOptions';
import { ReviewActions, useReviewAnswer } from '@/components/board/ReviewActions';
import { Button } from '@/components/shared/Button';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { useAuthStore } from '@/stores/useAuthStore';
import { useNoStrayTaps } from '@/hooks/useNoStrayTaps';
import { useNow } from '@/hooks/useNow';
import { useSend } from '@/hooks/useSend';
import { useReviewNotes } from '@/stores/useReviewNotes';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { countNotes, notesText, type SentNotes } from '@/utils/reviewNotes';
import { fixerOf, isOwnWork, isYours, mayAnswer, openQuestions, sideName, waitBoxTone, waitLead, waitLeadTone } from '@/utils/waits';

interface WaitPanelProps {
  wait: IssueWait;
  spaceId: string;
  taskId: string;
  /** Once it is answered or freed. */
  onChanged: () => void;
  /** Its review is answered somewhere else on the page, which has the notes too. */
  answeredBeside?: boolean;
  /** The notes its issue has already. */
  sentNotes?: SentNotes[];
}

const When = ({ since }: { since: string }) => {
  const now = useNow(60_000);
  return <time dateTime={since} title={formatTimestamp(since)} className="ml-auto flex-shrink-0 text-xs">{formatRelativeTime(since, now)}</time>;
};

/** That whoever is looking answers in the name of someone else. */
function ForSomeoneElse({ wait }: { wait: IssueWait }) {
  const me = useAuthStore((s) => s.status?.user);
  if (!wait.member || isYours(wait, me)) return null;
  return <span className="min-w-0 text-xs break-words">You can answer for {wait.member.name}: you are an admin.</span>;
}

interface ToAnswerProps extends WaitPanelProps {
  /** Apart from the others, and since when. */
  isOneOfSeveral: boolean;
  /** Says for whom it is: not all are for the same. */
  namesWhom: boolean;
}

/** What was asked, or what has to finish, and its answer to give. */
function ToAnswer({ wait, isOneOfSeveral, namesWhom, ...panel }: ToAnswerProps) {
  const me = useAuthStore((s) => s.status?.user);
  const { busy, send } = useSend(panel.onChanged);
  const textId = useId();
  const answer = (text: string) => void send(() => api.answerWait(panel.spaceId, panel.taskId, { text, questionId: wait.questionId }), 'Answered');
  return (
    <div className={`flex flex-col gap-3 ${isOneOfSeveral ? 'mt-1 pt-3.5 border-t border-current/15' : ''}`} data-testid="to-answer">
      <div className="flex flex-col gap-1">
        {isOneOfSeveral && (
          <p className="flex items-baseline gap-3 text-xs">
            {namesWhom && <span className="min-w-0 break-words font-semibold">{isYours(wait, me) ? 'For you' : `For ${wait.member!.name}`}</span>}
            <When since={wait.since} />
          </p>
        )}
        {wait.text && <div id={textId}><MarkdownViewer content={wait.text} variant="comment" /></div>}
      </div>
      {mayAnswer(wait, me) && (
        <>
          {wait.options && <AnswerOptions options={wait.options} busy={busy} onPick={answer} describedBy={textId} />}
          <AnswerForm label={wait.options ? 'Or write another answer' : 'Your answer'} action="Answer" busy={busy} describedBy={isOneOfSeveral ? textId : undefined} onSend={answer}>
            <ForSomeoneElse wait={wait} />
          </AnswerForm>
        </>
      )}
    </div>
  );
}

/** What whoever is looking wrote of what it made, as it would be sent. */
function NotesToSend({ taskId, sent }: { taskId: string; sent?: SentNotes[] }) {
  const notes = useReviewNotes(taskId);
  if (notes.length === 0) return null;
  return (
    <div className="flex flex-col gap-1" data-testid="notes-to-send">
      <p className="text-xs font-semibold">Your {countNotes(notes.length)}, not sent yet</p>
      <MarkdownViewer content={notesText(notes, sent)} variant="comment" />
    </div>
  );
}

/** What the agent asked, and what it was told, when it was one thing or several. */
function Answered({ wait }: { wait: IssueWait }) {
  const answers = wait.questions && wait.questions.length > 1
    ? wait.questions.map(({ id, text, answer }) => ({ id, question: text, text: answer?.text ?? null }))
    : [{ id: wait.questionId, question: wait.question, text: wait.text }];
  return (
    <div className="flex flex-col gap-3">
      {answers.map(({ id, question, text }) => (
        <div key={id ?? wait.kind}>
          {question && <blockquote className="my-1 pl-3 border-l-2 border-border"><MarkdownViewer content={question} variant="comment" /></blockquote>}
          {text && <MarkdownViewer content={text} variant="comment" />}
        </div>
      ))}
    </div>
  );
}

export function WaitPanel(props: WaitPanelProps) {
  const { wait, spaceId, taskId, onChanged, answeredBeside = false, sentNotes } = props;
  const me = useAuthStore((s) => s.status?.user);
  const { busy, send } = useSend(onChanged);
  const answer = useReviewAnswer();
  const leadId = useId();
  const boxRef = useRef<HTMLElement>(null);
  const yours = isYours(wait, me);
  const fixer = fixerOf(wait);
  // Those of whoever is looking go first.
  const questions = openQuestions(wait);
  const theirs = questions.filter((question) => isYours(question, me));
  const toAnswer = wait.kind === 'process' ? [wait] : [...theirs, ...questions.filter((question) => !theirs.includes(question))];

  // One answered, the next takes its place under the finger.
  const onClickCapture = useNoStrayTaps(toAnswer.map(({ questionId }) => questionId).join());

  // With more to answer, the next is a Tab away from here: not from the top of the issue.
  const onAnswered = () => {
    onChanged();
    if (toAnswer.length > 1) boxRef.current?.focus({ preventScroll: true });
  };

  return (
    <section ref={boxRef} onClickCapture={onClickCapture} tabIndex={-1} aria-labelledby={leadId} data-testid="wait-panel" className={`flex flex-col gap-3 outline-none rounded-[14px] px-4 py-3.5 ${waitBoxTone(yours)}`}>
      <div className="flex flex-col gap-1">
        <p className="flex items-baseline gap-3 text-[13.5px] leading-[1.4]">
          <b id={leadId} className={`font-bold min-w-0 break-words ${waitLeadTone(yours)}`}>{waitLead(wait, me)}</b>
          {toAnswer.length < 2 && <When since={wait.since} />}
        </p>
        {toAnswer.length === 0 && <Answered wait={wait} />}
        {wait.kind === 'review' && <p className="text-xs break-words">{isOwnWork(wait, me) ? 'This is your own work: the history will say that you approved it.' : `Done by ${sideName(wait.from)}`}</p>}
        {fixer && <p className="text-xs break-words">{fixer.isGone ? `${fixer.name} has no agent token left: any agent can take it.` : `Only ${fixer.name} can take it, until someone releases it.`}</p>}
      </div>

      {toAnswer.map((one) => <ToAnswer key={one.questionId ?? wait.kind} {...props} wait={one} onChanged={onAnswered} isOneOfSeveral={toAnswer.length > 1} namesWhom={theirs.length < questions.length} />)}

      {wait.kind === 'review' && mayAnswer(wait, me) && !answeredBeside && (
        <>
          <NotesToSend taskId={taskId} sent={sentNotes} />
          <ReviewActions state={answer} wait={wait} spaceId={spaceId} taskId={taskId} sent={sentNotes} onChanged={onChanged}><ForSomeoneElse wait={wait} /></ReviewActions>
        </>
      )}

      {fixer && !fixer.isGone && me?.role !== 'viewer' && (
        <Button variant="outlined" className="self-start max-sm:touch-hit" disabled={busy} onClick={() => void send(() => api.releaseClaim(spaceId, taskId), 'Released: any agent can take it')}>Release</Button>
      )}
    </section>
  );
}
