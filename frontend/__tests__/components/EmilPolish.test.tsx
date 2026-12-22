/**
 * The interaction polish («Emil»): tooltips that wait once and then open at once, a menu that
 * works with the keyboard, ⌘K without animation, a sheet that can open again while it leaves,
 * a toast that a new one replaces without being cleared, and the motion tokens read from JS.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { Tooltip } from '../../src/components/shared/Tooltip';
import { ContextMenu } from '../../src/components/shared/ContextMenu';
import { Modal } from '../../src/components/shared/Modal';
import { BottomSheet } from '../../src/components/shared/BottomSheet';
import { useAppStore } from '../../src/stores/useAppStore';
import { duration, ease } from '../../src/utils/motion';

afterEach(() => {
  vi.useRealTimers();
});

function rect(): DOMRect {
  return { top: 10, bottom: 30, left: 100, right: 140, width: 40, height: 20, x: 100, y: 10, toJSON: () => ({}) };
}

describe('Tooltip', () => {
  it('waits 500ms the first time, then the next one opens at once', () => {
    vi.useFakeTimers();
    render(
      <>
        <Tooltip label="First"><button type="button">a</button></Tooltip>
        <Tooltip label="Second"><button type="button">b</button></Tooltip>
      </>,
    );
    const [a, b] = screen.getAllByRole('button');
    fireEvent.pointerEnter(a.parentElement!);
    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(150); });
    expect(screen.getByText('First')).toBeInTheDocument();

    fireEvent.pointerLeave(a.parentElement!);
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    fireEvent.pointerEnter(b.parentElement!);
    const second = screen.getByText('Second');
    expect(second).toHaveAttribute('data-instant', 'true');
    expect(second.className).not.toContain('animate-tooltip-in');
  });

  it('closes on Escape, and is never read twice by a screen reader', () => {
    vi.useFakeTimers();
    render(<Tooltip label="Delete issue"><button type="button" aria-label="Delete issue">x</button></Tooltip>);
    fireEvent.pointerEnter(screen.getByRole('button').parentElement!);
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.getByText('Delete issue')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('Delete issue')).not.toBeInTheDocument();
  });
});

describe('ContextMenu — keyboard', () => {
  const ITEMS = [
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' },
    { id: 'c', label: 'Gamma', disabled: true },
    { id: 'd', label: 'Delta' },
  ];

  function Harness() {
    const [anchor, setAnchor] = useState<DOMRect | null>(null);
    return (
      <>
        <button type="button" onClick={() => setAnchor(anchor ? null : rect())}>Open</button>
        <ContextMenu open={!!anchor} anchorRect={anchor} items={ITEMS} onSelect={() => {}} onClose={() => setAnchor(null)} />
      </>
    );
  }

  it('takes the focus, moves through the enabled items and gives the focus back on Escape', () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toHaveTextContent('Alpha');
    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toHaveTextContent('Beta');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toHaveTextContent('Delta');   // Gamma is disabled
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toHaveTextContent('Alpha');
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toHaveTextContent('Delta');
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toHaveTextContent('Alpha');
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toHaveTextContent('Delta');
    // ArrowUp with no item focused (the focus is not on any of them): it goes to the last item.
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toHaveTextContent('Delta');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(opener);
  });

  it('closes on Tab', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Tab' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('grows from the middle of its anchor', () => {
    render(<ContextMenu open anchorRect={rect()} items={ITEMS} onSelect={() => {}} onClose={() => {}} />);
    expect(screen.getByRole('menu').style.transformOrigin).toBe('20px top');
  });
});

describe('ContextMenu inside a dialog', () => {
  it('Escape closes only the menu, not the dialog under it', () => {
    const onModalClose = vi.fn();
    const onMenuClose = vi.fn();
    render(
      // `instant`: the modal closes in the same commit, so this catches the old code, which let
      // the dialog's own handler run and close it after the exit (a 120 ms timer the test would
      // never have waited for).
      <Modal open instant onClose={onModalClose}>
        <ContextMenu open anchorRect={rect()} items={[{ id: 'a', label: 'Alpha' }]} onSelect={() => {}} onClose={onMenuClose} />
      </Modal>,
    );
    // The menu took the focus: this is the case of a menu focused inside a dialog.
    expect(document.activeElement).toHaveTextContent('Alpha');
    fireEvent.keyDown(document.activeElement ?? document, { key: 'Escape' });
    expect(onMenuClose).toHaveBeenCalledTimes(1);        // the menu was asked to close…
    expect(onModalClose).not.toHaveBeenCalled();          // …and the dialog was not
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('leaves Escape to a dialog opened over the menu, instead of closing the menu behind it', () => {
    const onMenuClose = vi.fn();
    const onModalClose = vi.fn();
    render(
      <>
        <ContextMenu open anchorRect={rect()} items={[{ id: 'a', label: 'Alpha' }]} onSelect={() => {}} onClose={onMenuClose} />
        <Modal open instant onClose={onModalClose}>
          <input aria-label="q" />
        </Modal>
      </>,
    );
    const field = screen.getByRole('textbox', { name: 'q' });
    field.focus();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(onMenuClose).not.toHaveBeenCalled();
    expect(onModalClose).toHaveBeenCalledTimes(1);
  });

  it('gives the focus back to the control under its anchor when the click focused nothing (Safari)', () => {
    function Harness() {
      const [anchor, setAnchor] = useState<DOMRect | null>(null);
      return (
        <>
          <button type="button" onClick={() => setAnchor(anchor ? null : rect())}>Open</button>
          <ContextMenu open={!!anchor} anchorRect={anchor} items={[{ id: 'a', label: 'Alpha' }]} onSelect={() => {}} onClose={() => setAnchor(null)} />
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    const original = document.elementFromPoint;
    document.elementFromPoint = () => opener;
    try {
      (document.activeElement as HTMLElement | null)?.blur?.();
      fireEvent.click(opener);   // no focus, as in Safari
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(document.activeElement).toBe(opener);
    } finally {
      // jsdom has no elementFromPoint at all: put it back as absent, not as undefined.
      if (original) document.elementFromPoint = original;
      else delete (document as { elementFromPoint?: typeof document.elementFromPoint }).elementFromPoint;
    }
  });
  it('gives the focus back to the control under its anchor when the browser left it on <html> (Firefox)', () => {
    function Harness() {
      const [anchor, setAnchor] = useState<DOMRect | null>(null);
      return (
        <>
          <button type="button" onClick={() => setAnchor(anchor ? null : rect())}>Open</button>
          <ContextMenu open={!!anchor} anchorRect={anchor} items={[{ id: 'a', label: 'Alpha' }]} onSelect={() => {}} onClose={() => setAnchor(null)} />
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    const original = document.elementFromPoint;
    document.elementFromPoint = () => opener;
    document.documentElement.setAttribute('tabindex', '-1');   // jsdom only makes <html> focusable with it
    try {
      document.documentElement.focus();
      fireEvent.click(opener);
      expect(document.activeElement).not.toBe(document.documentElement);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(document.activeElement).toBe(opener);
    } finally {
      document.documentElement.removeAttribute('tabindex');
      if (original) document.elementFromPoint = original;
      else delete (document as { elementFromPoint?: typeof document.elementFromPoint }).elementFromPoint;
    }
  });
});

describe('Tooltip — resize', () => {
  it('closes when the window is resized', () => {
    vi.useFakeTimers();
    render(<Tooltip label="Resize me"><button type="button">r</button></Tooltip>);
    fireEvent.pointerEnter(screen.getByRole('button').parentElement!);
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.getByText('Resize me')).toBeInTheDocument();
    fireEvent(window, new Event('resize'));
    expect(screen.queryByText('Resize me')).not.toBeInTheDocument();
  });
});

describe('Modal — instant (⌘K)', () => {
  it('has no animation and is gone in the same commit as open turns false', () => {
    const { rerender } = render(<Modal open onClose={() => {}} instant><input aria-label="q" /></Modal>);
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).not.toMatch(/animate-/);
    expect(dialog.firstElementChild!.className).not.toMatch(/animate-/);
    rerender(<Modal open={false} onClose={() => {}} instant><input aria-label="q" /></Modal>);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('BottomSheet', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Show</button>
        <BottomSheet open={open} onClose={() => setOpen(false)} label="Linked issues">
          <button type="button">Inside</button>
        </BottomSheet>
      </>
    );
  }

  it('opens from a mounted, closed state with its dialog at once, and opens again after closing', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByRole('dialog', { name: 'Linked issues' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Linked issues' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByRole('dialog', { name: 'Linked issues' })).toBeInTheDocument();
    expect(screen.getByTestId('sheet-handle')).toBeInTheDocument();
  });

  // The height a phone sheet really has: jsdom measures everything as 0, which would make the
  // distance rule (a quarter of the sheet) pass for any pull at all.
  function withHeight(px: number, body: () => void) {
    const proto = HTMLElement.prototype;
    const original = Object.getOwnPropertyDescriptor(proto, 'offsetHeight');
    Object.defineProperty(proto, 'offsetHeight', { configurable: true, get: () => px });
    try {
      body();
    } finally {
      if (original) Object.defineProperty(proto, 'offsetHeight', original);
      else delete (proto as any).offsetHeight;
    }
  }

  /**
   * jsdom has no PointerEvent, and RTL then drops clientY and pointerId from the event. A
   * MouseEvent carrying those three as its own properties is what the sheet's handlers see on a
   * real phone. The instant goes in with it: the sheet measures the drag with `timeStamp`, and
   * jsdom takes that from `Date.now()`, which is a stranger to the test unless we pin it here.
   */
  function fire(el: Element, type: string, clientY: number, at: number) {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clientY', { value: clientY });
    Object.defineProperty(ev, 'pointerId', { value: 1 });
    Object.defineProperty(ev, 'timeStamp', { value: at });
    act(() => { el.dispatchEvent(ev); });
  }

  /** One finger: a pull through these positions, each reached `ms` after the previous one. */
  function drag(handle: HTMLElement, segments: { px: number; ms: number }[]) {
    const t0 = 1_000_000;
    let atMs = 0;
    fire(handle, 'pointerdown', 0, t0);
    let from = 0;
    for (const seg of segments) {
      const steps = Math.max(1, Math.round(seg.ms / 16));
      for (let i = 1; i <= steps; i++) {
        fire(handle, 'pointermove', from + ((seg.px - from) * i) / steps, t0 + atMs + (seg.ms * i) / steps);
      }
      atMs += seg.ms;
      from = seg.px;
    }
    fire(handle, 'pointerup', from, t0 + atMs);
  }

  it('closes on a quick flick after a slow pull (velocity from the last samples, not the whole drag)', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<BottomSheet open onClose={onClose} label="Linked issues"><span>i</span></BottomSheet>);
    const handle = screen.getByTestId('sheet-handle');
    withHeight(600, () => {
      // 40px over two seconds is far too slow to be a flick, and 110px is under a quarter of 600.
      // The whole drag averages 0.054 px/ms; only the last 30ms are quick (70px in 30ms).
      drag(handle, [{ px: 40, ms: 2000 }, { px: 110, ms: 30 }]);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('stays open when the pull is slow and short, and leaves no transform behind', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<BottomSheet open onClose={onClose} label="Linked issues"><span>i</span></BottomSheet>);
    const handle = screen.getByTestId('sheet-handle');
    withHeight(600, () => {
      drag(handle, [{ px: 40, ms: 2000 }]);
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('dialog', { name: 'Linked issues' }).style.transform).toBe('');
    });
  });
});

describe('Toast — a new one during the exit of the last', () => {
  it('is not cleared by the exit of the one before', () => {
    vi.useFakeTimers();
    const { showToast } = useAppStore.getState();
    act(() => showToast('First'));
    act(() => { vi.advanceTimersByTime(2800); });   // First starts leaving
    expect(useAppStore.getState().toastLeaving).toBe(true);
    act(() => showToast('Second'));
    act(() => { vi.advanceTimersByTime(300); });    // past First's exit
    expect(useAppStore.getState().toast?.message).toBe('Second');
    expect(useAppStore.getState().toastLeaving).toBe(false);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(useAppStore.getState().toast).toBeNull();
  });
});

describe('utils/motion', () => {
  it('falls back to the tokens of index.css when the page has no stylesheet', () => {
    expect(duration('--duration-exit')).toBe(120);
    expect(duration('--duration-sheet')).toBe(280);
    expect(ease('--ease-out')).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
  });
});
