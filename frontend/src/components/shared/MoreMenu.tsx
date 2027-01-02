/**
 * A button that opens a menu, and the «…» of a thing: the menu with what can be done to it. Whatever
 * deletes goes last, under a line.
 */

import { useCallback, useState, type ReactNode, type Ref } from 'react';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';

interface MoreMenuProps {
  /** What the button and its menu are called: «More for SPR-8». */
  label: string;
  items: ContextMenuItem[];
  onSelect: (id: string) => void;
}

interface MenuButtonProps extends MoreMenuProps {
  ref?: Ref<HTMLButtonElement>;
  disabled?: boolean;
  /** Left out, its menu lines up with its right edge. */
  alignEnd?: boolean;
  className: string;
  testId: string;
  children: ReactNode;
}

export function MenuButton({ ref, label, items, onSelect, disabled, alignEnd = true, className, testId, children }: MenuButtonProps) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const close = useCallback(() => setAnchor(null), []);

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        disabled={disabled}
        data-testid={testId}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect())}
        className={className}
      >
        {children}
      </button>
      <ContextMenu label={label} open={!!anchor} anchorRect={anchor} alignEnd={alignEnd} items={items} onSelect={onSelect} onClose={close} />
    </>
  );
}

export function MoreMenu(props: MoreMenuProps) {
  return (
    <MenuButton
      {...props}
      testId="more"
      className="flex items-center justify-center w-8 h-8 max-sm:touch-hit pointer-coarse:touch-hit flex-shrink-0 rounded-full text-text-secondary hover:bg-surface-variant hover:text-text-primary aria-expanded:bg-surface-variant aria-expanded:text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press"
    >
      <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">more_horiz</span>
    </MenuButton>
  );
}
