import { useEffect, useRef, type RefObject } from 'react';
import { useClosesOnBack } from './useClosesOnBack';

/**
 * Closes what a button opens, while it is open: on a press outside of `root` and of the menus opened
 * from it, which are drawn in the body; or on Escape or the browser's Back, which give the focus back to
 * the button.
 */
export function useDismiss(open: boolean, onClose: () => void, root: RefObject<HTMLElement | null>, button: RefObject<HTMLElement | null>): void {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useClosesOnBack(open, () => { onClose(); button.current?.focus(); });
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e: PointerEvent) => {
      const pressed = e.target as Element;
      if (!root.current?.contains(pressed) && !pressed.closest('[role="menu"]')) close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close.current();
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, root, button]);
}
