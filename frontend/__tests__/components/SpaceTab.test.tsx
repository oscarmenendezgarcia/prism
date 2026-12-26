/**
 * Unit tests for SpaceTab component.
 *
 * Covers: active/inactive visual states, aria-selected, data-space-id,
 * click handlers, kebab click isolation, refCb wiring, title attribute.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SpaceTab } from '../../src/components/layout/SpaceTab';
import type { Space } from '../../src/types';

function makeSpace(overrides?: Partial<Space>): Space {
  return {
    id: 'space-1',
    name: 'General',
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('SpaceTab — active state', () => {
  it('renders the space name', () => {
    render(
      <SpaceTab
        space={makeSpace()}
        active={true}
        onSelect={vi.fn()}
        onKebab={vi.fn()}
      />,
    );
    expect(screen.getByText('General')).toBeInTheDocument();
  });

  it('active tab has aria-selected="true"', () => {
    render(
      <SpaceTab
        space={makeSpace()}
        active={true}
        onSelect={vi.fn()}
        onKebab={vi.fn()}
      />,
    );
    const tab = screen.getByRole('tab', { name: /general/i });
    expect(tab).toHaveAttribute('aria-selected', 'true');
  });

  it('active tab has data-space-id', () => {
    render(
      <SpaceTab
        space={makeSpace({ id: 'abc' })}
        active={true}
        onSelect={vi.fn()}
        onKebab={vi.fn()}
      />,
    );
    const tab = screen.getByRole('tab', { name: /general/i });
    expect(tab).toHaveAttribute('data-space-id', 'abc');
  });

  it('active tab has title attribute with full name', () => {
    render(
      <SpaceTab
        space={makeSpace({ name: 'related-tags-motive' })}
        active={true}
        onSelect={vi.fn()}
        onKebab={vi.fn()}
      />,
    );
    const tab = screen.getByRole('tab');
    expect(tab).toHaveAttribute('title', 'related-tags-motive');
  });

  it('the options of the active tab, the way to its settings, take a finger', () => {
    render(<SpaceTab space={makeSpace()} active onSelect={vi.fn()} onKebab={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^Options for / }).className).toContain('pointer-coarse:touch-hit');
  });

  it('active tab is the title of the page: large, bold and first', () => {
    render(
      <SpaceTab
        space={makeSpace()}
        active={true}
        onSelect={vi.fn()}
        onKebab={vi.fn()}
      />,
    );
    const tab = screen.getByRole('tab');
    expect(tab.className).toContain('font-extrabold');
    expect(tab.className).toContain('sm:text-[28px]');
    // First by its place in the DOM (SpaceTabs), not by CSS order, which the keyboard does not follow.
    expect(tab.className).not.toContain('-order-1');
  });

  it('active tab has no chip around it', () => {
    render(
      <SpaceTab
        space={makeSpace()}
        active={true}
        onSelect={vi.fn()}
        onKebab={vi.fn()}
      />,
    );
    const tab = screen.getByRole('tab');
    expect(tab.className).not.toContain('bg-primary-container');
  });
});

describe('SpaceTab — inactive state', () => {
  it('inactive tab has aria-selected="false"', () => {
    render(
      <SpaceTab
        space={makeSpace()}
        active={false}
        onSelect={vi.fn()}
        onKebab={vi.fn()}
      />,
    );
    const tab = screen.getByRole('tab');
    expect(tab).toHaveAttribute('aria-selected', 'false');
  });

  it('inactive tab does not apply bg-primary-container', () => {
    render(
      <SpaceTab
        space={makeSpace()}
        active={false}
        onSelect={vi.fn()}
        onKebab={vi.fn()}
      />,
    );
    const tab = screen.getByRole('tab');
    expect(tab.className).not.toContain('bg-primary-container');
  });

  it('inactive tab is grey type beside the title', () => {
    render(
      <SpaceTab
        space={makeSpace()}
        active={false}
        onSelect={vi.fn()}
        onKebab={vi.fn()}
      />,
    );
    const tab = screen.getByRole('tab');
    expect(tab.className).toContain('text-text-tertiary');
    expect(tab.className).toContain('text-[15px]');
  });
});

describe('SpaceTab — click handlers', () => {
  it('calls onSelect with the space when tab is clicked', () => {
    const onSelect = vi.fn();
    const space = makeSpace();
    render(
      <SpaceTab
        space={space}
        active={false}
        onSelect={onSelect}
        onKebab={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('tab'));
    expect(onSelect).toHaveBeenCalledWith(space);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('calls onKebab when the kebab span is clicked', () => {
    const onKebab = vi.fn();
    render(
      <SpaceTab
        space={makeSpace({ id: 'test-space' })}
        active={false}
        onSelect={vi.fn()}
        onKebab={onKebab}
      />,
    );
    const kebab = screen.getByTitle('Space options');
    fireEvent.click(kebab);
    expect(onKebab).toHaveBeenCalledTimes(1);
    // First arg is the event, second is the space id
    expect(onKebab.mock.calls[0][1]).toBe('test-space');
  });

  it('kebab click does not trigger onSelect (stopPropagation)', () => {
    const onSelect = vi.fn();
    render(
      <SpaceTab
        space={makeSpace()}
        active={false}
        onSelect={onSelect}
        onKebab={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTitle('Space options'));
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('SpaceTab — ref callback', () => {
  it('calls refCb with the tab element when mounted', () => {
    const refCb = vi.fn();
    render(
      <SpaceTab
        space={makeSpace()}
        active={false}
        onSelect={vi.fn()}
        onKebab={vi.fn()}
        refCb={refCb}
      />,
    );
    expect(refCb).toHaveBeenCalledWith(expect.any(HTMLDivElement));
  });
});

describe('SpaceTab — keyboard activation', () => {
  it('calls onSelect when Enter is pressed on the tab', () => {
    const onSelect = vi.fn();
    const space = makeSpace();
    render(
      <SpaceTab space={space} active={false} onSelect={onSelect} onKebab={vi.fn()} />,
    );
    fireEvent.keyDown(screen.getByRole('tab'), { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(space);
  });

  it('calls onSelect when Space is pressed on the tab', () => {
    const onSelect = vi.fn();
    const space = makeSpace();
    render(
      <SpaceTab space={space} active={false} onSelect={onSelect} onKebab={vi.fn()} />,
    );
    fireEvent.keyDown(screen.getByRole('tab'), { key: ' ' });
    expect(onSelect).toHaveBeenCalledWith(space);
  });

  it('is focusable (tabIndex=0)', () => {
    render(<SpaceTab space={makeSpace()} active={false} onSelect={vi.fn()} onKebab={vi.fn()} />);
    expect(screen.getByRole('tab')).toHaveAttribute('tabindex', '0');
  });
});
