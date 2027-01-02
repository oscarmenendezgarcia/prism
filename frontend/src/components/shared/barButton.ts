import { PANEL } from './panel';

/**
 * The buttons of the rows at the top: the header, the spaces, and the views with their filters.
 * One size for all: --spacing-control tall (36px), a pill, or a circle when it is only an icon; the
 * icon, text-lg (18px); 8px between them (gap-2), so that the 44px zones of two neighbours meet and
 * never overlap. What matters more says it with its colour or its weight, never with another size.
 *
 * In the header each has a fill, beside the filled New issue and account: the four are one row of equal
 * shapes. In the rows below, a fill says that something is on, so at rest they have none.
 */
export const BAR_BUTTON =
  'flex items-center justify-center gap-1.5 h-control max-sm:touch-hit pointer-coarse:touch-hit rounded-full text-[13.5px] font-semibold whitespace-nowrap flex-shrink-0 ' +
  'focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press';

/** At rest, and while it is on. */
export const BAR_BUTTON_IDLE = 'text-text-primary hover:bg-surface-variant';
export const BAR_BUTTON_ON = 'bg-primary-container text-on-primary-container';
/** At rest, one that is only an icon or a number. */
export const BAR_BUTTON_QUIET = 'text-text-secondary hover:bg-surface-variant hover:text-text-primary';
/** The same, for what deletes. */
export const BAR_BUTTON_DANGER = 'text-text-secondary hover:bg-error-container hover:text-error';
/** In the header: at rest; and darker under the pointer or with what it opens in sight. */
export const BAR_BUTTON_FILLED = 'bg-surface-variant hover:bg-border aria-expanded:bg-border';

/** Its width: only its icon; only its icon on a phone; with a number beside it there too; or a word. */
export const BAR_BUTTON_ROUND = 'w-control';
export const BAR_BUTTON_ICON = 'w-control sm:w-auto sm:px-2.5';
export const BAR_BUTTON_COUNT = 'max-sm:gap-1 px-2 sm:px-2.5';
export const BAR_BUTTON_WORD = 'px-2.5';

/** The icon of one of those buttons. */
export const BAR_ICON = 'material-symbols-outlined text-lg leading-none';

/** What a button of the row above the board opens, right below the row, down to 0.5rem from the end of
 *  what is in sight at most, which on a phone is what its keyboard leaves (useVisibleArea). It starts at 9.875rem on a phone, and at 10.5rem from sm (top-10 in the row). */
export const BAR_PANEL =
  `${PANEL} top-[calc(var(--visible-top,0px)+9.875rem)] sm:top-10 sm:left-0 sm:origin-[1.125rem_top] ` +
  'max-h-[calc(var(--visible-height,100dvh)-9.875rem-0.5rem)] sm:max-h-[min(70dvh,var(--visible-height,100dvh)-10.5rem-0.5rem)]';
