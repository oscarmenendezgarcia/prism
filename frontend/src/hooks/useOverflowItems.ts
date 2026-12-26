/**
 * useOverflowItems — which items of a row fit in it, and which go to its "more" button.
 *
 * It takes two renders. While `measuring`, the caller renders every item, hidden, and the button;
 * a layout effect reads the row as it is and settles the split, and the caller renders only what
 * fits. Both happen before the browser paints, so measuring again never flashes: it is done
 * whenever a width may have changed, and never worked out from the widths of another time.
 */

import { useCallback, useLayoutEffect, useRef, useState } from 'react';

export interface OverflowOptions {
  /** The item that is always visible, even if it alone does not fit. */
  activeId?: string;
  /** Items that take the room before the others, in the order of the list. */
  pinnedIds?: string[];
  /** Changes with whatever changes the width of an item, besides its id, being active or pinned. */
  measureKey?: unknown;
}

export interface OverflowResult<T> {
  /** The element the items are in: as wide as the room they have beside the button. */
  rowRef: (el: HTMLElement | null) => void;
  setItemRef: (id: string) => (el: HTMLElement | null) => void;
  /** The button, which comes right after the row. */
  moreRef: React.RefObject<HTMLButtonElement | null>;
  visible: T[];
  overflow: T[];
  /** Every item and the button are to be rendered, the items hidden. */
  measuring: boolean;
}

interface Room {
  /** With the button beside the items, and without it. */
  withMore: number;
  whole: number;
  gap: number;
}

function roomOf(row: HTMLElement, more: HTMLElement | null): Room {
  const { left, right } = row.getBoundingClientRect();
  return {
    withMore: right - left,
    whole: (more?.getBoundingClientRect().right ?? right) - left,
    gap: parseFloat(getComputedStyle(row).columnGap) || 0,
  };
}

/**
 * The ids that fit. All of them, if they do without the button. If not, beside it: the active one;
 * then the pinned ones, in order, up to the first that does not fit; then the others, likewise.
 */
function idsThatFit(ids: string[], widths: Map<string, number>, { withMore, whole, gap }: Room, activeId: string | undefined, pinnedIds: string[]): string[] {
  const spaceOf = (id: string) => (widths.get(id) ?? 0) + gap;
  // The first item has no gap before it.
  if (ids.reduce((sum, id) => sum + spaceOf(id), -gap) <= whole) return ids;

  const shown = ids.filter((id) => id === activeId);
  let used = shown.reduce((sum, id) => sum + spaceOf(id), -gap);
  const others = ids.filter((id) => id !== activeId);
  for (const group of [others.filter((id) => pinnedIds.includes(id)), others.filter((id) => !pinnedIds.includes(id))]) {
    for (const id of group) {
      if (used + spaceOf(id) > withMore) break;
      used += spaceOf(id);
      shown.push(id);
    }
  }
  return shown;
}

const NONE: string[] = [];

export function useOverflowItems<T extends { id: string }>(
  items: T[],
  { activeId, pinnedIds = NONE, measureKey }: OverflowOptions = {},
): OverflowResult<T> {
  // State, so that attaching it renders again and measures.
  const [row, setRow] = useState<HTMLElement | null>(null);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const itemEls = useRef(new Map<string, HTMLElement>());

  /** What fitted, and for what it was worked out: for anything else, it has to be measured. */
  const [settled, setSettled] = useState<{ key: string; ids: ReadonlySet<string> } | null>(null);
  const key = JSON.stringify([items.map((i) => i.id), activeId, pinnedIds, measureKey]);
  const measuring = items.length > 0 && settled?.key !== key;

  // After every render, as any of them may have started measuring.
  useLayoutEffect(() => {
    if (!measuring || !row) return;
    const ids = items.map((i) => i.id);
    const widths = new Map(ids.map((id) => [id, itemEls.current.get(id)?.getBoundingClientRect().width ?? 0]));
    setSettled({ key, ids: new Set(idsThatFit(ids, widths, roomOf(row, moreRef.current), activeId, pinnedIds)) });
  });

  // The row changes with the window and with what is beside it; the items, with the fonts, which
  // may load later. An observer also calls on starting, when nothing has changed yet.
  useLayoutEffect(() => {
    if (!row || measuring) return undefined;
    const widthOf = (el: HTMLElement) => el.getBoundingClientRect().width;
    const seen = [row, ...itemEls.current.values()].map((el) => ({ el, width: widthOf(el) }));
    const observer = new ResizeObserver(() => {
      if (seen.some(({ el, width }) => widthOf(el) !== width)) setSettled(null);
    });
    seen.forEach(({ el }) => observer.observe(el));
    return () => observer.disconnect();
  }, [row, measuring, settled]);

  const setItemRef = useCallback((id: string) => (el: HTMLElement | null) => {
    if (el) itemEls.current.set(id, el);
    else itemEls.current.delete(id);
  }, []);

  const fits = (item: T) => settled?.ids.has(item.id) ?? false;
  return {
    rowRef: setRow,
    setItemRef,
    moreRef,
    visible: measuring ? items : items.filter(fits),
    overflow: measuring ? items.filter((i) => i.id !== activeId) : items.filter((i) => !fits(i)),
    measuring,
  };
}
