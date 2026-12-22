/**
 * The box that scrolls an element up and down, itself included: on the phone a column's list,
 * from `sm` on the whole board. Null when nothing does (and in jsdom, which has no stylesheet).
 */
export function scrollerOf(el: Element | null | undefined): HTMLElement | null {
  for (let node = el instanceof HTMLElement ? el : null; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return null;
}
