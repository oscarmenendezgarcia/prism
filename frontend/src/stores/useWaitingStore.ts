/**
 * What waits for whoever is signed in, in every space.
 */

import { create } from 'zustand';
import * as api from '@/api/client';
import type { WaitingIssue } from '@/types';

interface WaitingState {
  issues: WaitingIssue[];
  /** How many there are: the list has the first ones. */
  total: number;
  refresh: () => Promise<void>;
}

export const useWaitingStore = create<WaitingState>((set, get) => ({
  issues: [],
  total: 0,

  refresh: async () => {
    try {
      const { waiting, total } = await api.getWaiting();
      // Only if something changed: whoever reads it renders again otherwise.
      if (total !== get().total || JSON.stringify(waiting) !== JSON.stringify(get().issues)) set({ issues: waiting, total });
    } catch {
      // The next poll tries again.
    }
  },
}));
