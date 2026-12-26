/** jsdom lays nothing out: how wide the digits in sight come out in DM Sans, which has none of one width. */

/** From 0 to 9, in thousandths of the size of the text. */
const DIGITS = [656, 342, 589, 598, 614, 606, 624, 538, 604, 624];

export function widthOf(node: Node): number {
  if (node instanceof Element) {
    if (node.matches('.sr-only')) return 0;
    const widths = [...node.childNodes].map(widthOf);
    // One over the other: the time, and the room it keeps for the longest it will be.
    return node.matches('.inline-grid') ? Math.max(...widths) : widths.reduce((sum, width) => sum + width, 0);
  }
  // 1ch is as wide as the 0.
  const isFixed = node.parentElement?.matches('.inline-block.w-\\[1ch\\]');
  return (node.textContent!.match(/\d/g) ?? []).reduce((sum, digit) => sum + (isFixed ? DIGITS[0] : DIGITS[Number(digit)]), 0);
}
