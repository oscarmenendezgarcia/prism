/**
 * Tests for scrollerOf. jsdom has no stylesheet, so what scrolls is said inline.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { scrollerOf } from '../../src/utils/scroller';

describe('scrollerOf', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  function tree() {
    document.body.innerHTML = '<main><section><div role="list"><article></article></div></section></main>';
    return {
      main: document.querySelector('main')!,
      list: document.querySelector<HTMLElement>('[role="list"]')!,
      card: document.querySelector('article')!,
    };
  }

  it('is the element itself when it scrolls (a list on the phone)', () => {
    const { list, main } = tree();
    main.style.overflowY = 'hidden';
    list.style.overflowY = 'auto';
    expect(scrollerOf(list)).toBe(list);
    expect(scrollerOf(document.querySelector('article'))).toBe(list);
  });

  it('is the ancestor that scrolls when the element does not (the board from sm on)', () => {
    const { list, main, card } = tree();
    list.style.overflowY = 'visible';
    main.style.overflowY = 'scroll';
    expect(scrollerOf(list)).toBe(main);
    expect(scrollerOf(card)).toBe(main);
  });

  it('is null when nothing scrolls, or for no element', () => {
    const { list } = tree();
    expect(scrollerOf(list)).toBeNull();
    expect(scrollerOf(null)).toBeNull();
    expect(scrollerOf(undefined)).toBeNull();
  });
});
