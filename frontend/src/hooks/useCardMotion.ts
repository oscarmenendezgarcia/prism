/**
 * Makes the cards of the board, and the rows of a document's issues, travel instead of jumping.
 * Each says which it is and where: `data-id` and `data-column`.
 *
 * Each card's position is read just before React applies a new board and
 * compared with where it ends up. A card that changed column flies on a copy
 * above the page, since columns clip what leaves them; its neighbours slide
 * into place; a card that is new fades in. Only what is on screen animates, so
 * the cost does not grow with the board.
 */

import { useLayoutEffect, useMemo, useRef, useState, type DragEvent, type RefObject } from 'react';
import { useDragStore } from '@/stores/useDragStore';
import { scrollerOf } from '@/utils/scroller';
import { duration, ease, prefersReducedMotion } from '@/utils/motion';

/** The board changes at once on a drop. If it did not, the card landed where it was. */
const DROP_TTL_MS = 300;
const CARD_SELECTOR = '[data-id][data-column]';

interface Seen {
  rect: DOMRect;
  column: string | null;
}

let grab: { x: number; y: number } | null = null;
let drop: { taskId: string; left: number; top: number; at: number } | null = null;

/** The cards of each column, in order. */
type Cards = Record<string, ReadonlyArray<{ id: string }>>;
/** The copies on their way, by card: of one place, since the board may show the same card behind. */
type Flying = Map<string, HTMLElement>;

/** Which cards there are, and where: changes when one comes, goes or moves. */
export const orderOf = (cards: Cards): string =>
  Object.entries(cards).map(([column, list]) => `${column}:${list.map((t) => t.id).join(',')}`).join(';');

/** Where the pointer holds the card, so that it lands from where it was let go. */
export function noteDragStart(e: DragEvent) {
  const rect = e.currentTarget.getBoundingClientRect();
  grab = { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

export function noteDrop(taskId: string, e: DragEvent) {
  drop = grab && { taskId, left: e.clientX - grab.x, top: e.clientY - grab.y, at: Date.now() };
  grab = null;
}

function measure(root: HTMLElement): Map<string, Seen> {
  const seen = new Map<string, Seen>();
  root.querySelectorAll<HTMLElement>(CARD_SELECTOR).forEach((el) => {
    if (el.dataset.id) seen.set(el.dataset.id, { rect: el.getBoundingClientRect(), column: el.dataset.column ?? null });
  });
  return seen;
}

function onScreen(rect: DOMRect): boolean {
  return rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
}

/**
 * What can be seen of a card's column: the box that scrolls it, the list on the phone and the
 * board from sm on, less the column's name, which stays at the top of the board and hides what
 * passes under it.
 */
function clipOf(el: HTMLElement): { top: number; bottom: number } | undefined {
  const box = (scrollerOf(el) ?? el.closest('[role="list"]'))?.getBoundingClientRect();
  if (!box) return undefined;
  const name = el.closest('section')?.querySelector('[data-testid="column-header"]')?.getBoundingClientRect();
  return { top: name?.height ? Math.max(box.top, name.bottom) : box.top, bottom: box.bottom };
}

function shownInList(el: HTMLElement, rect: DOMRect): boolean {
  const list = clipOf(el);
  return !list || (rect.bottom > list.top && rect.top < list.bottom);
}

function fly(el: HTMLElement, id: string, from: { left: number; top: number }, to: DOMRect, flying: Flying) {
  // Where the column ends: a card that lands below the fold leaves towards it, and fades.
  const listBottom = clipOf(el)?.bottom ?? Infinity;
  const top = Math.min(to.top, listBottom - to.height);
  const copy = el.cloneNode(true) as HTMLElement;
  copy.removeAttribute('data-testid');
  copy.removeAttribute('data-id');
  copy.removeAttribute('tabindex');
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  Object.assign(copy.style, {
    position: 'fixed', left: `${to.left}px`, top: `${top}px`, width: `${to.width}px`, height: `${to.height}px`,
    margin: '0', zIndex: '90', pointerEvents: 'none', transition: 'none', boxShadow: 'var(--shadow-md)',
  });
  // Above the page, or above the layer it is in.
  (el.closest('[role="dialog"]') ?? document.body).append(copy);
  flying.set(id, copy);

  // Let go of, it lands: it starts at once from the pointer and settles (ease-out).
  const options = { duration: duration('--duration-slow'), easing: ease('--ease-out') };
  const landsHidden = top !== to.top;
  // A done card is dimmed: it must not brighten for the trip.
  const opacity = Number(getComputedStyle(el).opacity) || 1;
  copy.animate(
    [
      { transform: `translate(${from.left - to.left}px, ${from.top - top}px)`, opacity },
      { transform: 'none', opacity: landsHidden ? 0 : opacity },
    ],
    options,
  ).finished.catch(() => {}).finally(() => {
    copy.remove();
    if (flying.get(id) === copy) flying.delete(id);
  });
  el.animate([{ opacity: 0 }, { opacity: 0 }], options);
}

function animate(root: HTMLElement, before: Map<string, Seen> | null, flying: Flying) {
  const origin = drop && Date.now() - drop.at < DROP_TTL_MS ? drop : null;
  root.querySelectorAll<HTMLElement>(CARD_SELECTOR).forEach((el) => {
    const id = el.dataset.id;
    if (!id) return;
    const rect = el.getBoundingClientRect();
    if (!onScreen(rect)) return;
    const was = before?.get(id);
    if (!was) {
      if (shownInList(el, rect)) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration('--duration-base'), easing: ease('--ease-out') });
      return;
    }
    if (origin?.taskId === id) {
      fly(el, id, origin, rect, flying);
      return;
    }
    const inFlight = flying.get(id);
    if (was.column !== (el.dataset.column ?? null)) {
      if (!was.rect.width) return;
      fly(el, id, inFlight?.getBoundingClientRect() ?? was.rect, rect, flying);
      inFlight?.remove();
      return;
    }
    const dx = was.rect.left - rect.left;
    const dy = was.rect.top - rect.top;
    if ((Math.abs(dx) < 1 && Math.abs(dy) < 1) || !was.rect.width) return;
    // A neighbour making room travels on screen: it speeds up and slows down (ease-in-out).
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: duration('--duration-slow'), easing: ease('--ease-in-out') });
  });
  if (origin) drop = null;
}

function canAnimate(root: HTMLElement): boolean {
  return typeof root.animate === 'function'
    && !prefersReducedMotion()
    && useDragStore.getState().draggedTaskId === null;
}

/**
 * @param scope What the board is showing. When it changes the cards are other
 *              cards: they fade in together and nothing travels.
 */
export function useCardMotion(rootRef: RefObject<HTMLElement | null>, tasks: Cards, scope: string) {
  const order = useMemo(() => orderOf(tasks), [tasks]);
  const committed = useRef<{ order: string; scope: string } | null>(null);
  const before = useRef<Map<string, Seen> | null>(null);
  const [flying] = useState<Flying>(() => new Map());

  // During render: this is the last moment the old board is still on the screen.
  if (committed.current && committed.current.order !== order && !before.current && rootRef.current) {
    before.current = measure(rootRef.current);
  }

  useLayoutEffect(() => {
    const previous = committed.current;
    const seen = before.current;
    before.current = null;
    committed.current = { order, scope };
    const root = rootRef.current;
    if (!root || !canAnimate(root)) return;
    if (previous?.order === order && previous.scope === scope) return;
    animate(root, previous?.scope === scope ? seen : null, flying);
  }, [order, scope, rootRef, flying]);
}
