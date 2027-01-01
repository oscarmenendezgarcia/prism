/**
 * Whether nobody has touched anything for a while, for controls that get out of the way: `wake`
 * brings them back. They stay while `on` is false, and while `held` says that they are in use.
 *
 * `firstTouch` goes on what is under them. A finger cannot see where it lands while they are out of
 * sight: its first touch brings them back, and does nothing else.
 */

import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

const IDLE_MS = 2400;

export function useIdle(on: boolean, held: () => boolean) {
  const [idle, setIdle] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const onlyWakes = useRef(false);
  const isHeld = useRef(held);
  isHeld.current = held;

  const wake = useCallback(() => {
    setIdle(false);
    window.clearInterval(timer.current);
    // Again and again, and not once: whoever holds them may let go without touching anything else.
    if (on) timer.current = window.setInterval(() => setIdle(!isHeld.current()), IDLE_MS);
  }, [on]);

  useEffect(() => {
    wake();
    return () => window.clearInterval(timer.current);
  }, [wake]);

  const firstTouch = {
    onPointerDownCapture: (e: PointerEvent) => {
      onlyWakes.current = idle && e.pointerType !== 'mouse';
      // Or the mouse that a browser makes up after a touch would move the slider that has just come back.
      if (onlyWakes.current) e.preventDefault();
    },
    onClickCapture: (e: MouseEvent) => {
      // With no pointer it comes from the keyboard or a screen reader, which know what they press.
      if (!onlyWakes.current || e.detail === 0) return;
      onlyWakes.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };

  return { idle, wake, firstTouch };
}
