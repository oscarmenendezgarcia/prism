/**
 * Text of somebody else, for one line of a terminal or of the screen: without what moves a
 * cursor, breaks the line, hides or turns the order of the letters.
 */

'use strict';

/**
 * @param {unknown} text
 * @param {number} [max] - Letters, not bytes.
 * @returns {string} Empty if there is nothing to show.
 */
function plainLine(text, max = 200) {
  if (typeof text !== 'string') return '';
  // A name this long is cut before it is looked at: it may be the whole body of a request.
  const clean = text.slice(0, max * 8).replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
  return [...clean].slice(0, max).join('').trim();
}

module.exports = { plainLine };
