/**
 * «For you»: what waits for whoever is signed in, in every space, one at a time. Across a phone, and a dialog
 * on a computer. Answered, or left for later, the next one takes its place. It gives way to the result or the
 * issue opened from it, and is there again, where it was, when that closes.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ForYouCard } from '@/components/forYou/ForYouCard';
import { BAR_BUTTON, BAR_BUTTON_QUIET, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';
import { Button } from '@/components/shared/Button';
import { Modal, useModalClose } from '@/components/shared/Modal';
import { useNoStrayTaps } from '@/hooks/useNoStrayTaps';
import { useAppStore } from '@/stores/useAppStore';
import { isCovered, useForYou, usePlace, waitKey } from '@/stores/useForYou';
import { useWaitingStore } from '@/stores/useWaitingStore';

const TITLE_ID = 'for-you-title';

/** Under this, an answer is sent before anyone wonders. */
const SLOW_MS = 400;

/** Whether an answer is taking long enough to say so. */
function useIsSlow(): boolean {
  const isSending = useForYou((s) => s.isSending);
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (!isSending) return;
    const timer = setTimeout(() => setIsSlow(true), SLOW_MS);
    return () => { clearTimeout(timer); setIsSlow(false); };
  }, [isSending]);
  return isSlow;
}

/** «You settled 3, and left one for later.» */
function tally(settled: number, later: number): string {
  const [done, left] = [settled, later].map((n) => (n === 1 ? 'one' : n));
  if (later === 0) return `You settled ${done}.`;
  return settled === 0 ? `You left ${left} for later.` : `You settled ${done}, and left ${left} for later.`;
}

/** Nothing else to decide, or only what was left for later. */
function TheEnd() {
  const settled = useForYou((s) => s.settled.length);
  const later = useForYou((s) => s.later.length);
  const unlisted = useWaitingStore((s) => s.total - s.issues.length);
  const { goBack } = useForYou.getState();
  const close = useModalClose();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { requestAnimationFrame(() => headingRef.current?.focus()); }, []);

  const isEmpty = settled === 0 && later === 0;
  return (
    <div data-testid="for-you-end" className="m-auto flex flex-col items-center gap-2.5 max-w-[36ch] text-center">
      <span className="grid place-items-center w-13 h-13 mb-1 rounded-full bg-success-container text-success" aria-hidden="true">
        <span className="material-symbols-outlined text-[28px] leading-none">check</span>
      </span>
      <h3 ref={headingRef} tabIndex={-1} className="text-xl font-bold tracking-[-0.01em] text-text-primary outline-none">{isEmpty ? 'Nothing waits for you' : 'That’s all for now'}</h3>
      <p className="text-sm text-text-secondary">
        {isEmpty ? 'Work to review and questions from your team show up here.' : tally(settled, later)}
        {unlisted > 0 && ` ${unlisted} more wait behind those: settle some to get to them.`}
      </p>
      <div className="flex flex-wrap justify-center gap-2 mt-3">
        {later > 0 && <Button variant="outlined" className="max-sm:touch-hit pointer-coarse:touch-hit" onClick={() => goBack('all')}>Go back to {later === 1 ? 'it' : 'them'}</Button>}
        <Button variant="primary" className="max-sm:touch-hit pointer-coarse:touch-hit" onClick={close}>Done</Button>
      </div>
    </div>
  );
}

function ForYouContent() {
  const current = useForYou((s) => s.current);
  const said = useForYou((s) => s.said);
  const lastLeft = useForYou((s) => s.later.at(-1));
  const back = useWaitingStore((s) => s.issues.find((issue) => waitKey(issue) === lastLeft));
  const isSending = useForYou((s) => s.isSending);
  const { goBack } = useForYou.getState();
  const { at, of } = usePlace();
  const isSlow = useIsSlow();
  const backLabel = `Back to ${back?.key}, left for later`;
  const close = useModalClose();
  const shown = current ? waitKey(current) : '';
  const onClickCapture = useNoStrayTaps(shown);
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { bodyRef.current?.scrollTo?.({ top: 0 }); }, [shown]);

  return (
    <div onClickCapture={onClickCapture} data-testid="for-you" className="flex flex-col flex-1 min-h-0 bg-background rounded-modal max-sm:rounded-none">
      <header className="flex items-center gap-2 pl-5 pr-3 pt-3.5">
        <h2 id={TITLE_ID} className="text-[22px] font-bold tracking-[-0.02em] text-text-primary">For you</h2>
        {current && <p className="ml-auto mr-0.5 text-sm font-semibold text-text-secondary tabular-nums" data-testid="for-you-place">{isSlow ? 'Sending…' : `${at} of ${of}`}</p>}
        <span role="status" className="sr-only">{isSlow && 'Sending…'}</span>
        {current && back && (
          <button type="button" disabled={isSending} onClick={() => goBack('last')} aria-label={backLabel} title={backLabel} className={`${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_QUIET}`}>
            <span className={BAR_ICON} aria-hidden="true">arrow_back</span>
          </button>
        )}
        <button type="button" onClick={close} aria-label="Close" className={`${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_QUIET} ${current ? '' : 'ml-auto'}`}>
          <span className={BAR_ICON} aria-hidden="true">close</span>
        </button>
      </header>
      {current && (
        // What the words above say.
        <progress value={at} max={of} aria-hidden="true" className="block w-[calc(100%-2.5rem)] mx-5 mt-2 mb-1.5 h-1 appearance-none overflow-hidden rounded-full bg-surface-variant [&::-webkit-progress-bar]:bg-surface-variant [&::-webkit-progress-value]:bg-primary [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-primary" />
      )}
      <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col px-4 pt-2.5 pb-4">
        {/* There before it says anything, or a screen reader would not say it. */}
        <p role="status" className="empty:sr-only">
          {said && (
            <span className={`flex items-center gap-2 mb-3 px-3 py-2 rounded-note text-sm font-semibold ${said.isDone ? 'bg-success-container text-success' : 'bg-surface-variant text-text-secondary'}`}>
              <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">{said.isDone ? 'check' : 'info'}</span>
              <span className="min-w-0 break-words">{said.text}</span>
            </span>
          )}
        </p>
        {current ? <ForYouCard key={shown} issue={current} /> : <TheEnd />}
      </div>
    </div>
  );
}

export function ForYou() {
  const isOpen = useForYou((s) => s.isOpen);
  const isUnderAnother = useAppStore(isCovered);
  return (
    <Modal open={isOpen && !isUnderAnother} onClose={useForYou.getState().close} labelId={TITLE_ID} fullOnPhone className="sm:h-[min(38rem,86dvh)]">
      <ForYouContent />
    </Modal>
  );
}
