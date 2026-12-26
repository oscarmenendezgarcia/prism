/**
 * Keeps the keyboard inside a layer — the detail of an issue, the page of an artifact, a sheet —
 * while it is open: Tab past the last control goes back to the first, and Shift+Tab the other way.
 * From the layer itself, or from anywhere outside it, Tab goes to its first control and Shift+Tab
 * to its last; but not from a layer above it — a modal, a menu — which keeps its own keyboard.
 */

import { useEffect, type RefObject } from 'react';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'video[controls]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function useFocusTrap(containerRef: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    if (!active || !containerRef.current) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !containerRef.current) return;

      const focusable = Array.from(
        containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      ).filter((el) => el.getClientRects().length > 0);   // hidden inputs and other tabs are not stops
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      const focused = document.activeElement;
      if (focused && !containerRef.current.contains(focused) && focused.closest('[aria-modal="true"], [role="menu"]')) return;
      const outside = !focused || focused === containerRef.current || !containerRef.current.contains(focused);

      if (e.shiftKey) {
        if (outside || focused === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (outside || focused === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [active, containerRef]);
}
