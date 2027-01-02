import { useAppStore } from '@/stores/useAppStore';

/** Says that something did not work, with the words of the server if there are any. */
export function toastError(err: unknown): void {
  useAppStore.getState().showToast(err instanceof Error ? err.message : 'That did not work.', 'error');
}
