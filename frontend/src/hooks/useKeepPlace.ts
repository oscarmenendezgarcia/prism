/**
 * Keeps someone where they are in a list that changes on its own. The rows they are looking at stay
 * put when others come in or go above them (Safari has no scroll anchoring). The row that has the
 * keyboard keeps it when it goes to another group, where React makes it anew, and stays in sight.
 */

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { scrollerOf } from '@/utils/scroller';

interface Place {
  /** The row that has the keyboard. */
  focused: string | null;
  scroller: HTMLElement | null;
  /** The rows from the first one in sight on, and where each was. */
  rows: Array<{ el: HTMLElement; top: number }>;
}

function placeIn(root: HTMLElement): Place {
  const active = document.activeElement;
  const focused = active && root.contains(active) ? active.closest<HTMLElement>('[data-id]')?.dataset.id ?? null : null;
  const scroller = scrollerOf(root);
  // At its beginning, what comes in above is to be seen.
  if (!scroller || scroller.scrollTop === 0) return { focused, scroller: null, rows: [] };
  const edge = scroller.getBoundingClientRect().top;
  const rows = [...root.querySelectorAll<HTMLElement>('[data-id]')]
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.height > 0 && rect.bottom > edge)
    .map(({ el, rect }) => ({ el, top: rect.top }));
  return { focused, scroller, rows };
}

/** @param order The rows, as they come: their place is only at stake when this changes. */
export function useKeepPlace(rootRef: RefObject<HTMLElement | null>, order: string) {
  const committed = useRef(order);
  const before = useRef<Place | null>(null);

  // During render: this is the last moment the old list is still on the screen.
  if (committed.current !== order && !before.current && rootRef.current) before.current = placeIn(rootRef.current);

  useLayoutEffect(() => {
    const place = before.current;
    before.current = null;
    committed.current = order;
    if (!place) return;
    const still = place.rows.find(({ el }) => el.isConnected);
    if (still) place.scroller!.scrollTop += still.el.getBoundingClientRect().top - still.top;
    if (place.focused && document.activeElement === document.body) {
      const control = rootRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(place.focused)}"] button`);
      control?.focus({ preventScroll: true });
      control?.scrollIntoView({ block: 'nearest' });
    }
  }, [order, rootRef]);
}
