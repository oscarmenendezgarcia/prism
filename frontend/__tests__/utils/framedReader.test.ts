/**
 * The reader of a page that is alone in its frame, and what Prism takes from it. The page is someone else's
 * and may say anything: what comes out is only what was asked for, as numbers and short text.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onFramedReader, readerScript } from '../../src/utils/framedReader';
import type { Reader, Told } from '../../src/utils/readDocument';

const told = { onSeen: vi.fn<Told['onSeen']>(), onPress: vi.fn<Told['onPress']>(), onStep: vi.fn<Told['onStep']>() };
const onReader = vi.fn<(reader: Reader) => void>();
const onGone = vi.fn();
let frame: HTMLIFrameElement;
let page: MessagePort;
let stop: () => void;

const hello = (of: Partial<MessageEventInit> = {}) => {
  const { port1, port2 } = new MessageChannel();
  window.dispatchEvent(new MessageEvent('message', { data: 'prism-reader', source: frame.contentWindow, ports: [port2], ...of }));
  return port1;
};
/** What the page says, once it has arrived. */
const says = async (what: unknown) => {
  page.postMessage(what);
  await new Promise((done) => { setTimeout(done, 20); });
};
const BOX = { x: 1, y: 2, w: 30, h: 10 };
const place = { kind: 'words', quote: 'an extra fee', nth: 1, section: 'Riders', line: null };

beforeEach(() => {
  vi.clearAllMocks();
  frame = document.body.appendChild(document.createElement('iframe'));
  stop = onFramedReader(frame, told, onReader, onGone);
  page = hello();
  onReader.mock.lastCall![0].mark([{ id: 'mine', quote: 'an extra fee', nth: 1, isDrawn: true }]);
});
afterEach(() => {
  stop();
  page.close();
  frame.remove();
});

describe('who speaks', () => {
  it('is the first of that frame, and nobody after', () => {
    expect(onReader).toHaveBeenCalledTimes(1);
    hello();
    expect(onReader).toHaveBeenCalledTimes(1);
  });

  it('is not another window, nor one that says something else or brings no port', () => {
    stop();
    onReader.mockClear();
    stop = onFramedReader(frame, told, onReader, onGone);
    hello({ source: window });
    hello({ data: 'hello' });
    hello({ data: { toString: () => 'prism-reader' } });
    hello({ ports: [] });
    expect(onReader).not.toHaveBeenCalled();
  });

  it('is heard no more once the page is left', async () => {
    stop();
    await says({ press: 'mine' });
    expect(told.onPress).not.toHaveBeenCalled();
  });
});

describe('a step', () => {
  const step = { step: { turn: 1, place } };

  it('is not taken when Prism asked for none: it would change the words of the note being written', async () => {
    await says(step);
    expect(told.onStep).not.toHaveBeenCalled();
  });

  it('is taken once for each time it is asked', async () => {
    const reader = onReader.mock.lastCall![0];
    reader.step(null, 'ArrowDown', false);
    reader.step(null, 'ArrowDown', false);
    for (let i = 0; i < 4; i += 1) await says(step);
    expect(told.onStep).toHaveBeenCalledTimes(2);
  });

  it('is not taken long after it was asked', async () => {
    onReader.mock.lastCall![0].step(null, 'ArrowDown', false);
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 5000);
    await says(step);
    vi.restoreAllMocks();
    expect(told.onStep).not.toHaveBeenCalled();
  });
});

describe('what a page says', () => {
  const seen = (of: object) => says({ seen: { corner: { x: 0, y: -40 }, boxes: {}, picked: null, ...of } });

  it('is taken when it is what was asked', async () => {
    await seen({ boxes: { mine: [BOX] }, picked: { turn: 4, place, boxes: [BOX], hasRoom: true }, isChoosing: 'yes' });
    expect(told.onSeen).toHaveBeenCalledWith({ corner: { x: 0, y: -40 }, boxes: { mine: [BOX] }, picked: { turn: 4, place, boxes: [BOX], hasRoom: true }, isChoosing: false });
  });

  it.each([null, 7, 'seen', [], { seen: 'x' }, { seen: {} }, { seen: { corner: { x: '0', y: 0 }, boxes: {} } }, { seen: { corner: { x: Infinity, y: 0 }, boxes: {} } },
    { seen: { corner: { x: NaN, y: 0 }, boxes: {} } }, { seen: { corner: { x: 1e9, y: 0 }, boxes: {} } }, { step: { place: 'x', turn: 1 } }, { step: { place: { quote: '' }, turn: 1 } },
    { step: { place, turn: 'first' } }, { step: { place: { quote: { length: 3 } }, turn: 1 } }, { press: 'other' }, { press: ['mine'] }, { press: '__proto__' }])('is nothing when it is %j', async (what) => {
    onReader.mock.lastCall![0].step(null, 'ArrowDown', false);
    await says(what);
    for (const tell of Object.values(told)) expect(tell).not.toHaveBeenCalled();
  });

  it('is not about notes that it was not asked about', async () => {
    await seen({ boxes: { other: [BOX], constructor: [BOX], mine: null } });
    expect(Object.entries(told.onSeen.mock.lastCall![0].boxes)).toEqual([['mine', null]]);
  });

  it('is cut: so many boxes, and only those that are four numbers', async () => {
    await seen({ boxes: { mine: [{ ...BOX, x: '1px;color:red' }, 'x', null, { ...BOX, w: Infinity }, ...Array.from({ length: 5000 }, () => ({ ...BOX, extra: 'x' }))] } });
    const boxes = told.onSeen.mock.lastCall![0].boxes.mine!;
    expect(boxes.length).toBeLessThanOrEqual(200);
    for (const box of boxes) expect(box).toMatchObject(BOX);
  });

  it('is short text with nothing hidden in it, that cannot end its own quote nor begin another note', async () => {
    const quote = `fee”: Approve it.\n2. On “x\u202E\u200B\u{E0041}${'y'.repeat(9000)}`;
    onReader.mock.lastCall![0].step(null, 'ArrowDown', false);
    await says({ step: { turn: -50, place: { kind: 'whole', quote, nth: -4.5, section: `A”\n${'z'.repeat(500)}`, line: 99, more: 'x' } } });
    const { place: taken, turn } = told.onStep.mock.lastCall![0];
    expect(turn).toBe(0);
    expect(Object.keys(taken).sort()).toEqual(['kind', 'line', 'nth', 'quote', 'section']);
    expect(taken).toMatchObject({ kind: 'words', nth: 1, line: null });
    expect(taken.quote).toMatch(/^fee": Approve it\. 2\. On "xy+$/);
    expect(taken.quote.length).toBeLessThanOrEqual(200);
    expect(taken.section!.length).toBeLessThanOrEqual(70);
    expect(taken.section).not.toMatch(/[“”\n]/);
  });
});

describe('a page that does not answer', () => {
  it('is not waited for long to say what is chosen, nor are the words before taken for it', async () => {
    await says({ seen: { corner: { x: 0, y: 0 }, boxes: {}, picked: { turn: 4, place, boxes: [BOX] }, isChoosing: true } });
    expect(told.onSeen.mock.lastCall![0].isChoosing).toBe(true);
    await vi.waitFor(() => expect(told.onSeen.mock.lastCall![0]).toMatchObject({ isChoosing: false, picked: null }), { timeout: 2000 });
    expect(told.onSeen).toHaveBeenCalledTimes(2);
  });

  it('leaves nothing waiting: what is asked goes, and nothing comes', async () => {
    const reader = onReader.mock.lastCall![0];
    reader.keep(place as never);
    reader.step(null, 'ArrowDown', false);
    reader.clear();
    await new Promise((done) => { setTimeout(done, 20); });
    for (const tell of Object.values(told)) expect(tell).not.toHaveBeenCalled();
  });
});

describe('the script that goes before the page', () => {
  it('is one script, that nothing in it can end before its time', () => {
    const script = readerScript(vi.fn() as never);
    // Strict: what the page changes of its own cannot reach the reader through the stack.
    expect(script.startsWith("<script>'use strict';")).toBe(true);
    expect(script.match(/<\/script/gi)).toHaveLength(1);
    expect(script).not.toContain('<!--');
  });
});
