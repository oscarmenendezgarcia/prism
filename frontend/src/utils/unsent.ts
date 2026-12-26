/**
 * What someone wrote, on the way out of where they wrote it.
 *
 * What is sent with a button would be lost. The form that holds it says so with `data-unsent`, and nothing
 * that closes it (its X, Escape, a click outside, the browser's Back) does before asking. So does what stays
 * on this device and is not sent, `kept`: nothing is lost, but nobody gets it.
 */

import { useAppStore } from '@/stores/useAppStore';

/** For the form: whether what it holds would be lost. Not while it is being sent. */
export const unsent = (isLost: boolean) => ({ 'data-unsent': isLost || undefined });
export const unsentButKept = (isAny: boolean) => ({ 'data-unsent': isAny ? 'kept' : undefined });

export const hasUnsent = (root: ParentNode | null): boolean => root?.querySelector('[data-unsent]') != null;
/** Of all that is on screen. */
export const wouldLoseText = (): boolean => document.querySelector('[data-unsent]:not([data-unsent="kept"])') !== null;

const savers = new Set<() => void>();

/** For what is saved on leaving its field: `save` runs before Back closes it. @returns How to stop. */
export function savesOnLeaving(save: () => void): () => void {
  savers.add(save);
  return () => { savers.delete(save); };
}

export function saveWritten(): void {
  savers.forEach((save) => save());
  // Whatever field had focus, as clicking outside does.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/** Goes somewhere else in Prism, or asks first. Not for what is kept: it is still there on coming back. */
export function goAsking(go: () => void): void {
  if (wouldLoseText()) useAppStore.getState().askDiscard(go);
  else go();
}

/** Closes something, or asks first. */
export function closeAsking(root: ParentNode | null, close: () => void): void {
  if (hasUnsent(root)) useAppStore.getState().askDiscard(close);
  else close();
}
