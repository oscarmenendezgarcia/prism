/** The part of the window the phone's keyboard leaves in sight, for what is typed in over it. */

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
    const reveal = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(<Modal open onClose={() => {}} atTop><input aria-label="Field" /></Modal>);
    screen.getByLabelText('Field').focus();
    change({ height: 350, offsetTop: 100, scale: 2 });
    expect(seen()).toEqual(['0px', '700px']);
    expect(reveal).not.toHaveBeenCalled();
    reveal.mockRestore();
  });

  it('keeps the field being typed in in sight when the keyboard takes room, and only then', () => {
    const reveal = vi.spyOn(Element.prototype, 'scrollIntoView');
    const change = phone(700);
    render(<Modal open onClose={() => {}} atTop><input aria-label="Field" /></Modal>);
    const field = screen.getByLabelText('Field');
    field.focus();
    change({ height: 360 });
    expect(reveal.mock.contexts).toEqual([field]);
    change({ height: 700 });
    expect(reveal).toHaveBeenCalledTimes(1);
    reveal.mockRestore();
  });

  it('leaves the other dialogs alone', () => {
    phone(700);
    render(<Modal open onClose={() => {}}>x</Modal>);
    expect(seen()).toEqual(['', '']);
  });
});
