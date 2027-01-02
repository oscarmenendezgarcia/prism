/** jsdom lays nothing out: every piece of text that is not hidden takes the same line of the window. */

/** The boxes that hold it, which cut nothing. */
const WINDOW = { x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 };
const LINE = { x: 10, y: 10, left: 10, top: 10, right: 110, bottom: 30, width: 100, height: 20 };

const isHidden = (range: Range): boolean => {
  for (let el = range.startContainer.parentElement; el; el = el.parentElement) {
    if (el.ownerDocument.defaultView!.getComputedStyle(el).display === 'none') return true;
  }
  return false;
};

export function layOut(window: Pick<typeof globalThis, 'Range' | 'Element'>): void {
  window.Range.prototype.getClientRects = function rects() { return (isHidden(this) ? [] : [LINE]) as unknown as DOMRectList; };
  window.Range.prototype.getBoundingClientRect = () => LINE as DOMRect;
  window.Element.prototype.getBoundingClientRect = () => WINDOW as DOMRect;
  window.Element.prototype.scrollBy = () => {};
}

/** Chooses some words as whoever drags over them, or holds the handles of a phone. */
export function choose(root: Node, from: string, to = from): void {
  const document = root.ownerDocument!;
  const walker = document.createTreeWalker(root, 4);
  const range = document.createRange();
  let isOpen = false;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const start = node.data.indexOf(from);
    if (!isOpen && start < 0) continue;
    if (!isOpen) range.setStart(node, start);
    const end = node.data.indexOf(to, isOpen ? 0 : start);
    isOpen = true;
    if (end < 0) continue;
    range.setEnd(node, end + to.length);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    return;
  }
  throw new Error(`It does not say ${from} … ${to}`);
}
