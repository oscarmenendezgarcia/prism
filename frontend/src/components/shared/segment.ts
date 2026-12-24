/**
 * A segmented control («B · Papel»): the one chosen is a sheet of paper on a grey track. Each
 * segment is a button with aria-pressed, and the track, a group with a name. The track is as tall as
 * the buttons beside it (--spacing-control); under a finger only the zone of a segment grows.
 */
export const SEGMENTS = 'h-control p-[3px] rounded-full bg-surface-variant';

export const segment = (chosen: boolean) =>
  `flex items-center h-full max-sm:touch-hit-y pointer-coarse:touch-hit-y rounded-full text-[13.5px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary press ${
    chosen ? 'bg-surface-elevated text-text-primary shadow-segment' : 'text-text-secondary hover:text-text-primary'
  }`;

/** The icon of a segment. */
export const SEGMENT_ICON = 'material-symbols-outlined text-lg leading-none';
