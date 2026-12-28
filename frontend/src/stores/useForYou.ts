/**
 * «For you»: the way through what waits for whoever is signed in, one at a time. The list is the one of
 * useWaitingStore, which goes on changing; this keeps where they are in it. What is on screen stays there
 * until it is answered or left for later, whatever arrives meanwhile; if someone else settles it, it says so
 * and goes on, unless something was written for it.
 */

import { create } from 'zustand';
import { answerDraft, dropOtherDrafts, keepAnswerDraft } from '@/stores/useAnswerDrafts';
import { useAppStore } from '@/stores/useAppStore';
import { useWaitingStore } from '@/stores/useWaitingStore';
import { isOpen as takesAnswer } from '@/utils/waits';
import type { WaitingIssue } from '@/types';

/** Asked again, or handed in again, it is another one. An issue has one for each question. */
export const waitKey = ({ id, questionId, since }: WaitingIssue) => `${questionId ?? id} ${since}`;

interface ForYouState {
  isOpen: boolean;
  /** On screen, as it was last seen in the list. Null once there is none left. */
  current: WaitingIssue | null;
  /** Answered here since it was opened: the list may have them for a moment more. */
  settled: string[];
  /** Left for later, the last one at the end. */
  later: string[];
  /** The reviews whose work, or whose issue, was opened from here. */
  seen: string[];
  /** One answer at a time. While it is on its way, that it left the list is no news. */
  isSending: boolean;
  /** Why the last answer was not sent, and of which one. */
  failure: { key: string; why: string } | null;
  /** What came of the one before. */
  said: { text: string; isDone: boolean } | null;
  open: () => void;
  close: () => void;
  leaveForLater: () => void;
  /** Back to the last one left for later, or to all of them. */
  goBack: (to: 'last' | 'all') => void;
  markSeen: () => void;
  /** Sends the answer to what is on screen, and goes on to the next. `done` is what is said over that one. */
  send: (call: () => Promise<unknown>, done: string) => Promise<void>;
  /** What is on screen no longer waits: on to the next. */
  goOn: () => void;
}

/** What comes next: another question of the same issue, or what takes an answer before what only tells something. */
function nextOf({ current, settled, later }: ForYouState): WaitingIssue | null {
  const passed = new Set([...settled, ...later]);
  const left = useWaitingStore.getState().issues.filter((issue) => !passed.has(waitKey(issue)));
  return left.find(({ id }) => id === current?.id) ?? left.find(takesAnswer) ?? left[0] ?? null;
}

/** Whether what was opened from it, a result or an issue, is over it. */
export const isCovered = ({ artifactPage, detailTask }: ReturnType<typeof useAppStore.getState>) => artifactPage !== null || detailTask !== null;

export const useForYou = create<ForYouState>((set, get) => ({
  isOpen: false,
  current: null,
  settled: [],
  later: [],
  seen: [],
  isSending: false,
  failure: null,
  said: null,

  open: () => {
    set({ isOpen: true, current: null, settled: [], later: [], said: null });
    set({ current: nextOf(get()) });
  },
  close: () => set({ isOpen: false }),

  leaveForLater: () => {
    const { current, later } = get();
    if (!current) return;
    set({ later: [...later, waitKey(current)], said: null });
    set({ current: nextOf(get()) });
  },

  goBack: (to) => {
    const { later } = get();
    const back = to === 'last' ? later.at(-1) : undefined;
    set({ later: to === 'last' ? later.slice(0, -1) : [], said: null });
    set({ current: useWaitingStore.getState().issues.find((issue) => waitKey(issue) === back) ?? nextOf(get()) });
  },

  markSeen: () => {
    const { current, seen } = get();
    if (current) set({ seen: [...seen, waitKey(current)] });
  },

  send: async (call, done) => {
    const { current, isSending } = get();
    if (!current || isSending) return;
    const key = waitKey(current);
    set({ isSending: true, failure: null });
    try {
      await call();
      keepAnswerDraft(key, '');
      set({ settled: [...get().settled, key], said: { text: `${current.key} · ${done}`, isDone: true } });
      if (isOnScreen(key)) set({ current: nextOf(get()) });
      void useWaitingStore.getState().refresh();
    } catch (err) {
      const why = err instanceof Error ? err.message : 'It could not be done.';
      // It may be that it no longer waits.
      await useWaitingStore.getState().refresh();
      set({ failure: { key, why } });
      // Closed, or under what was opened meanwhile, nobody would read it there.
      if (!get().isOpen || !isOnScreen(key) || isCovered(useAppStore.getState())) useAppStore.getState().showToast(`${current.key}: your answer was not sent. ${why}`, 'error');
    }
    set({ isSending: false });
    follow();
  },

  goOn: () => {
    const { current } = get();
    if (!current) return;
    keepAnswerDraft(waitKey(current), '');
    set({ current: nextOf(get()), said: null });
  },
}));

const isOnScreen = (key: string): boolean => {
  const { current } = useForYou.getState();
  return current !== null && waitKey(current) === key;
};

/** Whether what is on screen still waits. */
export const useStillWaits = (issue: WaitingIssue): boolean =>
  useWaitingStore(({ issues }) => issues.some((one) => waitKey(one) === waitKey(issue)));

/** Puts what is on screen in line with the list. */
function follow(): void {
  const state = useForYou.getState();
  const { isOpen, current, isSending, said } = state;
  if (!isOpen || isSending) return;
  if (!current) {
    const next = nextOf(state);
    if (next) useForYou.setState({ current: next });
    return;
  }
  const now = useWaitingStore.getState().issues.find((issue) => waitKey(issue) === waitKey(current));
  if (now) {
    if (now !== current) useForYou.setState({ current: now });
  } else if (!answerDraft(waitKey(current))) {
    const next = nextOf(state);
    // Handed in again, or with another question: the issue is still there, right under what this says.
    const text = next?.id === current.id ? `${current.key} has changed: this is what waits now` : `${current.key} no longer waits for you`;
    useForYou.setState({ current: next, said: { text, isDone: false } });
  } else if (said) {
    // What was said of the one before would read as being about this one.
    useForYou.setState({ said: null });
  }
}

/** Forgets what is about something that no longer waits. */
function forget({ issues, total }: { issues: WaitingIssue[]; total: number }): void {
  // Of what is not in the list, nothing is known.
  if (total > issues.length) return;
  const { isOpen, current, later } = useForYou.getState();
  const listed = issues.map(waitKey);
  dropOtherDrafts(isOpen && current ? [...listed, waitKey(current)] : listed);
  if (later.some((key) => !listed.includes(key))) useForYou.setState({ later: later.filter((key) => listed.includes(key)) });
}

useWaitingStore.subscribe((list) => {
  forget(list);
  follow();
});

/** Which one of how many is on screen: those answered here count, and so do those left for later. */
export function usePlace(): { at: number; of: number } {
  const { issues, total } = useWaitingStore();
  const { settled, later } = useForYou();
  const listed = new Set(issues.map(waitKey));
  const left = total - settled.filter((key) => listed.has(key)).length;
  const at = settled.length + later.length + 1;
  // What was settled by someone else stays on screen while it has something written, though it is not listed.
  return { at, of: Math.max(at, settled.length + left) };
}
