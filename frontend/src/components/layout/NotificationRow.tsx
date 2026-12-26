/**
 * One of the notifications: what waits, which opens its issue, and under it what can be done without
 * opening it, with a button that opens it too: nothing in the row says that it does. Approving asks
 * first, and the question comes where the finger is, so that neither a stray tap nor a double one
 * approves anything.
 */

import { useEffect, useId, useRef, useState } from 'react';
import type { User, WaitingIssue } from '@/types';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import { answerReview, useReviewNotes } from '@/stores/useReviewNotes';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { notesWouldBeLost } from '@/utils/reviewNotes';
import { isOwnWork, mayAnswer, sideName, waitLead, waitPreview } from '@/utils/waits';

/** What the agent reads as the answer, when it was given where Prism does not see it. */
const ANSWERED_IN_CHAT = 'Already answered in your chat. If you do not have the answer there, ask again.';

type Me = User | null | undefined;

/** Who wants what of you, or which agent of yours has something waiting. */
function askedBy(issue: WaitingIssue, me: Me): string {
  switch (issue.kind) {
    case 'review': return `${sideName(issue.from)} asks for your review`;
    case 'question': return `${sideName(issue.from)} asks`;
    default: {
      const agent = issue.member?.agent;
      if (!agent) return waitLead(issue, me);
      return agent.turn === 'gone' ? `${agent.name} has no agent token left` : `${agent.name} has not picked it up`;
    }
  }
}

interface NotificationRowProps {
  issue: WaitingIssue;
  me: Me;
  now: number;
  onOpen: () => void;
  /** It was answered here, or it could not be: the list may have changed. */
  onSettled: () => Promise<void>;
}

export function NotificationRow({ issue, me, now, onOpen, onSettled }: NotificationRowProps) {
  const showToast = useAppStore((s) => s.showToast);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const notes = useReviewNotes(issue.id);
  const [saysId, askedId] = [useId(), useId()];
  const cancelRef = useRef<HTMLButtonElement>(null);
  const approveRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (asking) cancelRef.current?.focus(); }, [asking]);

  const says = waitPreview(issue, me);
  const isReview = issue.kind === 'review';
  const openWord = isReview ? 'Open' : 'Answer';

  const send = async (answer: api.WaitAnswer, done: string) => {
    setBusy(true);
    try {
      if (isReview) await answerReview(issue.spaceId, issue.id, answer, notes);
      else await api.answerWait(issue.spaceId, issue.id, answer);
      showToast(done, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'It could not be done', 'error');
      setAsking(false);
    }
    await onSettled();
    setBusy(false);
  };

  const stopAsking = () => {
    setAsking(false);
    requestAnimationFrame(() => approveRef.current?.focus());
  };

  return (
    <li className="flex flex-col">
      <button
        type="button"
        onClick={onOpen}
        data-testid="notification"
        className="flex flex-col gap-0.5 w-full max-sm:min-h-touch px-2.5 py-2 rounded-xl text-left hover:bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary press"
      >
        <span className="flex items-baseline gap-2 w-full text-xs text-text-secondary">
          <span className="font-semibold text-warning-on min-w-0 break-words">{askedBy(issue, me)}</span>
          <time dateTime={issue.since} className="ml-auto flex-shrink-0">{formatRelativeTime(issue.since, now)}</time>
        </span>
        <span className="text-[13.5px] font-semibold leading-[1.35] text-text-primary line-clamp-2 break-words">{issue.title}</span>
        {says && <span id={saysId} className="text-xs leading-[1.4] text-text-secondary line-clamp-2 break-words">{says}</span>}
        <span className="w-full truncate text-xs text-text-tertiary tabular-nums">{issue.key} · {issue.spaceName}</span>
      </button>

      {mayAnswer(issue, me) && (
        <div className="px-2.5 pt-1.5 pb-4">
          {!asking ? (
            <div className="flex gap-2">
              {isReview
                ? <Button ref={approveRef} variant="outlined" size="sm" className="pointer-coarse:touch-hit" aria-label={`Approve ${issue.key}`} onClick={() => setAsking(true)}>Approve</Button>
                : <Button variant="outlined" size="sm" className="pointer-coarse:touch-hit" disabled={busy} aria-label={`Already answered: ${issue.key}`} aria-describedby={saysId} onClick={() => void send({ text: ANSWERED_IN_CHAT, questionId: issue.questionId }, `${issue.key}: its agent will look for your answer in the chat`)}>Already answered</Button>}
              <Button variant="ghost" size="sm" className="pointer-coarse:touch-hit" aria-label={`${openWord} ${issue.key}`} aria-describedby={isReview ? undefined : saysId} onClick={onOpen}>{openWord}</Button>
            </div>
          ) : (
            <div
              role="group"
              aria-label={`Approve ${issue.key}?`}
              className="flex flex-col gap-2"
              // The first Escape is for the question, not for the list.
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); stopAsking(); } }}
            >
              <p id={askedId} className="text-xs leading-[1.4] text-text-primary">{isOwnWork(issue, me) ? 'Approve your own work? It will be done.' : `Approve the work of ${sideName(issue.from)}? It will be done.`}{notes.length > 0 && ` ${notesWouldBeLost(notes.length)}`}</p>
              <div className="flex gap-2">
                <Button ref={cancelRef} aria-describedby={askedId} variant="outlined" size="sm" className="pointer-coarse:touch-hit" disabled={busy} onClick={stopAsking}>Cancel</Button>
                <Button variant="primary" size="sm" className="pointer-coarse:touch-hit" disabled={busy} onClick={() => void send({ approved: true }, `${issue.key} approved`)}>Approve</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
