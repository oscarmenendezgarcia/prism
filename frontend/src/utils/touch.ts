import type React from 'react';

/**
 * For a <label> that wraps a text field to give it the thumb's zone on the phone (touch-hit): a press on the
 * label's own band, outside the field, does not move the focus. Without it the field would blur first (and a
 * field that closes or saves on blur would be gone) before the label's click focuses it again.
 */
export function keepFieldFocus(e: React.MouseEvent<HTMLElement>): void {
  if (e.target === e.currentTarget) e.preventDefault();
}
