/**
 * Tests for useKeepPlace. jsdom has no layout, so a row's position comes from where it is in the
 * DOM and how far its box is scrolled.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { Suspense, use, useDeferredValue, useRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { useKeepPlace } from '../../src/hooks/useKeepPlace';

const ROW = 50;

function List({ groups }: { groups: Record<string, string[]> }) {
  const root = useRef<HTMLDivElement>(null);
  useKeepPlace(root, JSON.stringify(groups));
  return (
    <div data-testid="box" style={{ overflowY: 'auto' }}>
      <div ref={root} tabIndex={-1} data-testid="list">
        {Object.entries(groups).map(([name, ids]) => (
          <ul key={name}>{ids.map((id) => <li key={id} data-id={id}><button type="button">{id}</button></li>)}</ul>
        ))}
      </div>
    </div>
  );
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const box = screen.getByTestId('box');
    const at = [...box.querySelectorAll('li')].indexOf(this as HTMLLIElement);
    if (at < 0) return { top: 0, bottom: 10 * ROW, height: 10 * ROW } as DOMRect;
    const top = at * ROW - box.scrollTop;
    return { top, bottom: top + ROW, height: ROW } as DOMRect;
  });
});

afterEach(() => vi.restoreAllMocks());

const box = () => screen.getByTestId('box');

describe('useKeepPlace', () => {
  it('what is being looked at stays put when something comes in above', () => {
    const view = render(<List groups={{ todo: ['a', 'b', 'c', 'd'] }} />);
    box().scrollTop = 2 * ROW;
    view.rerender(<List groups={{ todo: ['x', 'y', 'a', 'b', 'c', 'd'] }} />);
    expect(box().scrollTop).toBe(4 * ROW);
  });

  it('when the first row in sight goes elsewhere, the next one is what stays', () => {
    const view = render(<List groups={{ doing: ['a'], todo: ['b', 'c', 'd'] }} />);
    box().scrollTop = ROW;
    view.rerender(<List groups={{ doing: ['a', 'b'], todo: ['c', 'd'] }} />);
    expect(box().scrollTop).toBe(ROW);
  });

  it('forgets the place of a render that was left half done', async () => {
    const never = new Promise<void>(() => {});
    const Wait = () => use(never);
    const Page = ({ todo, waits = false }: { todo: string; waits?: boolean }) => {
      const shown = useDeferredValue(todo);
      return <Suspense><List groups={{ todo: [...shown] }} />{waits && shown === todo && <Wait />}</Suspense>;
    };
    const view = render(<Page todo="abcde" />);
    box().scrollTop = ROW;
    await act(async () => view.rerender(<Page todo="xabcde" waits />));
    box().scrollTop = 3 * ROW;
    await act(async () => view.rerender(<Page todo="abcde" />));
    expect(box().scrollTop).toBe(3 * ROW);
    await act(async () => view.rerender(<Page todo="xabcde" />));
    expect(box().scrollTop).toBe(4 * ROW);
  });

  it('gives the keyboard back to the row that can take it, of one that is there twice', () => {
    // As the table of a wide screen on a phone, hidden: it cannot take it.
    const Twice = ({ ids }: { ids: string[] }) => {
      const root = useRef<HTMLDivElement>(null);
      useKeepPlace(root, ids.join());
      return <div data-testid="box" ref={root} tabIndex={-1}>{[true, false].map((hidden) => ids.map((id) => <p key={`${hidden}${ids.length}${id}`} data-id={id}><button disabled={hidden}>{id}</button></p>))}</div>;
    };
    const view = render(<Twice ids={['a', 'b']} />);
    screen.getAllByRole('button', { name: 'b' })[1].focus();
    view.rerender(<Twice ids={['x', 'a', 'b']} />);
    expect(screen.getAllByRole('button', { name: 'b' })[1]).toHaveFocus();
  });

  it('at its beginning, what comes in is seen', () => {
    const view = render(<List groups={{ todo: ['a'] }} />);
    view.rerender(<List groups={{ todo: ['x', 'a'] }} />);
    expect(box().scrollTop).toBe(0);
  });

  it('the row with the keyboard is not pushed out of sight, unless it already was', () => {
    const reveal = vi.spyOn(Element.prototype, 'scrollIntoView');
    const view = render(<List groups={{ todo: ['a', 'b', 'c'] }} />);
    const c = screen.getByRole('button', { name: 'c' });
    c.focus();
    view.rerender(<List groups={{ todo: ['a', 'b', 'x', 'c'] }} />);
    expect(reveal.mock.contexts).toEqual([c]);

    screen.getByRole('button', { name: 'a' }).focus();
    box().scrollTop = 2 * ROW;
    view.rerender(<List groups={{ todo: ['a', 'b', 'x', 'c', 'y'] }} />);
    expect(reveal).toHaveBeenCalledTimes(1);
  });

  it('takes the keyboard to a row that went to another group, in sight, and from nowhere else', () => {
    const view = render(<><input aria-label="other" /><List groups={{ todo: ['a', 'b'], done: [] }} /></>);
    const reveal = vi.spyOn(Element.prototype, 'scrollIntoView');
    screen.getByRole('button', { name: 'a' }).focus();
    view.rerender(<><input aria-label="other" /><List groups={{ todo: ['b'], done: ['a'] }} /></>);
    expect(screen.getByRole('button', { name: 'a' })).toHaveFocus();
    expect(reveal).toHaveBeenCalledWith({ block: 'nearest' });

    screen.getByLabelText('other').focus();
    view.rerender(<><input aria-label="other" /><List groups={{ todo: ['b', 'a'], done: [] }} /></>);
    expect(screen.getByLabelText('other')).toHaveFocus();
  });

  it('when the row with the keyboard is deleted, the list takes it', () => {
    const view = render(<List groups={{ todo: ['a', 'b'] }} />);
    screen.getByRole('button', { name: 'a' }).focus();
    view.rerender(<List groups={{ todo: ['b'] }} />);
    expect(screen.getByTestId('list')).toHaveFocus();
  });
});
