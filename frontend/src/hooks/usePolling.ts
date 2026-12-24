/**
 * Polls loadBoard(), and what waits for you, while the component is mounted.
 * Skips the fetch when isMutating is true to prevent flickering during
 * in-flight mutations.
 */

import { useEffect } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { useListStore } from '@/stores/useListStore';
import { useWaitingStore } from '@/stores/useWaitingStore';

const POLL_INTERVAL_MS = 3000;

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
      }
    }, POLL_INTERVAL_MS);

    return () => clearInterval(id);
  }, []);
}
