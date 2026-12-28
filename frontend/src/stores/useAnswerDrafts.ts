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

// Written in another tab.
window.addEventListener('storage', ({ key }) => { if (key === KEPT_AS) useDrafts.setState({ all: read() }); });

/** Others may use the same browser. */
const mine = () => `${useAuthStore.getState().status?.user?.id ?? ''}/`;
const idOf = (key: string) => mine() + key;

/** Changes them as they are kept: a tab that was asleep has not been told of what another wrote. */
function change(to: (all: Drafts) => Drafts): void {
  const all = to({ ...useDrafts.getState().all, ...read() });
  useDrafts.setState({ all });
  safeStorage.setItem(KEPT_AS, JSON.stringify(all));
}

export const useAnswerDraft = (key: string): string => useDrafts(({ all }) => all[idOf(key)] ?? '');
export const answerDraft = (key: string): string => useDrafts.getState().all[idOf(key)] ?? '';

/** Keeps what is written. Nothing written, or an empty text, is nothing to keep. */
export function keepAnswerDraft(key: string, text: string): void {
  change(({ [idOf(key)]: _before, ...others }) => (text.trim() ? { ...others, [idOf(key)]: text } : others));
}

/** Drops those of whoever is signed in for what no longer waits: nothing would show them again. */
export function dropOtherDrafts(keys: string[]): void {
  const kept = new Set(keys.map(idOf));
  const isGone = (id: string) => id.startsWith(mine()) && !kept.has(id);
  if (!Object.keys(useDrafts.getState().all).some(isGone)) return;
  change((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !isGone(id))));
}
