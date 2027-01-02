import { useCallback, useEffect, useRef, useState } from 'react';
import type { SavedFilter, WorkerHarnessId } from '@/types';
import * as api from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';

export interface FilterChoices {
  saved: SavedFilter[];
  savedFailed: boolean;
  labels: string[];
  assignees: string[];
  harnesses: WorkerHarnessId[];
}

const NONE: FilterChoices = { saved: [], savedFailed: false, labels: [], assignees: [], harnesses: [] };

/**
 * What there is to filter by in the active space, asked before the filter opens so that nothing moves
 * under the finger, and again each time it does. What does not arrive keeps what there was.
 */
export function useFilterChoices(open: boolean) {
  const activeSpaceId = useAppStore((s) => s.activeSpaceId);
  const [choices, setChoices] = useState(NONE);
  const requests = useRef(0);

  const reload = useCallback(async () => {
    const request = ++requests.current;
    // The space now: a change saved in one may be answered when already in another.
    const spaceId = useAppStore.getState().activeSpaceId;
    const [saved, labels, people] = await Promise.allSettled([api.getSavedFilters(spaceId), api.getLabels(spaceId), api.getIssuePeople(spaceId)]);
    // Only the last one asked: an earlier answer could bring back what was just deleted.
    if (request !== requests.current) return;
    setChoices((was) => ({
      ...was,
      savedFailed: saved.status === 'rejected',
      ...(saved.status === 'fulfilled' && { saved: saved.value }),
      ...(labels.status === 'fulfilled' && { labels: labels.value }),
      ...(people.status === 'fulfilled' && people.value),
    }));
  }, []);

  useEffect(() => { setChoices(NONE); void reload(); }, [activeSpaceId, reload]);
  useEffect(() => { if (open) void reload(); }, [open, reload]);

  return { choices, reload };
}
