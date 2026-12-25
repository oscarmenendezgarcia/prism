/**
 * Polls loadBoard(), what waits for you, and whatever on screen asked to be
 * told (usePolled), while the component is mounted. Skips the fetch when
 * isMutating is true to prevent flickering during in-flight mutations.
 */

import { useEffect } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { useListStore } from '@/stores/useListStore';
import { useWaitingStore } from '@/stores/useWaitingStore';

const POLL_INTERVAL_MS = 3000;

const askers = new Set<() => void>();

/** Ask again on every poll of the board, until the function it returns is called. */
export function onPoll(ask: () => void): () => void {
  askers.add(ask);
  return () => { askers.delete(ask); };
}

export function usePolling(): void {
  useEffect(() => {
    void useWaitingStore.getState().refresh();
    const id = setInterval(() => {
      const { isMutating, loadBoard, refreshSpaces, view } = useAppStore.getState();
      if (!isMutating) {
        loadBoard();
        refreshSpaces();
        void useWaitingStore.getState().refresh();
        if (view === 'list') void useListStore.getState().refresh();
        askers.forEach((ask) => ask());
      }
    }, POLL_INTERVAL_MS);

    return () => clearInterval(id);
  }, []);
}
