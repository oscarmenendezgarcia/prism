/**
 * Keeps in an element, as --visible-top and --visible-height, the part of the window that the
 * phone's keyboard leaves in sight. On the iPhone the keyboard goes over the page without resizing
 * it, and only the visual viewport knows. Someone who zooms in is not a keyboard: the zoom is undone.
 *
 * Set on the element because only the browser knows these numbers; the classes that use them are
 * in Modal.
 */

import { useLayoutEffect, type RefObject } from 'react';

export function useVisibleArea(ref: RefObject<HTMLElement | null>, on: boolean): void {
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const element = ref.current;
    if (!on || !viewport || !element) return;
    const follow = () => {
      element.style.setProperty('--visible-top', `${viewport.scale === 1 ? viewport.offsetTop : 0}px`);
      element.style.setProperty('--visible-height', `${viewport.height * viewport.scale}px`);
    };
    follow();
    viewport.addEventListener('resize', follow);
    viewport.addEventListener('scroll', follow);
    return () => {
      viewport.removeEventListener('resize', follow);
      viewport.removeEventListener('scroll', follow);
    };
  }, [ref, on]);
}
