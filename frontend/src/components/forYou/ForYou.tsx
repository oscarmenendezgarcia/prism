/**
 * «For you»: what waits for whoever is signed in, in every space, one at a time. Across a phone, and a dialog
 * on a computer. Answered, or left for later, the next one takes its place. It gives way to the result or the
 * issue opened from it, and is there again, where it was, when that closes.
 */

import { useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { ForYouCard } from '@/components/forYou/ForYouCard';
import { BAR_BUTTON, BAR_BUTTON_QUIET, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';
import { Button } from '@/components/shared/Button';
import { Modal, useModalClose } from '@/components/shared/Modal';
import { useAppStore } from '@/stores/useAppStore';
import { useForYou, usePlace, waitKey } from '@/stores/useForYou';

const TITLE_ID = 'for-you-title';

/** For how long a press is still the second of a double tap on what was there before. */
const DOUBLE_TAP_MS = 350;

/** Presses that were meant for the one before do nothing. Those of the keyboard have no detail. */
function useNoStrayTaps(shown: string) {
  const since = useRef(0);
  useLayoutEffect(() => { since.current = performance.now(); }, [shown]);
  return (e: MouseEvent) => {
    if (e.detail === 0 || performance.now() - since.current > DOUBLE_TAP_MS) return;
    e.preventDefault();
    e.stopPropagation();
  };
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
  const hasLater = useForYou((s) => s.later.length > 0);
  const { goBack } = useForYou.getState();
  const { at, of } = usePlace();
  const close = useModalClose();
  const shown = current ? waitKey(current) : '';
  const onClickCapture = useNoStrayTaps(shown);
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { bodyRef.current?.scrollTo?.({ top: 0 }); }, [shown]);

  return (
    <div onClickCapture={onClickCapture} data-testid="for-you" className="flex flex-col flex-1 min-h-0 bg-background rounded-modal max-sm:rounded-none">
      <header className="flex items-center gap-1 pl-5 pr-3 pt-3.5">
        <h2 id={TITLE_ID} className="text-[22px] font-bold tracking-[-0.02em] text-text-primary">For you</h2>
        {current && <p className="ml-auto mr-1.5 text-sm font-semibold text-text-secondary tabular-nums" data-testid="for-you-place">{at} of {of}</p>}
        {current && hasLater && (
          <button type="button" onClick={() => goBack('last')} aria-label="Back to the one before" title="Back to the one before" className={`${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_QUIET}`}>
            <span className={BAR_ICON} aria-hidden="true">undo</span>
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
  const isCovered = useAppStore((s) => s.artifactPage !== null || s.detailTask !== null);
  return (
    <Modal open={isOpen && !isCovered} onClose={useForYou.getState().close} labelId={TITLE_ID} fullOnPhone className="sm:h-[min(38rem,86dvh)]">
      <ForYouContent />
    </Modal>
  );
}
