/**
 * Generic context menu rendered via createPortal.
 * Positions itself relative to the trigger element's viewport coordinates.
 * ADR-002 §5 rule 4: context menu uses portal with absolute positioning.
 *
 * It grows from the control that opened it (transform-origin at the anchor's centre), always whole on
 * the screen if it fits there, and it closes when what is under it moves. It is a real menu for the
 * keyboard: focus goes to its first item, ↑/↓/Home/End move through the items,
 * Tab or Escape close it, and focus goes back to whatever opened it.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useClosesOnBack } from '@/hooks/useClosesOnBack';
import { useNoStrayTaps } from '@/hooks/useNoStrayTaps';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: string;
  danger?: boolean;
  disabled?: boolean;
  /** A heading above it, for it and those after it. */
  group?: string;
  /** What it is called, when its label says nothing without the heading of its group. */
  name?: string;
  /** One of several, and whether it is the one now. */
  checked?: boolean;
  /** The colour of a status, in place of an icon. */
  dot?: string;
  /** A line above it. */
  separated?: boolean;
}

interface ContextMenuProps {
  open: boolean;
  anchorRect: DOMRect | null;
  items: ContextMenuItem[];
  onSelect: (id: string) => void;
  onClose: () => void;
  /** What the menu is called, for a screen reader. */
  label?: string;
  /** Line up with the right edge of the anchor, for one at the right of the screen. */
  alignEnd?: boolean;
  /** Who or what the menu is about, above its items. */
  heading?: React.ReactNode;
  /** A choice made in the menu itself, below its items: each of its buttons, a menuitemradio. */
  foot?: React.ReactNode;
}

const ITEM_SELECTOR = ':is([role="menuitem"], [role="menuitemradio"]):not(:disabled)';

/** Between the menu and its anchor; and between it and the edge of the screen, as its max-w and max-h leave. */
const GAP = 4;
const EDGE = 8;

/** Below its anchor; without room there, above it; without room in either, over it. Never off the screen. */
function placeOf(menu: HTMLElement, anchor: DOMRect, alignEnd: boolean) {
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  const below = anchor.bottom + GAP;
  const above = anchor.top - GAP - height;
  const fitsBelow = below + height <= innerHeight - EDGE;
  const covers = !fitsBelow && above < EDGE;
  const top = fitsBelow ? below : covers ? innerHeight - EDGE - height : above;
  const left = Math.max(EDGE, Math.min(alignEnd ? anchor.right - width : anchor.left, innerWidth - EDGE - width));
  // It grows from the control that opened it, not from its own centre.
  const origin = covers ? `${Math.round(anchor.top + anchor.height / 2 - top)}px` : fitsBelow ? 'top' : 'bottom';
  return { covers, style: { top, left, transformOrigin: `${Math.round(anchor.left + anchor.width / 2 - left)}px ${origin}` } };
}

/** The press that closes a menu does not also open the card behind it. On another control, it does what it says. */
function onlyCloses(pressed: Element) {
  if (pressed.closest('button, a[href], input, select, textarea, label, summary, [role="tab"]')) return;
  const swallow = (e: MouseEvent) => e.stopPropagation();
  window.addEventListener('click', swallow, { capture: true, once: true });
  // That press may have ended in no click, as when it scrolls: what comes next is another.
  const stop = () => window.removeEventListener('click', swallow, true);
  for (const next of ['pointerdown', 'keydown']) window.addEventListener(next, stop, { capture: true, once: true });
}

export function ContextMenu({ open, anchorRect, items, onSelect, onClose, label, alignEnd = false, heading, foot }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const shown = open && anchorRect !== null;
  const [place, setPlace] = useState<ReturnType<typeof placeOf> | null>(null);
  // Over its own button, the second tap of a double one would choose what is now under the finger.
  const ignoreStrayTaps = useNoStrayTaps(String(shown));

  useClosesOnBack(shown, onClose);

  useLayoutEffect(() => {
    if (shown && menuRef.current) setPlace(placeOf(menuRef.current, anchorRect, alignEnd));
  }, [shown, anchorRect, alignEnd]);

  // Close on a press outside, and when what it hangs from moves — with the same condition as the
  // render and Escape, so an "open" menu with no anchor neither listens nor swallows the key.
  // Capturing, so that what keeps its clicks to itself (another «…», a dialog) closes it too: there is
  // never more than one. Not on the button that opened it, whose click closes it.
  useEffect(() => {
    if (!shown) return;
    const onPress = (e: PointerEvent) => {
      const pressed = e.target as Element;
      if (menuRef.current?.contains(pressed) || pressed.closest('[aria-haspopup="menu"][aria-expanded="true"]')) return;
      onClose();
      onlyCloses(pressed);
    };
    // Not when only the height changes, nor for what scrolls with it: that is the keyboard of a phone,
    // going as the menu takes the focus.
    const width = innerWidth;
    let height = window.visualViewport?.height;
    const onMoved = (e: Event) => {
      const before = height;
      height = window.visualViewport?.height;
      if (height === before && !menuRef.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', onPress, true);
    const onResize = () => { if (innerWidth !== width) onClose(); };
    document.addEventListener('scroll', onMoved, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
      document.removeEventListener('scroll', onMoved, true);
      window.removeEventListener('resize', onResize);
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
      if (lost && opener?.isConnected) opener.focus({ preventScroll: true });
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
    const next = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? all[(at + 1) % all.length]
      : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? all[at <= 0 ? all.length - 1 : at - 1]
      : e.key === 'Home' ? all[0]
      : e.key === 'End' ? all[all.length - 1]
      : null;
    if (!next) return;
    e.preventDefault();
    // Not also for what it hangs from: Alt+↑ and Alt+↓ move the card.
    e.stopPropagation();
    next.focus();
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      style={place?.style}
      onKeyDown={onKeyDown}
      onClickCapture={place?.covers ? ignoreStrayTaps : undefined}
      className="fixed z-[150] bg-surface-elevated rounded-2xl shadow-lg p-1.5 min-w-[200px] max-w-[min(20rem,calc(100vw-1rem))] max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain animate-pop-in"
    >
      {heading && <div className="px-3 py-2 mb-1 border-b border-border-subtle">{heading}</div>}
      {items.map((item) => (
        <React.Fragment key={item.id}>
        {item.separated && <div role="separator" className="h-px m-1.5 bg-border-subtle" />}
        {item.group && <p aria-hidden="true" className="px-3 pt-1.5 pb-1 text-xs font-medium text-text-secondary">{item.group}</p>}
        <button
          type="button"
          role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={item.checked}
          aria-label={item.name}
          disabled={item.disabled}
          onClick={() => {
            onClose();
            onSelect(item.id);
          }}
          className={`w-full flex items-center gap-2 px-3 py-2 min-h-9 pointer-coarse:min-h-touch rounded-xl text-sm text-left transition-colors duration-fast outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary
            ${item.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}
            ${item.danger && !item.disabled ? 'text-error hover:bg-error-container focus-visible:bg-error-container' : 'text-text-primary hover:bg-surface-variant focus-visible:bg-surface-variant'}
          `}
        >
          {item.dot && <span className={`w-[9px] h-[9px] mx-[3.5px] rounded-full flex-shrink-0 ${item.dot}`} aria-hidden="true" />}
          {item.icon && (
            <span className="material-symbols-outlined text-base leading-none" aria-hidden="true">
              {item.icon}
            </span>
          )}
          <span className="flex-1 min-w-0 truncate">{item.label}</span>
          {item.checked && <span className="material-symbols-outlined text-lg leading-none text-on-primary-container" aria-hidden="true">check</span>}
        </button>
        </React.Fragment>
      ))}
      {foot && <div className="mt-1.5 pt-1.5 border-t border-border-subtle">{foot}</div>}
    </div>,
    document.body
  );
}
