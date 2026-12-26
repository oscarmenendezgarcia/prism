/** jsdom lays nothing out: how wide the digits in sight come out in DM Sans, which has none of one width. */

/** From 0 to 9, in thousandths of the size of the text. */
const DIGITS = [656, 342, 589, 598, 614, 606, 624, 538, 604, 624];

export function widthOf(el: Element): number {
  const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let width = 0;
  while (texts.nextNode()) {
    const box = texts.currentNode.parentElement!;
    if (box.closest('.sr-only')) continue;
    // 1ch is as wide as the 0.
    const isFixed = box.matches('.inline-block.w-\\[1ch\\]');
    for (const digit of texts.currentNode.textContent!.match(/\d/g) ?? []) width += isFixed ? DIGITS[0] : DIGITS[Number(digit)];
  }
  return width;
}
