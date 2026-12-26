/**
 * Whether a media query matches, following it as the window changes. For layouts that differ in
 * structure, not only in style: rendering one tree instead of hiding the other keeps ids unique.
 */

import { useSyncExternalStore } from 'react';

/** From here up, there is room for a column beside the main one. */
export const WIDE_LAYOUT = '(min-width: 1024px)';

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener?.('change', onChange);
      return () => list?.removeEventListener?.('change', onChange);
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}
