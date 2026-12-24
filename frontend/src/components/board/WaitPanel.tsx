/**
 * Whom an issue waits for, at the top of its detail, with the answer for whoever may give it: a
 * review is approved or sent back with what has to change, and a question is answered. So may be
 * what waits for a process, though nobody has to.
 */

import { useId, useRef, useState } from 'react';
import type { IssueWait } from '@/types';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { NOTE_FIELD } from '@/components/shared/fieldClasses';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useWaitingStore } from '@/stores/useWaitingStore';
import { useNow } from '@/hooks/useNow';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { isYours, mayAnswer, waitBoxTone, waitLead, waitLeadTone } from '@/utils/waits';

const TEXT_MAX = 5000;

interface WaitPanelProps {
  wait: IssueWait;
  spaceId: string;
  taskId: string;
  /** Once it is answered. */
  onAnswered: () => void;
}

export function WaitPanel({ wait, spaceId, taskId, onAnswered }: WaitPanelProps) {
  const me = useAuthStore((s) => s.status?.user);
  const showToast = useAppStore((s) => s.showToast);
  const now = useNow(60_000);
  const [sendingBack, setSendingBack] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const sendBackRef = useRef<HTMLButtonElement>(null);
  const fieldId = useId();
  const leadId = useId();
  const yours = isYours(wait, me);
  const isReview = wait.kind === 'review';
  const writing = sendingBack || !isReview;

  const answer = async (approved: boolean | undefined, done: string) => {
    // Off while it is sent, the control pressed loses the focus.
    const pressed = document.activeElement;
    setBusy(true);
    try {
      await api.answerWait(spaceId, taskId, { approved, ...(writing && { text: text.trim() }) });
      showToast(done, 'success');
      void useWaitingStore.getState().refresh();
      onAnswered();
    } catch (err) {
      // Only now: once answered there is nothing to press again.
      setBusy(false);
      showToast(err instanceof Error ? err.message : 'It could not be answered', 'error');
      requestAnimationFrame(() => { if (pressed instanceof HTMLElement) pressed.focus(); });
    }
  };

  const stopSendingBack = () => {
    setSendingBack(false);
    requestAnimationFrame(() => sendBackRef.current?.focus());
  };

  return (
    <section aria-labelledby={leadId} data-testid="wait-panel" className={`flex flex-col gap-3 rounded-[14px] px-4 py-3.5 ${waitBoxTone(yours)}`}>
      <div className="flex flex-col gap-1">
        <p className="flex items-baseline gap-3 text-[13.5px] leading-[1.4]">
          <b id={leadId} className={`font-bold min-w-0 break-words ${waitLeadTone(yours)}`}>{waitLead(wait, me)}</b>
          <time dateTime={wait.since} title={formatTimestamp(wait.since)} className="ml-auto flex-shrink-0 text-xs">{formatRelativeTime(wait.since, now)}</time>
        </p>
        {wait.text && <MarkdownViewer content={wait.text} variant="comment" />}
        {isReview && <p className="text-xs break-words">{wait.from.id === me?.id ? 'This is your own work: the history will say that you approved it.' : `Done by ${wait.from.name}`}</p>}
      </div>

      {mayAnswer(wait, me) && (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void answer(isReview ? false : undefined, isReview ? `Sent back to ${wait.from.name}` : 'Answered'); }}>
          {writing && (
            <label htmlFor={fieldId} className="flex flex-col gap-1.5 text-xs font-semibold">
              {isReview ? 'What has to change' : 'Your answer'}
              <textarea
                id={fieldId}
                autoFocus={sendingBack}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape') return;
                  if (sendingBack) stopSendingBack(); else e.currentTarget.blur();
                }}
                data-escape-local
                rows={3}
                maxLength={TEXT_MAX}
                className={`w-full font-normal ${NOTE_FIELD}`}
              />
            </label>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {writing ? (
              <>
                <Button type="submit" variant="primary" className="max-sm:touch-hit" disabled={busy || !text.trim()}>{isReview ? 'Send back' : 'Answer'}</Button>
                {sendingBack && <Button type="button" variant="ghost" className="max-sm:touch-hit" disabled={busy} onClick={stopSendingBack}>Cancel</Button>}
              </>
            ) : (
              <>
                <Button type="button" variant="primary" className="max-sm:touch-hit" disabled={busy} onClick={() => void answer(true, 'Approved')}>Approve</Button>
                <Button ref={sendBackRef} type="button" variant="outlined" className="max-sm:touch-hit" disabled={busy} onClick={() => setSendingBack(true)}>Send back…</Button>
              </>
            )}
            {!yours && wait.member && <span className="min-w-0 text-xs break-words">You can answer for {wait.member.name}: you are an admin.</span>}
          </div>
        </form>
      )}
    </section>
  );
}
