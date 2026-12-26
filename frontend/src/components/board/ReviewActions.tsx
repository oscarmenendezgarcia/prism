/**
 * The answer to a review: the work is approved, with one press, or sent back with what has to change.
 * That is the notes someone took on its videos, when there are any, and otherwise what they write here.
 * Approving with notes not sent asks first: they would go nowhere.
 */

import { useEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { ANSWER_MAX, AnswerForm } from '@/components/board/AnswerForm';
import { Button } from '@/components/shared/Button';
import { useSend } from '@/hooks/useSend';
import { dropNotes, useReviewNotes } from '@/stores/useReviewNotes';
import { countNotes, notesText, notesWouldBeLost } from '@/utils/reviewNotes';
import { sideName } from '@/utils/waits';
import type { IssueWait } from '@/types';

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
  /** How much is approved, when it is more than what is on screen: «both». */
  scope?: string;
  /** Across the whole of a narrow bar. */
  wide?: boolean;
  /** Beside the buttons. */
  children?: React.ReactNode;
}

export function ReviewActions({ state: { step, setStep, draft, setDraft }, wait, spaceId, taskId, onChanged, scope = '', wide = false, children }: ReviewActionsProps) {
  const { busy, send } = useSend(onChanged);
  const notes = useReviewNotes(taskId);
  const approveRef = useRef<HTMLButtonElement>(null);
  const sendBackRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (step === 'approve') cancelRef.current?.focus(); }, [step]);

  const answer = (given: api.WaitAnswer, done: string) => void send(async () => {
    await api.answerWait(spaceId, taskId, given);
    dropNotes(taskId, notes);
  }, done);
  const approve = () => answer({ approved: true }, 'Approved');
  const sendBack = (text: string) => answer({ approved: false, text }, `Sent back to ${sideName(wait.from)}`);
  const backTo = (button: typeof approveRef) => {
    setStep('choose');
    requestAnimationFrame(() => button.current?.focus());
  };

  const width = wide ? 'flex-auto' : '';
  const approveWord = `Approve${scope && ` ${scope}`}`;

  if (step === 'send-back') {
    return (
      <AnswerForm label="What has to change" action="Send back" autoFocus draft={draft} onDraft={setDraft} busy={busy} onCancel={() => backTo(sendBackRef)} onSend={sendBack}>
        {children}
      </AnswerForm>
    );
  }
  // Without notes left, there is nothing to ask.
  if (step === 'approve' && notes.length > 0) {
    return (
      <div role="group" aria-label={`${approveWord}?`} data-escape-local className="flex flex-col gap-2.5 w-full" onKeyDown={(e) => { if (e.key === 'Escape') backTo(approveRef); }}>
        <p className="text-[13px] leading-[1.4]">{notesWouldBeLost(notes.length)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button ref={cancelRef} type="button" variant="outlined" className={`max-sm:touch-hit ${width}`} disabled={busy} onClick={() => backTo(approveRef)}>Cancel</Button>
          <Button type="button" variant="primary" className={`max-sm:touch-hit ${width}`} disabled={busy} onClick={approve}>Approve anyway</Button>
        </div>
      </div>
    );
  }
  const hasNotes = notes.length > 0;
  const said = notesText(notes);
  const isTooLong = said.length > ANSWER_MAX;
  return (
    <div className="flex flex-wrap items-center gap-2 w-full">
      {isTooLong && <p role="status" className="w-full text-[13px] leading-[1.4]">Your notes are {said.length - ANSWER_MAX} characters too long to send together. Shorten one of them.</p>}
      <Button ref={approveRef} type="button" variant={hasNotes ? 'outlined' : 'primary'} className={`max-sm:touch-hit ${width}`} disabled={busy} onClick={() => { if (hasNotes) setStep('approve'); else approve(); }}>{approveWord}</Button>
      <Button ref={sendBackRef} type="button" variant={hasNotes ? 'primary' : 'outlined'} className={`max-sm:touch-hit ${width}`} disabled={busy || isTooLong} onClick={() => { if (hasNotes) sendBack(said); else setStep('send-back'); }}>
        {hasNotes ? `Send back with ${countNotes(notes.length)}` : 'Send back…'}
      </Button>
      {children}
    </div>
  );
}
