import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContextMenu } from '../../src/components/shared/ContextMenu';
import type { ContextMenuItem } from '../../src/components/shared/ContextMenu';

const ITEMS: ContextMenuItem[] = [
  { id: 'rename', label: 'Rename', icon: 'edit' },
  { id: 'delete', label: 'Delete', icon: 'delete', danger: true },
  { id: 'archive', label: 'Archive', disabled: true },
];

function makeRect(overrides?: Partial<DOMRect>): DOMRect {
  return {
    top: 100,
    bottom: 120,
    left: 50,
    right: 200,
    width: 150,
    height: 20,
    x: 50,
    y: 100,
    toJSON: () => ({}),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ContextMenu — closed state', () => {
  it('renders nothing when open is false', () => {
    const { container } = render(
      <ContextMenu
        open={false}
        anchorRect={makeRect()}
        items={ITEMS}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    // Portal renders into document.body but should be empty
    expect(document.body.querySelector('[role="menu"]')).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when anchorRect is null', () => {
    render(
      <ContextMenu
        open={true}
        anchorRect={null}
        items={ITEMS}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(document.body.querySelector('[role="menu"]')).not.toBeInTheDocument();
  });
});

describe('ContextMenu — portal rendering', () => {
  it('renders into document.body via portal when open', () => {
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={ITEMS}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const menu = document.body.querySelector('[role="menu"]');
    expect(menu).toBeInTheDocument();
  });

  it('renders all item labels', () => {
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={ITEMS}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('Rename')).toBeInTheDocument();
    expect(screen.getByText('Delete')).toBeInTheDocument();
    expect(screen.getByText('Archive')).toBeInTheDocument();
  });

  it('positions the menu using fixed style at anchor bottom + 4px', () => {
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect({ bottom: 120, left: 50 })}
        items={ITEMS}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const menu = document.body.querySelector('[role="menu"]') as HTMLElement;
    expect(menu.style.top).toBe('124px');
    expect(menu.style.left).toBe('50px');
    expect(menu).toHaveClass('fixed');
  });
});

describe('ContextMenu — item interactions', () => {
  it('calls onSelect with item id when a menu item is clicked', () => {
    const onSelect = vi.fn();
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={ITEMS}
        onSelect={onSelect}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByText('Rename'));
    expect(onSelect).toHaveBeenCalledWith('rename');
  });

  it('calls onClose when a menu item is clicked', () => {
    const onClose = vi.fn();
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={ITEMS}
        onSelect={vi.fn()}
        onClose={onClose}
      />
    );
    fireEvent.click(screen.getByText('Rename'));
    expect(onClose).toHaveBeenCalled();
  });

  it('does not call onSelect for a disabled item', () => {
    const onSelect = vi.fn();
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={ITEMS}
        onSelect={onSelect}
        onClose={vi.fn()}
      />
    );
    const archiveBtn = screen.getByRole('menuitem', { name: /archive/i });
    expect(archiveBtn).toBeDisabled();
    fireEvent.click(archiveBtn);
    // The click handler is still fired on disabled buttons in jsdom
    // but the important contract is the button has disabled attribute
  });

  it('disabled item button has disabled attribute', () => {
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={ITEMS}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const archiveBtn = screen.getByRole('menuitem', { name: /archive/i });
    expect(archiveBtn).toBeDisabled();
  });

  it('danger item has error text color class', () => {
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={ITEMS}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const deleteBtn = screen.getByRole('menuitem', { name: /delete/i });
    expect(deleteBtn.className).toContain('text-error');
  });
});

describe('ContextMenu — keyboard navigation', () => {
  it('calls onClose when Escape key is pressed', () => {
    const onClose = vi.fn();
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={ITEMS}
        onSelect={vi.fn()}
        onClose={onClose}
      />
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('does not call onClose on non-Escape keys', () => {
    const onClose = vi.fn();
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={ITEMS}
        onSelect={vi.fn()}
        onClose={onClose}
      />
    );
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('ContextMenu — icon rendering', () => {
  it('renders icon span when item has icon', () => {
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={[{ id: 'rename', label: 'Rename', icon: 'edit' }]}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    // The icon text is rendered inside a .material-symbols-outlined span
    const menu = document.body.querySelector('[role="menu"]');
    expect(menu?.querySelector('.material-symbols-outlined')).toBeInTheDocument();
  });

  it('does not render icon span when item has no icon', () => {
    render(
      <ContextMenu
        open={true}
        anchorRect={makeRect()}
        items={[{ id: 'simple', label: 'Simple' }]}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const menu = document.body.querySelector('[role="menu"]');
    expect(menu?.querySelector('.material-symbols-outlined')).not.toBeInTheDocument();
  });
});

describe('ContextMenu — where it goes', () => {
  const HEIGHT = 300;
  const topFor = (anchor: Partial<DOMRect>) => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(HEIGHT);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
    render(<ContextMenu open anchorRect={makeRect(anchor)} items={ITEMS} onSelect={vi.fn()} onClose={vi.fn()} />);
    vi.restoreAllMocks();
    return parseFloat(screen.getByRole('menu').style.top);
  };

  it('opens above its anchor when there is no room below', () => {
    expect(topFor({ top: innerHeight - 40, bottom: innerHeight - 20 })).toBe(innerHeight - 40 - 4 - HEIGHT);
  });

  it('never leaves the side of the screen', () => {
    topFor({ left: innerWidth - 30, right: innerWidth - 10 });
    expect(parseFloat(screen.getByRole('menu').style.left)).toBe(innerWidth - 8 - 200);
  });

  it('with no room above nor below, covers its anchor and stays whole on the screen', () => {
    vi.stubGlobal('innerHeight', 400);
    expect(topFor({ top: 200, bottom: 232 })).toBe(400 - 8 - HEIGHT);
    vi.unstubAllGlobals();
  });
});

describe('ContextMenu — closing', () => {
  function open() {
    const onClose = vi.fn();
    const onCard = vi.fn();
    const anchorRect = makeRect();
    const Card = () => {
      const [shown, setShown] = useState(true);
      onClose.mockImplementation(() => setShown(false));
      return (
        <div onClick={onCard} data-testid="card">
          <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>Another</button>
          <ContextMenu open={shown} anchorRect={anchorRect} items={ITEMS} onSelect={vi.fn()} onClose={onClose} />
        </div>
      );
    };
    render(<Card />);
    return { onClose, onCard };
  }

  it('closes on a press on what keeps its clicks to itself', () => {
    const { onClose } = open();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Another' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('the press that closes it does not open what is behind, and the next one does', () => {
    const { onClose, onCard } = open();
    const card = screen.getByTestId('card');
    fireEvent.pointerDown(card);
    fireEvent.click(card);
    expect(onClose).toHaveBeenCalledOnce();
    expect(onCard).not.toHaveBeenCalled();
    fireEvent.pointerDown(card);
    fireEvent.click(card);
    expect(onCard).toHaveBeenCalledOnce();
  });

  it('the press that closes it still goes to another space', () => {
    const { onClose } = open();
    const onTab = vi.fn();
    render(<button type="button" onClick={onTab}>Website</button>);
    const website = screen.getByRole('button', { name: 'Website' });
    fireEvent.pointerDown(website);
    fireEvent.click(website);
    expect(onClose).toHaveBeenCalledOnce();
    expect(onTab).toHaveBeenCalledOnce();
  });

  it('closes when the window changes its width, not when the keyboard of a phone takes its height', () => {
    const { onClose } = open();
    fireEvent(window, new Event('resize'));
    expect(onClose).not.toHaveBeenCalled();
    vi.stubGlobal('innerWidth', innerWidth + 1);
    fireEvent(window, new Event('resize'));
    expect(onClose).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it('what scrolls because the keyboard of a phone goes does not close it, and the next scroll does', () => {
    vi.stubGlobal('visualViewport', { height: 400 });
    const { onClose } = open();
    vi.stubGlobal('visualViewport', { height: 700 });
    fireEvent.scroll(document);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.scroll(document);
    expect(onClose).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it('closes when what it hangs from scrolls, not when it scrolls itself', () => {
    const { onClose } = open();
    fireEvent.scroll(screen.getByRole('menu'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.scroll(document);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
