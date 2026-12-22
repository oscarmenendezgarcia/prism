/**
 * The buttons of the row above the board («B · Papel»): no fill at rest, a grey pill on hover,
 * a tint while they filter something. On a phone they are icons only.
 */
export const BAR_BUTTON =
  'flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto px-0 sm:px-2.5 rounded-full text-[13.5px] font-semibold whitespace-nowrap flex-shrink-0 ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-fast';

/** At rest, and while it is on. */
export const BAR_BUTTON_IDLE = 'text-text-primary hover:bg-surface-variant';
export const BAR_BUTTON_ON = 'bg-primary-container text-on-primary-container';
export const BAR_BUTTON_WAITING = 'bg-warning-container text-warning-on';

/** The icon of one of those buttons. */
export const BAR_ICON = 'material-symbols-outlined text-[17px] leading-none';
