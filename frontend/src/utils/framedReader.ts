/**
 * The reader of a document that is alone in its frame. Prism asks and it answers, through a port that is made
 * in there before the page begins. The page is still around it and may lie about itself, so what comes out
 * is only numbers and short text, and whoever writes a note sees that text before sending it.
 */

import type { Arrow, Box, Found, Mark, Reader, readDocument, Seen, Told } from '@/utils/readDocument';
import type { Words } from '@/utils/places';

const HELLO = 'prism-reader';
const MOST_BOXES = 200;
/** Further than any document goes, and where a number still tells one pixel from the next. */
const FURTHEST = 1e7;
/** How long the page has to answer where an arrow took a note. */
const ANSWERS_IN = 500;
/** How long it may be silent while some words are being chosen. */
const SETTLES_IN = 1000;

/** Runs in the frame, as text, and uses nothing from outside itself. */
export function answerPrism(read: typeof readDocument, hello: string): void {
  const { port1: port, port2 } = new MessageChannel();
  // Kept from before the page, that may change any of them. And what Prism asks is done once its message is
  // over: while it lasts, `window.event` would give the page the port.
  const [post, later, { apply }] = [port.postMessage.bind(port), setTimeout.bind(window), Reflect];
  const dataOf = Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'data')!.get!;
  const root = document.documentElement;
  const reader = read({ root, scroller: root, onSeen: (seen) => post({ seen }), onPress: (press) => post({ press }), onStep: (step) => post({ step }) });
  port.onmessage = (e) => {
    const { ask, args } = apply(dataOf, e, []) as { ask: keyof Reader; args: never[] };
    later(() => (reader[ask] as (...args: never[]) => void)(...args));
  };
  parent.postMessage(hello, '*', [port2]);
}

/**
 * The script that goes before the page. Strict: otherwise whatever it calls, which the page can change, could
 * reach the reader through the stack.
 */
export const readerScript = (read: typeof readDocument): string => `<script>'use strict';(${answerPrism})(${read}, '${HELLO}')</script>`;

// ── What comes out ──
type Anything = Record<string, unknown>;
const isSome = (value: unknown): value is Anything => typeof value === 'object' && value !== null;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Math.abs(value) <= FURTHEST;
const isBox = (value: unknown): value is Box => isSome(value) && ['x', 'y', 'w', 'h'].every((side) => isNumber(value[side]));
/** As the reader itself says it: one that has been changed cannot end the quote around it, or hide anything. */
const textOf = (value: unknown, longest: number) => (typeof value === 'string' ? value.slice(0, longest).replace(/\s+/g, ' ').replace(/[\p{C}\p{DI}]/gu, '').replace(/[“”]/g, '"').trim() : '');

const boxesIn = (value: unknown): Box[] => (Array.isArray(value) ? value.slice(0, MOST_BOXES).filter(isBox) : []);

function foundIn(value: unknown): Found | null {
  if (!isSome(value) || !isSome(value.place) || !isNumber(value.turn)) return null;
  const { quote, nth, section } = value.place;
  const said = textOf(quote, 200);
  if (!said) return null;
  return { turn: Math.max(value.turn, 0), place: { kind: 'words', quote: said, nth: isNumber(nth) && nth > 1 ? Math.floor(nth) : 1, section: textOf(section, 70) || null, line: null } };
}

/** @param asked - The notes it was asked about: it says nothing of others. */
function seenIn(value: unknown, asked: string[]): Seen | null {
  if (!isSome(value) || !isSome(value.corner) || !isNumber(value.corner.x) || !isNumber(value.corner.y) || !isSome(value.boxes)) return null;
  const { boxes, picked } = value;
  const found = foundIn(picked);
  return {
    corner: { x: value.corner.x, y: value.corner.y },
    boxes: Object.fromEntries(asked.filter((id) => id in boxes).map((id) => [id, boxes[id] === null ? null : boxesIn(boxes[id])])),
    picked: found && isSome(picked) ? { ...found, boxes: boxesIn(picked.boxes), hasRoom: picked.hasRoom === true } : null,
    isChoosing: value.isChoosing === true,
  };
}

/**
 * Waits for the reader of a frame. It speaks first, before the page has begun, and only once: whatever comes later is not it.
 * @param onGone - The page took its frame somewhere else. Not every browser says so.
 * @returns What stops waiting.
 */
export function onFramedReader(frame: HTMLIFrameElement, told: Told, onReader: (reader: Reader) => void, onGone: () => void): () => void {
  let port: MessagePort | null = null;
  let asked: string[] = [];
  /** Until when each step that was asked for may come. One that was not would change the words of a note once they were read. */
  let steps: number[] = [];
  const isStepDue = () => {
    steps = steps.filter((until) => until >= performance.now());
    return steps.shift() !== undefined;
  };
  let silent = 0;
  const see = (seen: Seen) => {
    clearTimeout(silent);
    told.onSeen(seen);
    // Or there would never be a note on a page that says no more: one on the whole of it can still be taken.
    if (seen.isChoosing) silent = window.setTimeout(() => told.onSeen({ ...seen, picked: null, isChoosing: false }), SETTLES_IN);
  };
  const listen = ({ data, source, ports }: MessageEvent) => {
    if (port || data !== HELLO || source !== frame.contentWindow || !ports[0]) return;
    port = ports[0];
    port.onmessage = ({ data: said }) => {
      if (!isSome(said)) return;
      const [seen, step] = [seenIn(said.seen, asked), foundIn(said.step)];
      if (seen) see(seen);
      if (step && isStepDue()) told.onStep(step);
      const press = asked.find((id) => id === said.press);
      if (press) told.onPress(press);
    };
    port.addEventListener('close', onGone);
    const ask = (what: keyof Reader, ...args: unknown[]) => port!.postMessage({ ask: what, args });
    onReader({
      mark: (marks: Mark[]) => { asked = marks.map(({ id }) => id); ask('mark', marks); },
      show: (place: Words) => ask('show', place),
      keep: (place: Words | null) => ask('keep', place),
      step: (place: Words | null, way: Arrow, atStart: boolean) => { steps.push(performance.now() + ANSWERS_IN); ask('step', place, way, atStart); },
      clear: () => ask('clear'),
      stop: () => ask('stop'),
    });
  };
  window.addEventListener('message', listen);
  return () => {
    window.removeEventListener('message', listen);
    clearTimeout(silent);
    port?.removeEventListener('close', onGone);
    port?.close();
  };
}
