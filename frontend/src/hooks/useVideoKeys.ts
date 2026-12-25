/**
 * The keys of a video, anywhere in its page: Space plays it and the arrows move it. What is
 * focused goes first: a button has its own use for Space, a field for all of them. So does a
 * dialog over the page.
 */

import { useEffect, useRef, type RefObject } from 'react';
import type { VideoPlayer } from '@/hooks/useVideo';
import { isUnderDialog } from '@/utils/dialogs';

/** What an arrow moves it. */
const SKIP_S = 5;
const ARROWS: Record<string, number> = { ArrowLeft: -SKIP_S, ArrowRight: SKIP_S };

export function useVideoKeys(page: RefObject<HTMLElement | null>, { video, toggle, seek }: VideoPlayer, onKey: () => void) {
  const listener = useRef<(e: KeyboardEvent) => void>(() => {});
  listener.current = (e) => {
    if (isUnderDialog(page.current)) return;
    onKey();
    const at = e.target as HTMLElement;
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || at.closest('textarea, input:not([type="range"])')) return;
    if (e.key === ' ' && !at.closest('button, a')) {
      e.preventDefault();
      // Held down, it is still one press.
      if (!e.repeat) toggle();
    } else if (e.key in ARROWS && !at.closest('input')) {
      e.preventDefault();
      seek((video.current?.currentTime ?? 0) + ARROWS[e.key]);
    }
  };

  useEffect(() => {
    // On the document: when what had the focus goes, as the window changes, nothing in the page has it.
    const onKeyDown = (e: KeyboardEvent) => listener.current(e);
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
