/** The part of the window the phone's keyboard leaves in sight, for the ⌘K bar. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { Modal } from '../../src/components/shared/Modal';

/** What the phone says of the window: jsdom has no visual viewport. */
function phone(height: number) {
  const viewport = Object.assign(new EventTarget(), { height, offsetTop: 0, scale: 1 });
  vi.stubGlobal('visualViewport', viewport);
  return (change: Partial<typeof viewport>) => act(() => {
    Object.assign(viewport, change);
    viewport.dispatchEvent(new Event('resize'));
  });
}
const seen = () => {
  const { style } = screen.getByRole('dialog');
  return [style.getPropertyValue('--visible-top'), style.getPropertyValue('--visible-height')];
};

afterEach(() => { vi.unstubAllGlobals(); });

describe('useVisibleArea', () => {
  it('follows the keyboard as it comes and goes', () => {
    const change = phone(700);
    render(<Modal open onClose={() => {}} atTop>x</Modal>);
    expect(seen()).toEqual(['0px', '700px']);
    change({ height: 360, offsetTop: 40 });
    expect(seen()).toEqual(['40px', '360px']);
    change({ height: 700, offsetTop: 0 });
    expect(seen()).toEqual(['0px', '700px']);
  });

  it('does not shrink the dialog for someone who zooms in', () => {
    const change = phone(700);
    render(<Modal open onClose={() => {}} atTop>x</Modal>);
    change({ height: 350, offsetTop: 100, scale: 2 });
    expect(seen()).toEqual(['0px', '700px']);
  });

  it('leaves the other dialogs alone', () => {
    phone(700);
    render(<Modal open onClose={() => {}}>x</Modal>);
    expect(seen()).toEqual(['', '']);
  });
});
