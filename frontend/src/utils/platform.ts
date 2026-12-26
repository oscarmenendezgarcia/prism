/** Shortcuts bind both ⌘ and Ctrl; what is shown is the one of this keyboard. */
export const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');

/** Used with a finger now: what takes a field's focus brings the keyboard over the screen. */
export const isTouch = () => window.matchMedia('(pointer: coarse)').matches;
