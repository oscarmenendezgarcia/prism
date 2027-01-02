import { useLayoutEffect, useRef, type MouseEvent } from 'react';

/** For how long a press may still be the second of a double tap on what was there before. */
const DOUBLE_TAP_MS = 350;

/**
 * For what gives way to something else in the same place once it is pressed, such as one question to the
 * next: a press meant for the one before does nothing. Those of the keyboard have no detail, and always count.
 *
 * @param shown - What is there now.
 * @returns For the `onClickCapture` of what holds it, and its `onMouseDownCapture` where the press would take the keyboard.
 */
export function useNoStrayTaps(shown: string) {
  const since = useRef(0);
  useLayoutEffect(() => { since.current = performance.now(); }, [shown]);
  return (e: MouseEvent) => {
    if (e.detail === 0 || performance.now() - since.current > DOUBLE_TAP_MS) return;
    e.preventDefault();
    e.stopPropagation();
  };
}
