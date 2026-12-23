/** Shortcuts bind both ⌘ and Ctrl; what is shown is the one of this keyboard. */
export const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
