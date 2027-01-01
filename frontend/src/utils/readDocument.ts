/**
 * What the notes need of a document on screen: which words are chosen, and where the words of each note are.
 * It is one and the same for a text, that Prism draws, and for an HTML page, that is alone in its frame. There
 * it goes as text, before the page (isolatedDocument.ts), so it uses nothing from outside itself.
 */

import type { Words } from '@/utils/places';

export interface Box { x: number; y: number; w: number; h: number }
/** Some words, and where they begin in the document: their turn among the notes. */
export interface Found { place: Words; turn: number }
export type Mark = Pick<Words, 'quote' | 'nth'> & { id: string; isDrawn: boolean };
export type Arrow = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

export interface Seen {
  /** The corner of the document in its window. All the boxes are from there. */
  corner: { x: number; y: number };
  /** One for each line that is in sight within the boxes that hold it; null for what it does not say any more. */
  boxes: Record<string, Box[] | null>;
  /** What is chosen now: where it is, as the boxes of a note, and whether there is room for a button under it. */
  picked: (Found & { boxes: Box[]; hasRoom: boolean }) | null;
  /** It is changing: what is said of it is no longer so, and the next is not known. */
  isChoosing: boolean;
}

export interface Told {
  onSeen: (seen: Seen) => void;
  /** Someone pressed the words of a note. */
  onPress: (id: string) => void;
  /** Where the arrows took it. */
  onStep: (found: Found) => void;
}

export interface Reader {
  mark: (marks: Mark[]) => void;
  show: (place: Words) => void;
  /** It stays in sight, also when the keyboard opens. */
  keep: (place: Words | null) => void;
  /** Up and down, another paragraph; left and right, where the words end, or begin. From null, the first in sight. */
  step: (place: Words | null, way: Arrow, atStart: boolean) => void;
  clear: () => void;
  stop: () => void;
}

export function readDocument({ root, scroller, onSeen, onPress, onStep }: Told & { root: Element; scroller: Element }): Reader {
  const LONGEST = 90;
  const LONGEST_HEADING = 60;
  const CUT = ' … ';
  const HEADINGS = 'h1, h2, h3, h4, h5, h6';
  const CONTROLS = 'a, button, input, select, textarea, summary, label';
  /** A press on a button of Prism takes the words away first. */
  const SETTLES = 250;
  const unseen = /[\p{C}\p{DI}]/u;

  /** As a note says it: nothing that is not seen, and neither curly quotes nor an ellipsis, that are of the note. Of a long one, how it begins and ends. */
  const said = (text: string, longest: number) => {
    const clean = (some: string) => some.replace(/\s+/g, ' ').replace(new RegExp(unseen, 'gu'), '').replace(/ +/g, ' ').trim();
    const all = clean(text).replace(/[“”]/g, '"').replace(/…/g, '...');
    if (all.length <= longest) return all;
    const head = clean(all.slice(0, longest * 0.6).replace(/\s+\S*$/, ''));
    // The end is the first like it after the beginning: if there is one before, it takes more words.
    const some = Math.ceil(longest * 0.3);
    let tail = '';
    for (let size = some; size <= longest; size += some) {
      tail = clean(all.slice(Math.max(head.length, all.length - size)).replace(/^\S*\s+/, ''));
      if (all.indexOf(tail, head.length) + tail.length >= all.length) break;
    }
    return head + CUT + tail;
  };

  // ── The words: one text, with where each character is and where each block begins ──
  // Numbers in a list each, and not a pair for each character: a page may have a million.
  interface AllWords { text: string; nodes: Text[]; nodeOf: number[]; offsets: number[]; blocks: number[] }
  let known: AllWords | null = null;
  const words = (): AllWords => {
    if (known) return known;
    const nodes: Text[] = [];
    const [nodeOf, offsets, blocks]: number[][] = [[], [], []];
    let text = '';
    const add = (some: string, offset: number, isWhole: boolean) => {
      for (let i = 0; i < some.length; i += 1) { nodeOf.push(nodes.length - 1); offsets.push(offset + (isWhole ? 0 : i)); }
      text += some;
    };
    let block: Element | null = null;
    let [gap, begins] = [false, false];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    const all = document.createRange();
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (node.nodeName === 'BR') gap = true;
      if (node.nodeType !== Node.TEXT_NODE) continue;
      all.selectNodeContents(node);
      if (all.getClientRects().length === 0 || getComputedStyle(node.parentElement!).visibility !== 'visible') continue;
      let within = node.parentElement!;
      while (within !== root && /^(inline|contents)$/.test(getComputedStyle(within).display)) within = within.parentElement!;
      if (within !== block) { block = within; [gap, begins] = [true, true]; }
      nodes.push(node);
      for (const { 0: char, index } of node.data.matchAll(/./gsu)) {
        if (/\s/.test(char)) { gap = true; continue; }
        if (unseen.test(char)) continue;
        if (gap && text) add(' ', index, true);
        if (begins) blocks.push(text.length);
        [gap, begins] = [false, false];
        if (char === '…') add('...', index, true);
        else add(/[“”]/.test(char) ? '"' : char, index, false);
      }
    }
    known = { text, nodes, nodeOf, offsets, blocks };
    return known;
  };
  /** Where a character is. */
  const whereIs = (i: number): [Text, number] => { const { nodes, nodeOf, offsets } = words(); return [nodes[nodeOf[i]], offsets[i]]; };
  type Span = [from: number, to: number];
  const blockAt = (i: number): Span => { const { text, blocks } = words(); return [blocks[i], i + 1 < blocks.length ? blocks[i + 1] - 1 : text.length]; };
  const rangeOf = ([from, to]: Span) => {
    const range = document.createRange();
    const [last, offset] = whereIs(to - 1);
    range.setStart(...whereIs(from));
    range.setEnd(last, offset + 1);
    return range;
  };

  // ── From a quote to where it is, and back ──
  const find = ({ quote, nth }: Pick<Words, 'quote' | 'nth'>): Span | null => {
    const { text } = words();
    const [head, tail = ''] = quote.split(CUT);
    if (!head) return null;
    let from = -1;
    for (let n = 0; n < nth; n += 1) {
      from = text.indexOf(head, from + 1);
      if (from < 0) return null;
    }
    const end = text.indexOf(tail, from + head.length);
    return end < 0 ? null : [from, end + tail.length];
  };
  const headingBefore = (from: number) => {
    const [start] = whereIs(from);
    return [...root.querySelectorAll(HEADINGS)].filter((h) => !h.contains(start) && h.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
  };
  /** A text says on what line of its file each piece begins. */
  const lineOf = (from: number): number | null => {
    const [node, i] = whereIs(from);
    const line = node.parentElement!.closest('[data-line]')?.getAttribute('data-line');
    return line ? Number(line) + node.data.slice(0, i).split('\n').length - 1 : null;
  };
  const foundAt = (span: Span): Found => {
    const { text } = words();
    const quote = said(text.slice(...span), LONGEST);
    const [head] = quote.split(CUT);
    let nth = 0;
    for (let i = text.indexOf(head); i >= 0 && i <= span[0]; i = text.indexOf(head, i + 1)) nth += 1;
    const heading = headingBefore(span[0]);
    return { turn: span[0], place: { kind: 'words', quote, nth, section: (heading && said(heading.textContent!, LONGEST_HEADING)) || null, line: lineOf(span[0]) } };
  };

  // ── Where it is drawn ──
  interface Sides { top: number; bottom: number; left: number; right: number }
  const sight = (el: Element): Sides => (el === document.documentElement ? { top: 0, left: 0, right: innerWidth, bottom: innerHeight } : el.getBoundingClientRect());
  /** The boxes within the document that cut what is in them, and may move it on their own. */
  const holdersOf = (node: Node): Element[] => {
    const holders: Element[] = [];
    for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
      const { overflowX, overflowY, display } = getComputedStyle(el);
      // What the body says is for the whole window, unless the page says its own.
      const isWindow = el === document.body && getComputedStyle(root).overflowY === 'visible';
      if ((overflowX !== 'visible' || overflowY !== 'visible') && display !== 'inline' && !isWindow) holders.push(el);
    }
    return holders;
  };
  const boxesOf = (span: Span): Box[] => {
    const { nodeOf } = words();
    const corner = root.getBoundingClientRect();
    const boxes: Box[] = [];
    // Node by node: of a whole paragraph, a range gives the box of the paragraph.
    for (let from = span[0], to = from; from < span[1]; from = to) {
      while (to < span[1] && nodeOf[to] === nodeOf[from]) to += 1;
      const views = holdersOf(whereIs(from)[0]).map(sight);
      for (const r of rangeOf([from, to]).getClientRects()) {
        const [left, top] = [Math.max(r.left, ...views.map((view) => view.left)), Math.max(r.top, ...views.map((view) => view.top))];
        const [w, h] = [Math.min(r.right, ...views.map((view) => view.right)) - left, Math.min(r.bottom, ...views.map((view) => view.bottom)) - top];
        if (w < 1 || h < 4) continue;
        const [x, y, last] = [left - corner.x, top - corner.y, boxes.at(-1)];
        const isSameLine = last && Math.min(last.y + last.h, y + h) - Math.max(last.y, y) > 0.6 * Math.min(last.h, h) && Math.abs(x - last.x - last.w) < h / 2;
        if (!isSameLine) { boxes.push({ x, y, w, h }); continue; }
        const [first, end] = [Math.min(last.y, y), Math.max(last.y + last.h, y + h)];
        Object.assign(last, { y: first, h: end - first, w: x + w - last.x });
      }
    }
    return boxes;
  };

  let marks: Mark[] = [];
  let boxes: Seen['boxes'] = {};
  let chosen: { span: Span; found: Found } | null = null;
  let isChoosing = false;
  let due = false;
  let last = '';
  const look = () => {
    due = false;
    const corner = root.getBoundingClientRect();
    boxes = Object.fromEntries(marks.map((mark) => { const span = find(mark); return [mark.id, span && boxesOf(span)]; }));
    // A page may have got shorter than what was chosen, until it is looked at again.
    const on = chosen && chosen.span[1] <= words().text.length ? boxesOf(chosen.span) : [];
    const end = on.at(-1);
    const picked = chosen && { ...chosen.found, boxes: on, hasRoom: end !== undefined && corner.y + end.y + end.h + 48 < sight(scroller).bottom };
    const seen: Seen = { corner: { x: corner.x, y: corner.y }, boxes, picked, isChoosing };
    const now = JSON.stringify(seen);
    // While it changes it is said each time: whoever listens does not wait for one that went silent.
    if (now !== last || isChoosing) { last = now; onSeen(seen); }
  };
  // Kept from before the page, that could call it without end, or never.
  const [nextFrame, later, forget] = [requestAnimationFrame.bind(window), setTimeout.bind(window), clearTimeout.bind(window)];
  const soon = () => { if (!due) { due = true; nextFrame(look); } };

  // ── What is chosen ──
  const chosenRange = () => {
    const selection = getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    return range && !range.collapsed && range.intersectsNode(root) ? range : null;
  };
  let settling = 0;
  const pick = () => {
    settling = 0;
    isChoosing = false;
    chosen = null;
    const range = chosenRange();
    if (range) {
      const { text } = words();
      const firstWhere = (is: (node: Text, offset: number) => boolean) => {
        let [low, high] = [0, text.length];
        while (low < high) { const middle = (low + high) >> 1; if (is(...whereIs(middle))) high = middle; else low = middle + 1; }
        return low;
      };
      let from = firstWhere((node, offset) => range.comparePoint(node, offset) >= 0);
      let to = firstWhere((node, offset) => range.comparePoint(node, offset + 1) > 0);
      if (text[from] === ' ') from += 1;
      if (text[to - 1] === ' ') to -= 1;
      if (from < to) chosen = { span: [from, to], found: foundAt([from, to]) };
    }
    soon();
  };
  /** With a mouse it is known when it ends: nothing comes up under a drag, nor late after it. */
  let isHeld = false;
  const follow = () => { forget(settling); settling = isHeld ? 0 : later(pick, SETTLES); };
  const choose = () => {
    // Said at once. With none left it goes on being so: a press on a button of Prism takes them away.
    if (isChoosing) soon();
    else if (chosenRange()) {
      isChoosing = true;
      // Whoever looks at others is not taken back to those of the note that is open.
      kept = null;
      look();
    }
    follow();
  };
  const hold = (e: Event) => {
    const { button, ctrlKey, target } = e as MouseEvent;
    // What Prism has over the document is no part of it: a press there keeps what is chosen.
    isHeld = button === 0 && !ctrlKey && (root.contains(target as Node) || !(target as Element).closest(CONTROLS));
    if (!isHeld) return;
    forget(settling);
    settling = 0;
    chosen = null;
    soon();
  };
  const letGo = (e: Event) => {
    // A scrollbar or a dragged piece may keep the end for itself: the next move says that it is over.
    if (!isHeld || (e.type === 'mousemove' && (e as MouseEvent).buttons & 1)) return;
    isHeld = false;
    forget(settling);
    // A press on what was chosen undoes it only after this.
    settling = later(pick);
  };

  let pressed: string | undefined;
  const press = (e: Event) => {
    const { clientX, clientY, isTrusted, target } = e as MouseEvent;
    if (!isTrusted || !getSelection()?.isCollapsed || (target as Element).closest(CONTROLS)) return;
    const corner = root.getBoundingClientRect();
    const [x, y] = [clientX - corner.x, clientY - corner.y];
    const isOn = (b: Box) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    // Of two that share some words, the shorter; and pressed again, the other.
    const on = marks.filter(({ id, isDrawn }) => isDrawn && boxes[id]?.some(isOn)).sort((a, b) => a.quote.length - b.quote.length).map(({ id }) => id);
    if (on.length === 0) return;
    pressed = on[(on.indexOf(pressed!) + 1) % on.length];
    onPress(pressed);
  };

  // ── What is asked ──
  /** @param isStill - At once. */
  const reveal = (place: Words, isStill = matchMedia('(prefers-reduced-motion: reduce)').matches) => {
    const span = find(place);
    // Of what is not there any more, its heading.
    const heading = span ? null : [...root.querySelectorAll(HEADINGS)].find((h) => said(h.textContent!, LONGEST_HEADING) === place.section);
    const on = span ? rangeOf(span) : heading;
    if (!on) return;
    // From the inside out: where the words are in the document depends on where its own boxes have them.
    for (const el of [...holdersOf(span ? whereIs(span[0])[0] : heading!), scroller]) {
      const [at, view, air] = [on.getBoundingClientRect(), sight(el), el === scroller ? 24 : 0];
      const isInSight = at.top >= view.top + air && at.bottom <= view.bottom - air;
      el.scrollBy({
        top: isInSight ? 0 : at.top - view.top - Math.max((view.bottom - view.top - at.height) / 2, 24),
        left: at.left >= view.left && at.left < view.right - 24 ? 0 : at.left - view.left - 24,
        behavior: isStill || el !== scroller ? 'instant' : 'smooth',
      });
    }
  };
  let kept: Words | null = null;
  const keep = (place: Words | null) => {
    const isMoved = kept !== null;
    kept = place;
    // Where it is taken is in sight already: it was chosen there, or the arrows have shown it.
    if (kept && !isMoved) reveal(kept);
  };
  const step: Reader['step'] = (place, way, atStart) => {
    const { text, blocks } = words();
    if (blocks.length === 0) return;
    const now = place && find(place);
    const isBack = way === 'ArrowUp' || way === 'ArrowLeft';
    let next: Span;
    if (!now) {
      const inSight = blocks.findIndex((_, i) => rangeOf(blockAt(i)).getBoundingClientRect().bottom > sight(scroller).top + 40);
      next = blockAt(Math.max(inSight, 0));
    } else if (way === 'ArrowUp' || way === 'ArrowDown') {
      const i = blocks.filter((from) => from <= now[0]).length - 1;
      next = blockAt(Math.min(Math.max(i + (isBack ? -1 : 1), 0), blocks.length - 1));
    } else if (atStart) {
      const after = text.indexOf(' ', now[0]);
      next = [isBack ? text.lastIndexOf(' ', now[0] - 2) + 1 : after < 0 ? now[1] : after + 1, now[1]];
    } else {
      const after = text.indexOf(' ', now[1] + 1);
      next = [now[0], isBack ? text.lastIndexOf(' ', now[1] - 1) : after < 0 ? text.length : after];
    }
    // There is always one word left.
    if (next[0] >= next[1]) return;
    const found = foundAt(next);
    // What a key does is not waited for.
    reveal(found.place, true);
    onStep(found);
  };

  // One that never stops changing, like a clock, does not put off what was just chosen.
  const changed = () => { known = null; if (chosen && !settling) follow(); soon(); };
  const resized = () => { if (kept) reveal(kept); soon(); };
  const mutations = new MutationObserver(changed);
  mutations.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
  const sizes = new ResizeObserver(resized);
  sizes.observe(root);
  sizes.observe(scroller);
  const listens: Array<[EventTarget, string, (e: Event) => void]> = [[document, 'selectionchange', choose], [window, 'scroll', soon], [window, 'resize', resized], [root, 'click', press], [scroller, 'mousedown', hold], [window, 'mouseup', letGo], [window, 'mousemove', letGo]];
  listens.forEach(([on, what, does]) => on.addEventListener(what, does, { capture: true, passive: true }));
  void document.fonts.ready.then(soon);

  return {
    mark: (next) => { marks = next; soon(); },
    show: (place) => reveal(place),
    keep,
    step,
    clear: () => {
      // When the field has taken it, it is the caret of the field.
      const selection = getSelection();
      if (selection?.anchorNode && root.contains(selection.anchorNode)) selection.removeAllRanges();
      chosen = null;
      isChoosing = false;
      soon();
    },
    stop: () => {
      mutations.disconnect();
      sizes.disconnect();
      forget(settling);
      listens.forEach(([on, what, does]) => on.removeEventListener(what, does, { capture: true }));
    },
  };
}
