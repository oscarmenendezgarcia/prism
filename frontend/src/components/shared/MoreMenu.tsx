/**
 * The «…» of a thing: its button, and the menu with what can be done to it. Whatever deletes goes last,
 * under a line.
 */

import { useCallback, useState } from 'react';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';

interface MoreMenuProps {
  /** What the button and its menu are called: «More for SPR-8». */
  label: string;
  items: ContextMenuItem[];
  onSelect: (id: string) => void;
}

export function MoreMenu({ label, items, onSelect }: MoreMenuProps) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const close = useCallback(() => setAnchor(null), []);

  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        data-testid="more"
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect())}
        className="flex items-center justify-center w-8 h-8 max-sm:touch-hit pointer-coarse:touch-hit flex-shrink-0 rounded-full text-text-secondary hover:bg-surface-variant hover:text-text-primary aria-expanded:bg-surface-variant aria-expanded:text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press"
      >
        <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">more_horiz</span>
      </button>
      <ContextMenu label={label} open={!!anchor} anchorRect={anchor} alignEnd items={items} onSelect={onSelect} onClose={close} />
    </>
  );
}
