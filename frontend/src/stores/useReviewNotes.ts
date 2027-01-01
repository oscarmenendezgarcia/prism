/**
 * The notes on what an issue made that are not sent yet, by issue. They stay on this device, for whoever
 * wrote them, until they are sent or deleted: closing the page or reloading it takes none away, nor does it
 * that the issue is approved or sent back somewhere else.
 */

import { create } from 'zustand';
import { answerWait, createComment, type WaitAnswer } from '@/api/client';
import { useAuthStore } from '@/stores/useAuthStore';
import { asSent, notesText, type SentNotes, type VideoNote } from '@/utils/reviewNotes';
import { safeStorage } from '@/utils/safeStorage';
import type { Comment } from '@/types';

const KEPT_AS = 'prism-review-notes';
const NONE: VideoNote[] = [];

/** By who wrote them and the issue they are of. */
type Notes = Record<string, VideoNote[]>;

function read(): Notes {
  try {
    return JSON.parse(safeStorage.getItem(KEPT_AS) ?? '{}') as Notes;
  } catch {
    return {};
  }
}

/** `isKept` is false in a browser that keeps nothing, or has no room left: then they last as long as the page. */
const useNotes = create<{ all: Notes; isKept: boolean; sending: string[] }>(() => ({ all: read(), isKept: true, sending: [] }));

// Written in another tab. What this one could not keep is only here.
window.addEventListener('storage', ({ key }) => { if (key === KEPT_AS && useNotes.getState().isKept) useNotes.setState({ all: read() }); });

/** Others may use the same browser. */
const keyOf = (userId: string | undefined, taskId: string) => `${userId ?? ''}/${taskId}`;

/** What whoever is signed in wrote of an issue and did not send. */
export function useReviewNotes(taskId: string | undefined): VideoNote[] {
  const userId = useAuthStore((s) => s.status?.user?.id);
  return useNotes(({ all }) => (taskId && all[keyOf(userId, taskId)]) || NONE);
}

/** Whether what is written outlives the page. */
export const useNotesAreKept = (): boolean => useNotes(({ isKept }) => isKept);

/** The ids of those on their way as comments, whatever page they were sent from. */
export const useSendingNotes = (): string[] => useNotes(({ sending }) => sending);

function change(taskId: string, to: (notes: VideoNote[]) => VideoNote[]): void {
  const key = keyOf(useAuthStore.getState().status?.user?.id, taskId);
  const now = useNotes.getState();
  // As they are kept: a tab that was asleep has not been told of what another wrote.
  const { [key]: notes = NONE, ...others } = now.isKept ? read() : now.all;
  const changed = to(notes);
  const all = changed.length > 0 ? { ...others, [key]: changed } : others;
  const text = JSON.stringify(all);
  safeStorage.setItem(KEPT_AS, text);
  useNotes.setState({ all, isKept: safeStorage.getItem(KEPT_AS) === text });
}

/** Adds a note, or changes the one that has its id, which keeps its turn. */
export const keepNote = (taskId: string, note: VideoNote) => change(taskId, (notes) => (notes.some(({ id }) => id === note.id) ? notes.map((one) => (one.id === note.id ? note : one)) : [...notes, note]));
export const dropNote = (taskId: string, noteId: string) => change(taskId, (notes) => notes.filter(({ id }) => id !== noteId));
/** They are not wanted, or were sent: not what was written since, or changed. */
export const dropNotes = (taskId: string, gone: VideoNote[]) => change(taskId, (notes) => notes.filter(({ id, text }) => !gone.some((one) => one.id === id && one.text === text)));

/** Answers a review. Its notes went with the answer, or are not wanted: it was approved. */
export async function answerReview(spaceId: string, taskId: string, answer: WaitAnswer, notes: VideoNote[]): Promise<void> {
  await answerWait(spaceId, taskId, answer);
  dropNotes(taskId, notes);
}

/** What is being saved on each issue. The next waits for it: they arrive in the order of their numbers. */
const saving = new Map<string, Promise<unknown>>();

/**
 * Saves notes as comments on their issue, one for each. The one that fails stays, with those after it.
 * @param sent - What the issue has already, for their numbers.
 */
export async function saveNotes(spaceId: string, taskId: string, notes: VideoNote[], sent: SentNotes[], onSaved: (note: VideoNote, comment: Comment) => void): Promise<void> {
  const ids = notes.map(({ id }) => id);
  useNotes.setState(({ sending }) => ({ sending: [...sending, ...ids] }));
  const before = saving.get(taskId);
  const saved = (async () => {
    if (before) await before;
    for (const [i, note] of notes.entries()) {
      onSaved(note, await createComment(spaceId, taskId, { author: 'user', text: notesText([note], [...sent, ...notes.slice(0, i).map(asSent)]), type: 'note' }));
      dropNotes(taskId, [note]);
    }
  })();
  const settled = saved.catch(() => {});
  saving.set(taskId, settled);
  try {
    await saved;
  } finally {
    if (saving.get(taskId) === settled) saving.delete(taskId);
    useNotes.setState(({ sending }) => ({ sending: sending.filter((id) => !ids.includes(id)) }));
  }
}
