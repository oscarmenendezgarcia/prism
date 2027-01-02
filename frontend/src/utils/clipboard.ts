import { useAppStore } from '@/stores/useAppStore';

/**
 * The browser's old copy command, which also works over http://, where there is no navigator.clipboard.
 * What is selected only lets the command run; the text goes in its event, exact and without moving the focus.
 */
function copyByCommand(text: string): boolean {
  let taken = false;
  const onCopy = (e: ClipboardEvent) => {
    if (!e.clipboardData) return;
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
    e.stopImmediatePropagation();
    taken = true;
  };
  const mark = document.createElement('span');
  mark.textContent = '.';
  mark.className = 'fixed top-0 opacity-0 pointer-events-none select-text';
  document.body.appendChild(mark);
  document.addEventListener('copy', onCopy, true);
  try {
    getSelection()?.selectAllChildren(mark);
    return document.execCommand('copy') && taken;
  } catch {
    return false; // It is deprecated: a browser may no longer have it.
  } finally {
    document.removeEventListener('copy', onCopy, true);
    mark.remove();
  }
}

/**
 * What every Copy button does. If the browser will not copy, it opens the text, selected, to copy by hand
 * (ManualCopyModal). Resolves to whether it was copied. Call it from the click itself: browsers ask for one.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refused: the old command may still be allowed.
  }
  if (copyByCommand(text)) return true;
  useAppStore.getState().setManualCopy(text);
  return false;
}

/** The same, and it says what was copied: «Link copied to clipboard». */
export async function copyAndSay(text: string, what: string): Promise<void> {
  if (await copyText(text)) useAppStore.getState().showToast(`${what} copied to clipboard`, 'success');
}
