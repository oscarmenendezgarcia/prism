import { useState } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { useWaitingStore } from '@/stores/useWaitingStore';

/** Sends an answer, and says how it went. `done` is what it says when it went well. */
export interface Sender {
  busy: boolean;
  send: (call: () => Promise<unknown>, done: string) => Promise<void>;
}

/**
 * Sends the answer to what an issue waits for, and says how it went in a toast. Once it is done it stays
 * busy: there is nothing to press again, and what was answered goes away.
 *
 * @param onChanged - Once it is done.
 */
export function useSend(onChanged: () => void): Sender {
  const showToast = useAppStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);

  const send: Sender['send'] = async (call, done) => {
    const giveBack = focusKeeper();
    setBusy(true);
    try {
      await call();
      showToast(done, 'success');
      void useWaitingStore.getState().refresh();
      onChanged();
    } catch (err) {
      setBusy(false);
      showToast(err instanceof Error ? err.message : 'It could not be done', 'error');
      giveBack();
    }
  };

  return { busy, send };
}

/** Off while something is sent, the control pressed loses the focus. @returns How to give it back. */
export function focusKeeper(): () => void {
  const pressed = document.activeElement;
  return () => { requestAnimationFrame(() => { if (pressed instanceof HTMLElement) pressed.focus(); }); };
}
