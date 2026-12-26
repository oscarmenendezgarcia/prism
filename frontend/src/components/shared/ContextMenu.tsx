/**
 * Generic context menu rendered via createPortal.
 * Positions itself relative to the trigger element's viewport coordinates.
 * ADR-002 §5 rule 4: context menu uses portal with absolute positioning.
 *
 * It grows from the control that opened it (transform-origin at the anchor's centre), and it is a
 * real menu for the keyboard: focus goes to its first item, ↑/↓/Home/End move through the items,
 * Tab or Escape close it, and focus goes back to whatever opened it.
 */

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useClosesOnBack } from '@/hooks/useClosesOnBack';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: string;
  danger?: boolean;
  disabled?: boolean;
}

interface ContextMenuProps {
  open: boolean;
  anchorRect: DOMRect | null;
  items: ContextMenuItem[];
  onSelect: (id: string) => void;
  onClose: () => void;
  /** Line up with the right edge of the anchor, for one at the right of the screen. */
  alignEnd?: boolean;
  /** Who or what the menu is about, above its items. */
  heading?: React.ReactNode;
}

const ITEM_SELECTOR = '[role="menuitem"]:not(:disabled)';

export function ContextMenu({ open, anchorRect, items, onSelect, onClose, alignEnd = false, heading }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const shown = open && anchorRect !== null;

  useClosesOnBack(shown, onClose);

  // Close on outside click — with the same condition as the render and Escape, so an "open" menu
  // with no anchor neither listens for clicks nor swallows the key.
  useEffect(() => {
    if (!shown) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    // Delay so the click that opened the menu doesn't immediately close it
    const id = setTimeout(() => document.addEventListener('click', handler), 0);
    return () => {
      clearTimeout(id);
      document.removeEventListener('click', handler);
    };
  }, [shown, onClose]);

  // Close on Escape: only the menu. On the window, capturing, before any dialog under it (a modal,
  // the issue's detail) hears it on the document and closes too. A dialog above the menu owns the
  // key while it is up: the event goes to it, not to the menu behind it.
  useEffect(() => {
    if (!shown) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as Element | null;
      // A dialog above the menu owns the key. The menu is portalled to body, so it is never a
      // descendant of one — the second half only stands if that ever changes.
      if (target?.closest?.('[aria-modal="true"]') && !menuRef.current?.contains(target)) return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [shown, onClose]);

  // Focus: into the menu when it opens, back to what opened it when it closes — unless the
  // focus already went somewhere else on purpose (a dialog an item opened, a field clicked).
  useEffect(() => {
    if (!shown) return undefined;
    // What opened it: the focused control, or — Safari does not focus a button it clicks — the
    // control under the middle of the anchor.
    const focusedNow = document.activeElement instanceof HTMLElement
      && document.activeElement !== document.body && document.activeElement !== document.documentElement
      ? document.activeElement : null;
    const underAnchor = anchorRect
      ? document.elementFromPoint?.(anchorRect.left + anchorRect.width / 2, anchorRect.top + anchorRect.height / 2)
        ?.closest<HTMLElement>('button, a[href], [tabindex]:not([tabindex="-1"])')
      : null;
    const opener = focusedNow ?? underAnchor ?? null;
    menuRef.current?.querySelector<HTMLElement>(ITEM_SELECTOR)?.focus();
    const menu = menuRef.current;
    return () => {
      const focused = document.activeElement;
      const lost = !focused || focused === document.body || focused === document.documentElement
        || Boolean(menu?.contains(focused));
      if (lost && opener?.isConnected) opener.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening, with its anchor then
  }, [shown]);

  if (!shown) return null;

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      onClose();
      return;
    }
    const all = Array.from(menuRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? []);
    if (all.length === 0) return;
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? all[(at + 1) % all.length]
      : e.key === 'ArrowUp' ? all[at <= 0 ? all.length - 1 : at - 1]
      : e.key === 'Home' ? all[0]
      : e.key === 'End' ? all[all.length - 1]
      : null;
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  // It grows from the middle of the control that opened it, not from its own centre.
  const fromAnchor = `${Math.round(anchorRect.width / 2)}px`;
  const style: React.CSSProperties = {
    position: 'fixed',
    top: anchorRect.bottom + 4,
    ...(alignEnd ? { right: document.documentElement.clientWidth - anchorRect.right } : { left: anchorRect.left }),
    transformOrigin: alignEnd ? `calc(100% - ${fromAnchor}) top` : `${fromAnchor} top`,
    zIndex: 150,
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      style={style}
      onKeyDown={onKeyDown}
      className="bg-surface-elevated rounded-2xl shadow-lg p-1.5 min-w-[180px] animate-pop-in"
    >
      {heading && <div className="px-3 py-2 mb-1 border-b border-border-subtle">{heading}</div>}
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          onClick={() => {
            onClose();
            onSelect(item.id);
          }}
          className={`w-full flex items-center gap-2 px-3 py-2 min-h-9 rounded-xl text-sm text-left transition-colors duration-fast outline-none
            ${item.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}
            ${item.danger && !item.disabled ? 'text-error hover:bg-error-container focus-visible:bg-error-container' : 'text-text-primary hover:bg-surface-variant focus-visible:bg-surface-variant'}
          `}
        >
          {item.icon && (
            <span className="material-symbols-outlined text-base leading-none" aria-hidden="true">
              {item.icon}
            </span>
          )}
          {item.label}
        </button>
      ))}
    </div>,
    document.body
  );
}
