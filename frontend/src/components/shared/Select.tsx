/**
 * A native <select> with the app's chevron.
 *
 * The browser draws its own arrow wherever it likes (on the Mac, against the right edge, closer
 * to it than the text is to the left one). This one is the app's icon (Material Symbols Rounded,
 * expand_more), sized to the text, centred on it and drawn as far from the right edge as the text
 * starts from the left one. The select keeps the keyboard, the native list and the focus ring.
 *
 * The horizontal padding is the component's: whatever px-/pl-/pr- the caller passes is dropped.
 *
 * Under a finger the select's own text is 16px and transparent, so that Safari on the iPhone does
 * not zoom in on it (index.css, «Fields under a finger»), and the label drawn over it, in the size
 * the caller asked for, is what is seen and what gives the control its width.
 */

import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState, type SelectHTMLAttributes } from 'react';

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

/** What the caller says of the text (text-xs, font-bold, text-text-primary…), for the drawn label:
 *  only plain text-* and font-* classes, without variants (sm:text-xs would not reach it). */
const textClasses = (className: string) => className.split(/\s+/).filter((c) => /^(text|font)-/.test(c)).join(' ');

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  inset: SelectInset;
  icon?: SelectIcon;
  /** Layout of the whole control (width, flex): the select fills it. */
  wrapperClassName?: string;
  /** The chevron's colour, when it is not the secondary text's (a coloured pill). */
  iconClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { inset, icon = 'sm', className = '', wrapperClassName = '', iconClassName = 'text-text-secondary', onChange, children, ...rest },
  ref,
) {
  const select = useRef<HTMLSelectElement>(null);
  useImperativeHandle(ref, () => select.current!, []);
  // Read from the select after every render (the value, or the options, may have just changed) and
  // on a change, which may render nothing here: once React is done with it, since it puts the old
  // value back when the caller did not take the new one.
  const [label, setLabel] = useState('');
  const readLabel = () => setLabel(select.current?.selectedOptions[0]?.text ?? '');
  useLayoutEffect(readLabel);

  return (
    <span data-select="" className={`relative inline-flex min-w-0 max-w-full align-middle ${wrapperClassName}`}>
      <select
        ref={select}
        {...rest}
        onChange={(e) => { onChange?.(e); queueMicrotask(readLabel); }}
        className={`peer appearance-none ${className.replace(PADDING_X, ' ').trim()} ${START[inset]} ${END[inset][icon]}`}
      >
        {children}
      </select>
      {/* The text comes from an attribute: in the document, it is said once, by the select. */}
      <span
        aria-hidden="true"
        data-select-label={label}
        className={`hidden peer-disabled:opacity-40 ${textClasses(className)} ${START[inset]} ${END[inset][icon]}`}
      />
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
