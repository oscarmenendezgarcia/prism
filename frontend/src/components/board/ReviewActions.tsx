/**
 * The answer to a review: the work is approved, with one press, or sent back with what has to change.
 * That is the notes someone took on what it made, when there are any, and otherwise what they write here.
 * Approving with notes not sent asks first: they would go nowhere.
 */

import { useEffect, useId, useRef, useState } from 'react';
import type { WaitAnswer } from '@/api/client';
import { ANSWER_MAX, AnswerForm } from '@/components/board/AnswerForm';
import { Button } from '@/components/shared/Button';
import { useSend } from '@/hooks/useSend';
import { answerReview, useReviewNotes } from '@/stores/useReviewNotes';
import { countNotes, notesText, notesWouldBeLost, type SentNotes } from '@/utils/reviewNotes';
import { sideName } from '@/utils/waits';
import type { IssueWait } from '@/types';

/** Between what is written and the notes that go with it. */
const BETWEEN = '\n\n';

/** How far the answer has got, for whoever shows it: it outlives being shown somewhere else, as when a phone is turned. */
export function useReviewAnswer() {
  const [step, setStep] = useState<'choose' | 'send-back' | 'approve'>('choose');
  const [draft, setDraft] = useState('');
  return { step, setStep, draft, setDraft };
}

interface ReviewActionsProps {
  /** Of useReviewAnswer. */
  state: ReturnType<typeof useReviewAnswer>;
  wait: IssueWait;
  spaceId: string;
  taskId: string;
  /** Once it is answered. */
  onChanged: () => void;
  /** How many things the issue made, where only one is on screen: all are approved. */
  results?: number;
  /** The notes its issue has already, which those that go with this one are numbered after. */
  sent?: SentNotes[];
  /** Across the whole of a narrow bar. */
  wide?: boolean;
  /** Beside the buttons. */
  children?: React.ReactNode;
}

export function ReviewActions({ state: { step, setStep, draft, setDraft }, wait, spaceId, taskId, onChanged, results = 1, sent, wide = false, children }: ReviewActionsProps) {
  const { busy, send } = useSend(onChanged);
  const notes = useReviewNotes(taskId);
  const approveRef = useRef<HTMLButtonElement>(null);
  const sendBackRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (step === 'approve') cancelRef.current?.focus(); }, [step]);

  const hasNotes = notes.length > 0;
  // With the last note gone, there is nothing left to ask, nor to ask again with the next.
  useEffect(() => { if (step === 'approve' && !hasNotes) setStep('choose'); }, [step, hasNotes, setStep]);
  const [tooLongId, warningId] = [useId(), useId()];

  const answer = (given: WaitAnswer, done: string) => void send(() => answerReview(spaceId, taskId, given, notes), done);
  const approve = () => answer({ approved: true }, 'Approved');
  const sendBack = (text: string) => answer({ approved: false, text }, `Sent back to ${sideName(wait.from)}`);
  const backTo = (button: typeof approveRef) => {
    setStep('choose');
    requestAnimationFrame(() => button.current?.focus());
  };

  const width = wide ? 'flex-auto' : '';
  const approveWord = ['Approve', 'Approve', 'Approve both'][results] ?? `Approve all ${results}`;

  const said = notesText(notes, sent);
  const withNotes = hasNotes ? ` with ${countNotes(notes.length)}` : '';

  if (step === 'send-back') {
    return (
      // Notes taken with this open go with it.
      <AnswerForm label="What has to change" action={`Send back${withNotes}`} autoFocus draft={draft} onDraft={setDraft} busy={busy} onCancel={() => backTo(sendBackRef)} max={hasNotes ? Math.max(ANSWER_MAX - said.length - BETWEEN.length, 0) : undefined} onSend={(text) => sendBack(hasNotes ? `${text}${BETWEEN}${said}` : text)}>
        {children}
      </AnswerForm>
    );
  }
  if (step === 'approve' && hasNotes) {
    return (
      <div role="group" aria-label={`${approveWord}?`} data-escape-local className="flex flex-col gap-2.5 w-full" onKeyDown={(e) => { if (e.key === 'Escape') backTo(approveRef); }}>
        <p id={warningId} className="text-[13px] leading-[1.4]">{notesWouldBeLost(notes.length)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button ref={cancelRef} aria-describedby={warningId} type="button" variant="outlined" className={`max-sm:touch-hit pointer-coarse:touch-hit ${width}`} disabled={busy} onClick={() => backTo(approveRef)}>Cancel</Button>
          <Button type="button" variant="primary" className={`max-sm:touch-hit pointer-coarse:touch-hit ${width}`} disabled={busy} onClick={approve}>Approve anyway</Button>
        </div>
      </div>
    );
  }
  const isTooLong = said.length > ANSWER_MAX;
  return (
    <div className="flex flex-wrap items-center gap-2 w-full">
      {/* There before it says anything, or a screen reader would not say it. */}
      <p id={tooLongId} role="status" className="w-full text-[13px] leading-[1.4] empty:sr-only">{isTooLong && `Your notes are ${said.length - ANSWER_MAX} characters too long to send together. Shorten one of them.`}</p>
      <Button ref={approveRef} type="button" variant={hasNotes ? 'outlined' : 'primary'} className={`max-sm:touch-hit pointer-coarse:touch-hit ${width}`} disabled={busy} onClick={() => { if (hasNotes) setStep('approve'); else approve(); }}>{approveWord}</Button>
      <Button ref={sendBackRef} type="button" variant={hasNotes ? 'primary' : 'outlined'} className={`max-sm:touch-hit pointer-coarse:touch-hit ${width}`} disabled={busy || isTooLong} aria-describedby={isTooLong ? tooLongId : undefined} onClick={() => { if (hasNotes) sendBack(said); else setStep('send-back'); }}>
        {hasNotes ? `Send back${withNotes}` : 'Send back…'}
      </Button>
      {children}
    </div>
  );
}
