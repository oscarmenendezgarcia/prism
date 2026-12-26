/**
 * Keeps in an element, as --visible-top and --visible-height, the part of the window that the
 * phone's keyboard leaves in sight. On the iPhone the keyboard goes over the page without resizing
 * it, and only the visual viewport knows. Someone who zooms in is not a keyboard: the zoom is undone.
 *
 * Set on the element because only the browser knows these numbers; `top-in-sight` (index.css) and
 * the heights of what follows the keyboard (the ⌘K bar, the open issue) use them.
 */

import { useLayoutEffect, type RefObject } from 'react';

export function useVisibleArea(ref: RefObject<HTMLElement | null>, on: boolean): void {
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const element = ref.current;
    if (!on || !viewport || !element) return;
    const inSight = () => viewport.height * viewport.scale;
    const follow = () => {
      element.style.setProperty('--visible-top', `${viewport.scale === 1 ? viewport.offsetTop : 0}px`);
      element.style.setProperty('--visible-height', `${inSight()}px`);
    };
    let height = inSight();
    const resize = () => {
      follow();
      // What got shorter must not hide the field being typed in.
      if (inSight() < height && element.contains(document.activeElement)) {
        document.activeElement?.scrollIntoView({ block: 'nearest' });
      }
      height = inSight();
    };
    follow();
    viewport.addEventListener('resize', resize);
    viewport.addEventListener('scroll', follow);
    return () => {
      viewport.removeEventListener('resize', resize);
      viewport.removeEventListener('scroll', follow);
      element.style.removeProperty('--visible-top');
      element.style.removeProperty('--visible-height');
    };
  }, [ref, on]);
}
