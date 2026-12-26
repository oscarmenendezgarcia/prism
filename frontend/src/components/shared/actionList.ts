import { useRef } from 'react';

/** A small action written as text (Revoke, Done), with a finger's zone. Its colour goes apart. */
export const TEXT_ACTION =
  'max-sm:touch-hit pointer-coarse:touch-hit text-xs font-medium hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm';
/** Done, in the box of what is shown once: its zone grows upwards, because Copy is right below. */
export const DONE_ACTION = `${TEXT_ACTION} touch-hit-up text-primary`;

/** A list whose rows have those actions. */
export const ACTION_LIST =
  'flex flex-col divide-y divide-border/40 border-y border-border/40 focus:outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-surface focus-visible:rounded-sm';

/**
 * Where the focus goes when the button that had it goes: Done with its box, or Revoke with its row. To the list
 * and not to the next row: a second Enter would revoke that one too. Give it `tabIndex={-1}` and a name.
 */
export function useListFocus() {
  const listRef = useRef<HTMLUListElement>(null);
  // Without a jump: on a phone the list may be out of sight.
  const focusList = () => listRef.current?.focus({ preventScroll: true });
  return { listRef, focusList };
}
