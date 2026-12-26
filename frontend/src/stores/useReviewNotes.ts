/**
 * The notes of a review that are not sent yet, by issue. They stay on this device, for whoever wrote
 * them, until they are sent or deleted: closing the page or reloading it takes none away, nor does it
 * that the issue is approved or sent back somewhere else.
 */

import { create } from 'zustand';
import { useAuthStore } from '@/stores/useAuthStore';
import type { VideoNote } from '@/utils/reviewNotes';
import { safeStorage } from '@/utils/safeStorage';

const KEPT_AS = 'prism-review-notes';
const NONE: VideoNote[] = [];

/** By who wrote them and the issue they are of. */
type Notes = Record<string, VideoNote[]>;

function kept(): Notes | null {
  try {
    return JSON.parse(safeStorage.getItem(KEPT_AS) ?? 'null') as Notes | null;
  } catch {
    return null;
  }
}

const useNotes = create<Notes>(() => kept() ?? {});

// Written in another tab.
window.addEventListener('storage', ({ key }) => { if (key === KEPT_AS) useNotes.setState(kept() ?? {}, true); });

/** Others may use the same browser. */
const keyOf = (userId: string | undefined, taskId: string) => `${userId ?? ''}/${taskId}`;

/** What whoever is signed in wrote of an issue and did not send. */
export function useReviewNotes(taskId: string | undefined): VideoNote[] {
  const userId = useAuthStore((s) => s.status?.user?.id);
  return useNotes((s) => (taskId && s[keyOf(userId, taskId)]) || NONE);
}

function change(taskId: string, to: (notes: VideoNote[]) => VideoNote[]): void {
  const key = keyOf(useAuthStore.getState().status?.user?.id, taskId);
  // As they are kept: a tab that was asleep has not been told of what another wrote.
  const { [key]: notes = NONE, ...others } = kept() ?? useNotes.getState();
  const changed = to(notes);
  const all = changed.length > 0 ? { ...others, [key]: changed } : others;
  safeStorage.setItem(KEPT_AS, JSON.stringify(all));
  useNotes.setState(all, true);
}

/** Adds a note, or changes the one that has its id. */
export const keepNote = (taskId: string, note: VideoNote) => change(taskId, (notes) => [...notes.filter(({ id }) => id !== note.id), note]);
export const dropNote = (taskId: string, noteId: string) => change(taskId, (notes) => notes.filter(({ id }) => id !== noteId));
/** They were sent, or are not wanted. Not what was written since. */
export const dropNotes = (taskId: string, gone: VideoNote[]) => change(taskId, (notes) => notes.filter(({ id }) => !gone.some((one) => one.id === id)));
