/**
 * The bell of the header: how much waits for you, in every space. It opens «For you», which goes through it
 * one at a time.
 */

import { useEffect, useRef } from 'react';
import { ForYou } from '@/components/forYou/ForYou';
import { BAR_BUTTON, BAR_BUTTON_FILLED, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';
import { useForYou } from '@/stores/useForYou';
import { useWaitingStore } from '@/stores/useWaitingStore';

/** The most the badge has room for. */
const BADGE_MAX = 99;

export function ForYouButton() {
  const total = useWaitingStore((s) => s.total);
  const isOpen = useForYou((s) => s.isOpen);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Something may have been opened from it and closed since the press: the focus comes back here all the same.
  useEffect(() => (isOpen ? () => { requestAnimationFrame(() => buttonRef.current?.focus()); } : undefined), [isOpen]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={useForYou.getState().open}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={total > 0 ? `For you · ${total}` : 'For you'}
        title="For you"
        data-testid="for-you-button"
        className={`relative ${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_FILLED} ${total > 0 ? 'text-text-primary' : 'text-text-secondary'}`}
      >
        <span className={BAR_ICON} aria-hidden="true">notifications</span>
        {total > 0 && (
          // On the corner of the circle, off the bell; more digits grow inwards, away from the account.
          <span
            data-testid="for-you-badge"
            className="absolute -top-1 -right-1 min-w-4 h-4 px-0.5 rounded-full bg-primary text-on-primary ring-2 ring-background text-[10px] font-bold leading-4 text-center tabular-nums"
          >
            {total > BADGE_MAX ? `${BADGE_MAX}+` : total}
          </span>
        )}
      </button>
      <ForYou />
    </>
  );
}
