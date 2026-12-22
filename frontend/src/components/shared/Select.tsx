/**
 * A native <select> with the app's chevron.
 *
 * The browser draws its own arrow wherever it likes (on the Mac, against the right edge, closer
 * to it than the text is to the left one). This one is the app's icon (Material Symbols Rounded,
 * expand_more), sized to the text, centred on it and drawn as far from the right edge as the text
 * starts from the left one. The select keeps the keyboard, the native list and the focus ring.
 *
 * The horizontal padding is the component's: whatever px-/pl-/pr- the caller passes is dropped.
 */

import { forwardRef, type SelectHTMLAttributes } from 'react';

/** The padding on each side, in spacing units: where the text starts, and where the chevron ends. */
export type SelectInset = 0 | 2 | 3;
/** The chevron's size, for the select's text: xs for 11.5–12px text, sm for 13.5–14px. */
export type SelectIcon = 'xs' | 'sm';

const START: Record<SelectInset, string> = { 0: 'pl-0', 2: 'pl-2', 3: 'pl-3' };
// Room for the chevron: the inset, the drawn chevron (about 0.6 of its size) and 4px to the text.
const END: Record<SelectInset, Record<SelectIcon, string>> = {
  0: { xs: 'pr-[13px]', sm: 'pr-[15px]' },
  2: { xs: 'pr-[21px]', sm: 'pr-[23px]' },
  3: { xs: 'pr-[25px]', sm: 'pr-[27px]' },
};
// The glyph leaves about 0.2em empty on each side of its box: the box goes 0.18em past the inset, so
// that the drawn chevron, not its box, sits as far from the edge as the text.
const RIGHT: Record<SelectInset, string> = { 0: 'right-0', 2: 'right-2', 3: 'right-3' };
const SIZE: Record<SelectIcon, string> = { xs: 'text-[15px]', sm: 'text-[18px]' };

/** The select owns its horizontal padding: drop the caller's (px, pl, pr, ps, pe), with any
 *  variant before it (sm:, hover:, [@media…]:, data-[…]:) and either form of !important. */
export const PADDING_X = /(^|\s)!?(?:(?:\[[^\]\s]*\]|[\w-]+(?:-\[[^\]\s]*\])?):)*!?-?p[xlrse]-\S+/g;

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  inset: SelectInset;
  icon?: SelectIcon;
  /** Layout of the whole control (width, flex): the select fills it. */
  wrapperClassName?: string;
  /** The chevron's colour, when it is not the secondary text's (a coloured pill). */
  iconClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { inset, icon = 'sm', className = '', wrapperClassName = '', iconClassName = 'text-text-secondary', children, ...rest },
  ref,
) {
  return (
    <span className={`relative inline-flex min-w-0 max-w-full align-middle ${wrapperClassName}`}>
      <select
        ref={ref}
        {...rest}
        className={`peer appearance-none ${className.replace(PADDING_X, ' ').trim()} ${START[inset]} ${END[inset][icon]}`}
      >
        {children}
      </select>
      <span
        aria-hidden="true"
        data-select-chevron=""
        className={`material-symbols-outlined pointer-events-none absolute inset-y-0 ${RIGHT[inset]} -mr-[0.18em] flex items-center leading-none select-none ${SIZE[icon]} peer-disabled:opacity-40 peer-aria-disabled:opacity-40 ${iconClassName}`}
      >
        expand_more
      </span>
    </span>
  );
});
