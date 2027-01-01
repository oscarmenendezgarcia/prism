/**
 * Keeps someone where they are in a list that changes on its own. The rows they are looking at stay
 * put when others come in or go above them (Safari has no scroll anchoring). The row that has the
 * keyboard keeps it when it goes to another group, where React makes it anew, and stays in sight.
 * When that row is deleted, the list takes the keyboard, if it can (`tabIndex={-1}`).
 */

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { scrollerOf } from '@/utils/scroller';

interface Place {
  /** The row that has the keyboard, and whether it could be seen. */
  focused: { id: string; inSight: boolean } | null;
  scroller: HTMLElement | null;
  /** The rows from the first one in sight on, and where each was. */
  rows: Array<{ el: HTMLElement; top: number }>;
}

function placeIn(root: HTMLElement): Place {
  const scroller = scrollerOf(root);
  const box = scroller?.getBoundingClientRect();
  const { activeElement } = document;
  const row = root.contains(activeElement) ? activeElement?.closest<HTMLElement>('[data-id]') : null;
  const at = row?.getBoundingClientRect();
  const focused = row?.dataset.id && at
    ? { id: row.dataset.id, inSight: !box || (at.bottom > box.top && at.top < box.bottom) }
    : null;
  // At its beginning, what comes in above is to be seen.
  if (!box || scroller?.scrollTop === 0) return { focused, scroller, rows: [] };
  const rows = [...root.querySelectorAll<HTMLElement>('[data-id]')]
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.height > 0 && rect.bottom > box.top)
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
    // The same rows: the place is of a render that React left half done.
    if (committed.current === order) return;
    committed.current = order;
    if (!place) return;
    const { focused, scroller, rows } = place;
    const still = rows.find(({ el }) => el.isConnected);
    if (scroller && still) scroller.scrollTop += still.el.getBoundingClientRect().top - still.top;
    if (!focused) return;
    // A row may be there twice, for a wide screen and for a phone: the hidden one does not take the keyboard.
    const controls = rootRef.current?.querySelectorAll<HTMLElement>(`[data-id="${CSS.escape(focused.id)}"] button`) ?? [];
    for (const control of [...controls, rootRef.current]) {
      if (document.activeElement === document.body) control?.focus({ preventScroll: true });
    }
    if (focused.inSight) controls.forEach((control) => control.scrollIntoView({ block: 'nearest' }));
  });
}
