/**
 * The buttons of the row above the board («B · Papel»): no fill at rest, a grey pill on hover,
 * a tint while they filter something. On a phone they are icons only, or an icon and a number.
 */
export const BAR_BUTTON =
  'flex items-center justify-center gap-1.5 h-9 max-sm:touch-hit rounded-full text-[13.5px] font-semibold whitespace-nowrap flex-shrink-0 ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary press';

/** At rest, and while it is on. */
export const BAR_BUTTON_IDLE = 'text-text-primary hover:bg-surface-variant';
export const BAR_BUTTON_ON = 'bg-primary-container text-on-primary-container';
export const BAR_BUTTON_WAITING = 'bg-warning-container text-warning-on';

/** Its width: with only its icon on a phone, or with a number beside it there too. */
export const BAR_BUTTON_ICON = 'w-9 sm:w-auto sm:px-2.5';
export const BAR_BUTTON_COUNT = 'px-2.5';

/** The icon of one of those buttons. */
export const BAR_ICON = 'material-symbols-outlined text-[17px] leading-none';

/** What one of those buttons opens, right below the row, down to 0.5rem from the end of what is in
 *  sight at most. It starts at 9.875rem on a phone, and at 10.5rem from sm (top-10 in the row). */
export const BAR_PANEL =
  'fixed sm:absolute inset-x-2 sm:inset-x-auto top-[9.875rem] sm:top-10 sm:left-0 z-40 ' +
  'max-h-[calc(100dvh-9.875rem-0.5rem)] sm:max-h-[min(70dvh,100dvh-10.5rem-0.5rem)] overflow-y-auto ' +
  'rounded-2xl bg-surface-elevated shadow-lg animate-pop-in origin-top sm:origin-[1.125rem_top]';
