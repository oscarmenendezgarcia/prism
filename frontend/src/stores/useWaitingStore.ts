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

/** On a slow network, a later request may be answered first: what the earlier one brings is old. */
let sent = 0;
let applied = 0;

export const useWaitingStore = create<WaitingState>((set, get) => ({
  issues: [],
  total: 0,

  refresh: async () => {
    const request = ++sent;
    try {
      const { waiting, total } = await api.getWaiting();
      if (request < applied) return;
      applied = request;
      // Only if something changed: whoever reads it renders again otherwise.
      if (total !== get().total || JSON.stringify(waiting) !== JSON.stringify(get().issues)) set({ issues: waiting, total });
    } catch {
      // The next poll tries again.
    }
  },
}));
