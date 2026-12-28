/**
 * «For you»: the way through what waits for whoever is signed in, one at a time. The list is the one of
 * useWaitingStore, which goes on changing; this keeps where they are in it. What is on screen stays there
 * until it is answered or left for later, whatever arrives meanwhile; if someone else settles it, it says so
 * and goes on, unless something was written for it.
 */

import { create } from 'zustand';
import { answerDraft, keepAnswerDraft } from '@/stores/useAnswerDrafts';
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
  /** While an answer is on its way, that it left the list is no news. */
  isSending: boolean;
  /** What came of the one before. */
  said: { text: string; isDone: boolean } | null;
  open: () => void;
  close: () => void;
  leaveForLater: () => void;
  /** Back to the last one left for later, or to all of them. */
  goBack: (to: 'last' | 'all') => void;
  markSeen: () => void;
  /**
   * Sends the answer to what is on screen, and goes on to the next.
   * @returns Why it was not sent, when it still waits.
   */
  send: (call: () => Promise<unknown>, done: string) => Promise<string | null>;
  /** What is on screen no longer waits: on to the next. */
  goOn: () => void;
}

/** What comes next: another question of the same issue, or what takes an answer before what only tells something. */
function nextOf({ current, settled, later }: ForYouState): WaitingIssue | null {
  const passed = new Set([...settled, ...later]);
  const left = useWaitingStore.getState().issues.filter((issue) => !passed.has(waitKey(issue)));
  return left.find(({ id }) => id === current?.id) ?? left.find(takesAnswer) ?? left[0] ?? null;
}

export const useForYou = create<ForYouState>((set, get) => ({
  isOpen: false,
  current: null,
  settled: [],
  later: [],
  seen: [],
  isSending: false,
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
    const { current } = get();
    if (!current) return null;
    const key = waitKey(current);
    let failure: string | null = null;
    set({ isSending: true });
    try {
      await call();
      keepAnswerDraft(key, '');
      set({ settled: [...get().settled, key], said: { text: `${current.key} · ${done}`, isDone: true } });
      set({ current: nextOf(get()) });
      void useWaitingStore.getState().refresh();
    } catch (err) {
      failure = err instanceof Error ? err.message : 'It could not be done.';
      // It may be that it no longer waits.
      await useWaitingStore.getState().refresh();
    }
    set({ isSending: false });
    follow();
    return failure;
  },

  goOn: () => {
    const { current } = get();
    if (!current) return;
    keepAnswerDraft(waitKey(current), '');
    set({ current: nextOf(get()), said: null });
  },
}));

/** Whether what is on screen still waits. */
export const useStillWaits = (issue: WaitingIssue): boolean =>
  useWaitingStore(({ issues }) => issues.some((one) => waitKey(one) === waitKey(issue)));

/** Puts what is on screen in line with the list. */
function follow(): void {
  const state = useForYou.getState();
  const { isOpen, current, isSending } = state;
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
    useForYou.setState({ current: nextOf(state), said: { text: `${current.key} no longer waits for you`, isDone: false } });
  }
}

useWaitingStore.subscribe(follow);

/** Which one of how many is on screen: those answered here count, and so do those left for later. */
export function usePlace(): { at: number; of: number } {
  const { issues, total } = useWaitingStore();
  const { settled, later } = useForYou();
  const listed = new Set(issues.map(waitKey));
  const left = total - settled.filter((key) => listed.has(key)).length;
  const at = settled.length + later.filter((key) => listed.has(key)).length + 1;
  // What was settled by someone else stays on screen while it has something written, though it is not listed.
  return { at, of: Math.max(at, settled.length + left) };
}
