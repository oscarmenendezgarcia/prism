/**
 * What someone wrote in «For you» and did not send, by what it answers. It stays on this device, for whoever
 * wrote it, until it is sent: leaving it for later, closing or reloading the page, or a network that fails,
 * loses nothing.
 */

import { create } from 'zustand';
import { useAuthStore } from '@/stores/useAuthStore';
import { safeStorage } from '@/utils/safeStorage';

const KEPT_AS = 'prism-answer-drafts';

type Drafts = Record<string, string>;

function read(): Drafts {
  try {
    return JSON.parse(safeStorage.getItem(KEPT_AS) ?? '{}') as Drafts;
  } catch {
    return {};
  }
}

const useDrafts = create<{ all: Drafts }>(() => ({ all: read() }));

/** Others may use the same browser. */
const idOf = (key: string) => `${useAuthStore.getState().status?.user?.id ?? ''}/${key}`;

export const useAnswerDraft = (key: string): string => useDrafts(({ all }) => all[idOf(key)] ?? '');
export const answerDraft = (key: string): string => useDrafts.getState().all[idOf(key)] ?? '';

/** Keeps what is written. Nothing written, or an empty text, is nothing to keep. */
export function keepAnswerDraft(key: string, text: string): void {
  const { [idOf(key)]: _before, ...others } = useDrafts.getState().all;
  const all = text.trim() ? { ...others, [idOf(key)]: text } : others;
  useDrafts.setState({ all });
  safeStorage.setItem(KEPT_AS, JSON.stringify(all));
}
