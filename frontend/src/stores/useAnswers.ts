/**
 * What is answered from the bell. An answer waits a few seconds before it is sent, since its agent is called
 * as soon as it has it, and meanwhile it can be taken back. The next answer, closing the list or leaving
 * Prism sends it at once. One that could not be sent waits again, and says so, with what was written.
 */

import { create } from 'zustand';
import { ApiError, answerWait, type WaitAnswer } from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';
import { answerReview } from '@/stores/useReviewNotes';
import { useWaitingStore } from '@/stores/useWaitingStore';
import type { WaitingIssue } from '@/types';
import type { VideoNote } from '@/utils/reviewNotes';
import { waitKey } from '@/utils/waits';

/** How long an answer can be taken back. */
export const UNDO_MS = 6000;

export interface GivenAnswer {
  issue: WaitingIssue;
  answer: WaitAnswer;
  /** What it reads while it is not sent: «Approving». */
  says: string;
  /** Those of its videos, which go away with the answer. */
  notes: VideoNote[];
  /** Too late to take it back. */
  isSending: boolean;
}

/** What came of an answer that failed. With no word from the server, it may have it. */
export type Failure = 'Not sent' | 'Not confirmed';

interface AnswersState {
  /** Not sent yet, the last one at the end. */
  given: GivenAnswer[];
  /** What was sent, by waitKey: the list may have it for a moment more. */
  sent: string[];
  /** The last try of those that wait again, by waitKey. */
  failed: Record<string, Failure>;
  /** What is written and not sent, by waitKey, with what it answers: that may stop waiting meanwhile. */
  drafts: Record<string, { issue: WaitingIssue; text: string }>;
  keepDraft: (issue: WaitingIssue, text: string) => void;
  give: (answer: Omit<GivenAnswer, 'isSending'>) => void;
  takeBack: (key: string) => void;
  /** Without waiting any longer. */
  sendNow: () => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

export const useAnswers = create<AnswersState>((set, get) => {
  const without = (key: string) => get().given.filter(({ issue }) => waitKey(issue) !== key);

  const send = async ({ issue, answer, notes }: GivenAnswer) => {
    const key = waitKey(issue);
    try {
      if (issue.kind === 'review') await answerReview(issue.spaceId, issue.id, answer, notes);
      else await answerWait(issue.spaceId, issue.id, answer);
      const { [key]: _sent, ...drafts } = get().drafts;
      set({ given: without(key), sent: [...get().sent, key], drafts });
    } catch (err) {
      // A 5xx may come from a proxy, with the answer already in.
      const failure: Failure = err instanceof ApiError && err.status < 500 ? 'Not sent' : 'Not confirmed';
      set({ given: without(key), failed: { ...get().failed, [key]: failure } });
      useAppStore.getState().showToast(`${issue.key}: ${failure.toLowerCase()}. ${err instanceof Error ? err.message : 'It could not be done'}`, 'error');
    }
    void useWaitingStore.getState().refresh();
  };

  return {
    given: [],
    sent: [],
    failed: {},
    drafts: {},
    keepDraft: (issue, text) => set({ drafts: { ...get().drafts, [waitKey(issue)]: { issue, text } } }),
    give: (answer) => {
      get().sendNow();
      const { [waitKey(answer.issue)]: _before, ...failed } = get().failed;
      set({ given: [...get().given, { ...answer, isSending: false }], failed });
      timer = setTimeout(get().sendNow, UNDO_MS);
    },
    takeBack: (key) => {
      clearTimeout(timer);
      set({ given: without(key) });
    },
    sendNow: () => {
      clearTimeout(timer);
      const ready = get().given.filter(({ isSending }) => !isSending);
      if (ready.length === 0) return;
      set({ given: get().given.map((one) => ({ ...one, isSending: true })) });
      ready.forEach((one) => void send(one));
    },
  };
});

// Closed, reloaded or left for another app: on a phone it may not come back.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') useAnswers.getState().sendNow(); });
