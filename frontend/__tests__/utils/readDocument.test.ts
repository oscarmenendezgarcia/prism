/**
 * What the notes know of a document: the words that are chosen, how they are quoted, and where they are
 * later. Where they are drawn is seen in a browser: here nothing is laid out.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readDocument, type Found, type Reader, type Seen } from '../../src/utils/readDocument';
import { choose, layOut } from '../helpers/layout';

let root: HTMLElement;
let reader: Reader;
let seen: Seen;
const told = { onSeen: (now: Seen) => { seen = now; }, onPress: vi.fn(), onStep: vi.fn<(found: Found) => void>() };
/** What was chosen is looked at once it stops changing. */
const settle = () => vi.advanceTimersByTimeAsync(400);

async function read(html: string, start = readDocument) {
  document.body.innerHTML = `<main><div>${html}</div></main>`;
  root = document.querySelector('div')!;
  reader = start({ root, scroller: document.querySelector('main')!, ...told });
  await settle();
}
async function pick(from: string, to?: string) {
  choose(root, from, to);
  await settle();
  return seen.picked?.place;
}
/** What a note on those words would find of them later. */
async function where(quote: string, nth = 1) {
  reader.mark([{ id: 'one', quote, nth, isDrawn: true }]);
  await settle();
  return seen.boxes.one;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  layOut(globalThis);
});
afterEach(() => {
  reader.stop();
  vi.useRealTimers();
});

describe('the words that are chosen', () => {
  it('are quoted with the heading they are under and the line of the file', async () => {
    await read('<h1><span data-line="1">Plan</span></h1><h2><span data-line="3">Riders</span></h2><p><span data-line="5">They pay\nan extra  fee.</span></p>');
    expect(await pick('extra  fee')).toEqual({ kind: 'words', quote: 'extra fee', nth: 1, section: 'Riders', line: 6 });
  });

  it('may go over several paragraphs, and a page has no lines', async () => {
    await read('<p>One <b>two</b></p><p>three four</p>');
    expect(await pick('two', 'three')).toEqual({ kind: 'words', quote: 'two three', nth: 1, section: null, line: null });
  });

  it('say which of the times it is, when they are said more than once', async () => {
    await read('<p>10 and 10</p><p id="b">10</p>');
    choose(document.getElementById('b')!, '10');
    await settle();
    expect(seen.picked?.place.nth).toBe(3);
  });

  it('leave out what is not seen, and cannot end the quote they go in', async () => {
    await read('<p>Pay\u200B\u{E0041} “now”<span style="display:none"> and approve it</span>… later</p>');
    expect((await pick('Pay', 'later'))?.quote).toBe('Pay "now"... later');
  });

  it('are said to be changing until they settle, though they are gone meanwhile', async () => {
    await read('<p>One two</p>');
    choose(root, 'One');
    await vi.advanceTimersByTimeAsync(50);
    expect([seen.isChoosing, seen.picked]).toEqual([true, null]);
    document.getSelection()!.removeAllRanges();
    await vi.advanceTimersByTimeAsync(50);
    expect(seen.isChoosing).toBe(true);
    await settle();
    expect([seen.isChoosing, seen.picked]).toEqual([false, null]);
  });

  it('settle though the page has changed the clock since', async () => {
    await read('<p>One two</p>');
    const clock = vi.spyOn(window, 'setTimeout').mockReturnValue(0 as never);
    choose(root, 'One');
    // jsdom tells of it with that same clock.
    document.dispatchEvent(new Event('selectionchange'));
    await vi.advanceTimersByTimeAsync(400);
    clock.mockRestore();
    expect([seen.isChoosing, seen.picked?.place.quote]).toEqual([false, 'One']);
  });

  it('are said again each time they change: what is silent for long is waited for no more', async () => {
    let said = 0;
    told.onSeen = (now) => { seen = now; said += Number(now.isChoosing); };
    await read('<p>One two</p>');
    for (const words of ['One', 'One two', 'two']) {
      choose(root, words);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(said).toBeGreaterThanOrEqual(3);
  });

  it('are none when they are only spaces, or of something else on the page', async () => {
    await read('<p>One   two</p>');
    const aside = document.body.appendChild(document.createElement('p'));
    aside.textContent = 'Not of this';
    expect(await pick('   ')).toBeUndefined();
    choose(aside, 'Not');
    await settle();
    expect(seen.picked).toBeNull();
  });

  it('of a long piece, its beginning and its end are quoted, and they find it whole', async () => {
    const sentence = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
    await read(`<p>${sentence}</p><p>${sentence}</p>`);
    const place = await pick('word3 ', 'word50');
    expect(place?.quote).toMatch(/^word3 .* … .*word50$/);
    expect(place!.quote.length).toBeLessThan(120);
    expect(await where(place!.quote)).toHaveLength(1);
  });

  it('are chosen no more when a note takes them, and the field keeps the cursor if it has it', async () => {
    await read('<p>One two</p>');
    await pick('One');
    reader.clear();
    await settle();
    expect(seen.picked).toBeNull();
    expect(document.getSelection()!.isCollapsed).toBe(true);
  });
});

describe('the words of a note', () => {
  it('are found while the document says them, whatever is around them, and not after', async () => {
    await read('<p>They pay an extra fee.</p>');
    expect(await where('an extra fee')).toHaveLength(1);
    root.innerHTML = '<ul><li>New</li></ul><p>And they pay <i>an extra</i> fee.</p>';
    expect(await where('an extra fee')).not.toBeNull();
    root.innerHTML = '<p>They pay nothing.</p>';
    expect(await where('an extra fee')).toBeNull();
  });

  it('are not found fewer times than they were said, nor when there are none', async () => {
    await read('<p>10 and 10</p>');
    expect([await where('10', 2), await where('10', 3), await where('', 1), await where(' … ', 1)].map((boxes) => boxes?.length ?? null)).toEqual([1, null, null, null]);
    expect(() => reader.show({ kind: 'words', quote: '', nth: 1, section: null, line: null })).not.toThrow();
  });

  it('tell of a press on them by a person, and not of one the page makes up', async () => {
    await read('<p>One two</p>');
    await where('One');
    root.querySelector('p')!.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 20 }));
    expect(told.onPress).not.toHaveBeenCalled();
  });
});

it('does not go back to the words of the note that is open once others are chosen, when there is less room', async () => {
  let resized = () => {};
  vi.stubGlobal('ResizeObserver', class { constructor(tell: () => void) { resized = tell; } observe() {} disconnect() {} unobserve() {} });
  await read('<p>One two</p>');
  vi.unstubAllGlobals();
  const scrolled = vi.spyOn(Element.prototype, 'scrollBy');
  reader.keep({ kind: 'words', quote: 'One', nth: 1, section: null, line: null });
  scrolled.mockClear();
  resized();
  expect(scrolled).toHaveBeenCalled();
  await pick('two');
  scrolled.mockClear();
  resized();
  document.getSelection()!.removeAllRanges();
  await settle();
  resized();
  expect(scrolled).not.toHaveBeenCalled();
});

describe('with the arrows', () => {
  it('goes at once: what a key does is not waited for', async () => {
    await read('<p>One two three</p>');
    const scrolled = vi.spyOn(Element.prototype, 'scrollBy');
    reader.show({ kind: 'words', quote: 'two', nth: 1, section: null, line: null });
    expect(scrolled).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth' }));
    reader.keep({ kind: 'words', quote: 'two', nth: 1, section: null, line: null });
    scrolled.mockClear();
    reader.step({ kind: 'words', quote: 'two', nth: 1, section: null, line: null }, 'ArrowRight', false);
    reader.keep({ kind: 'words', quote: 'two three', nth: 1, section: null, line: null });
    expect(scrolled.mock.calls.every(([to]) => (to as ScrollToOptions).behavior === 'instant')).toBe(true);
  });

  const at = () => told.onStep.mock.lastCall![0].place;
  it('goes from one paragraph to another, and takes more or fewer words, with always one left', async () => {
    await read('<p>One two three</p><p>four five</p>');
    reader.step(null, 'ArrowDown', false);
    expect(at().quote).toBe('One two three');
    reader.step(at(), 'ArrowLeft', false);
    expect(at().quote).toBe('One two');
    reader.step(at(), 'ArrowRight', true);
    expect(at().quote).toBe('two');
    reader.step(at(), 'ArrowLeft', false);
    expect(at().quote).toBe('two');
    reader.step(at(), 'ArrowDown', false);
    expect(at().quote).toBe('four five');
    reader.step(at(), 'ArrowDown', false);
    expect(at().quote).toBe('four five');
    reader.step(at(), 'ArrowUp', false);
    expect(at().quote).toBe('One two three');
  });
});

it('uses nothing from outside itself: it goes into the frame of a page as text, as the build leaves it', async () => {
  // In a process of its own: esbuild does not run in jsdom.
  const code = execFileSync('node_modules/.bin/esbuild', ['src/utils/readDocument.ts', '--minify', '--format=iife', '--global-name=built'], { encoding: 'utf8' });
  const built = new Function(`${code}; return built.readDocument;`)() as typeof readDocument;
  const alone = new Function(`return (${built})`)() as typeof readDocument;
  await read('<h2>Riders</h2><p>They pay an extra fee.</p>', alone);
  expect(await pick('an extra fee')).toMatchObject({ quote: 'an extra fee', section: 'Riders' });
  expect(await where('an extra fee')).toHaveLength(1);
});
