import { useEffect, useRef, type RefObject } from 'react';
import { overlayOpened } from '@/utils/backHistory';

/**
 * While something is open over the rest, the browser's Back closes it.
 * @param root - Where to look for something written and not sent, which asks first. Not for what keeps it.
 */
export function useClosesOnBack(open: boolean, onClose: () => void, root?: RefObject<HTMLElement | null>): void {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => (open ? overlayOpened(() => close.current(), () => root?.current ?? null) : undefined), [open, root]);
}
