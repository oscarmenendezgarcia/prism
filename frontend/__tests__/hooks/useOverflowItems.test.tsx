/**
 * The hook in a real row. jsdom has no layout, so each element says how wide it is, as the page
 * would: an item by its text and whether it is active, and the row by what is beside it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { useOverflowItems } from '../../src/hooks/useOverflowItems';

const GAP = 10;
const MORE = 40;
const LETTER = 10;
/** The active one is written this many times bigger. */
const ACTIVE = 2;

let rowWidth = 0;
let letter = LETTER;
let resized: (() => void)[] = [];

beforeEach(() => {
  letter = LETTER;
  resized = [];
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized.push(callback); }
    observe() {}
    disconnect() { resized = []; }
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const more = document.querySelector('[data-testid="more"]');
    if (this === more) return new DOMRect(rowWidth - MORE, 0, MORE, 20);
    if (this.dataset.testid === 'row') return new DOMRect(0, 0, rowWidth - (more ? MORE + GAP : 0), 20);
    return new DOMRect(0, 0, (this.textContent ?? '').length * letter * (this.hasAttribute('data-active') ? ACTIVE : 1), 20);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface RowProps { names: Record<string, string>; activeId?: string; pinnedIds?: string[] }

let rendersMeasuring = 0;
function Row({ names, activeId, pinnedIds }: RowProps) {
  const items = Object.entries(names).map(([id, name]) => ({ id, name }));
  const { rowRef, setItemRef, moreRef, visible, overflow, measuring } = useOverflowItems(items, { activeId, pinnedIds, measureKey: Object.values(names).join() });
  rendersMeasuring = measuring ? rendersMeasuring + 1 : rendersMeasuring;
  return (
    <>
      <div ref={rowRef} data-testid="row" data-measuring={measuring || undefined} className="gap" style={{ columnGap: `${GAP}px` }}>
        {visible.map(({ id, name }) => <span key={id} ref={setItemRef(id)} data-active={id === activeId || undefined}>{name}</span>)}
      </div>
      {overflow.length > 0 && <button ref={moreRef} data-testid="more">{overflow.map((i) => i.name).join()}</button>}
    </>
  );
}

const shown = () => [...screen.getByTestId('row').children].map((el) => el.textContent).join();
const hidden = () => screen.queryByTestId('more')?.textContent ?? '';
const NAMES = { a: 'aaaa', b: 'bbbb', c: 'cccc', d: 'dddd' };

function show(width: number, props: Partial<RowProps> = {}) {
  rowWidth = width;
  const { rerender, unmount } = render(<Row names={NAMES} {...props} />);
  return { update: (next: Partial<RowProps>) => rerender(<Row names={NAMES} {...props} {...next} />), unmount };
}

describe('useOverflowItems', () => {
  it('shows them all, with no button, if they fit without it', () => {
    show(4 * 40 + 3 * GAP);
    expect([shown(), hidden()]).toEqual(['aaaa,bbbb,cccc,dddd', '']);
  });

  it('a pixel less, and what does not fit beside the button goes to it', () => {
    show(4 * 40 + 3 * GAP - 1);
    expect([shown(), hidden()]).toEqual(['aaaa,bbbb', 'cccc,dddd']);
  });

  it('keeps the active one, even where nothing fits', () => {
    show(60, { activeId: 'c' });
    expect([shown(), hidden()]).toEqual(['cccc', 'aaaa,bbbb,dddd']);
  });

  it('gives the room to the pinned ones first', () => {
    show(140, { pinnedIds: ['d'] });
    expect([shown(), hidden()]).toEqual(['aaaa,dddd', 'bbbb,cccc']);
  });

  it('has nothing to measure without items', () => {
    show(100, { names: {} });
    expect([shown(), hidden(), screen.getByTestId('row').dataset.measuring]).toEqual(['', '', undefined]);
  });

  it('measures again when another one is active, which takes more room, and the one before less', () => {
    const names = { long: 'a long name', b: 'bb', c: 'cc', d: 'dd' };
    // 40 + 10 + 110 + 10 + 20 beside the button; with the long one active, 220 alone.
    const { update } = show(280, { names, activeId: 'b' });
    expect([shown(), hidden()]).toEqual(['a long name,bb,cc,dd', '']);
    update({ activeId: 'long' });
    expect([shown(), hidden()]).toEqual(['a long name', 'bb,cc,dd']);
    update({ activeId: 'b' });
    expect([shown(), hidden()]).toEqual(['a long name,bb,cc,dd', '']);
  });

  it('shows an item as it is now, and measures it again if its name changed', () => {
    const { update } = show(190);
    update({ names: { ...NAMES, a: 'a much longer one' } });
    expect([shown(), hidden()]).toEqual(['', 'a much longer one,bbbb,cccc,dddd']);
    update({ names: { ...NAMES, a: 'x' } });
    expect([shown(), hidden()]).toEqual(['x,bbbb,cccc,dddd', '']);
  });

  it('measures again when the row changes, and when the fonts arrive', () => {
    show(190);
    rowWidth = 100;
    act(() => resized.forEach((callback) => callback()));
    expect(shown()).toBe('aaaa');
    letter = LETTER / 10;
    act(() => resized.forEach((callback) => callback()));
    expect([shown(), hidden()]).toEqual(['aaaa,bbbb,cccc,dddd', '']);
  });

  it('does not measure again when the observer calls with nothing changed, as it does on starting', () => {
    show(190);
    rendersMeasuring = 0;
    act(() => resized.forEach((callback) => callback()));
    expect(rendersMeasuring).toBe(0);
  });

  it('measures once for each change, and is not left with the items hidden', () => {
    const { update } = show(120, { activeId: 'a' });
    rendersMeasuring = 0;
    update({ activeId: 'b' });
    expect(rendersMeasuring).toBe(1);
    expect(screen.getByTestId('row').dataset.measuring).toBeUndefined();
  });
});
