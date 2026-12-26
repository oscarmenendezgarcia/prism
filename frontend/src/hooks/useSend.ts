import { useState } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { useWaitingStore } from '@/stores/useWaitingStore';

/**
 * Sends the answer to what an issue waits for, and says how it went. Once it is done it stays busy: there
 * is nothing to press again, and what was answered goes away.
 *
 * @param onChanged - Once it is done.
 */
export function useSend(onChanged: () => void) {
  const showToast = useAppStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);

  const send = async (call: () => Promise<unknown>, done: string) => {
    // Off while it is sent, the control pressed loses the focus.
    const pressed = document.activeElement;
    setBusy(true);
    try {
      await call();
      showToast(done, 'success');
      void useWaitingStore.getState().refresh();
      onChanged();
    } catch (err) {
      setBusy(false);
      showToast(err instanceof Error ? err.message : 'It could not be done', 'error');
      requestAnimationFrame(() => { if (pressed instanceof HTMLElement) pressed.focus(); });
    }
  };

  return { busy, send };
}
