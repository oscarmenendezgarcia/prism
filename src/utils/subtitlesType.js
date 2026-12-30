/**
 * Prism — whether some bytes are WebVTT, the subtitles a browser reads. It shows nothing of any
 * others, such as an .srt with another name, and says nothing either: whoever uploads them is told.
 */

'use strict';

/** After a byte order mark or not, the word that has to come first, alone or with something after it. */
const FIRST_LINE = /^\uFEFF?WEBVTT(?:[ \t\r\n]|$)/;

/**
 * @param {(from: number, length: number) => Buffer} readAt
 * @returns {string|null}
 */
const subtitlesType = (readAt) => (FIRST_LINE.test(readAt(0, 10).toString('utf8')) ? 'text/vtt' : null);

module.exports = { subtitlesType };
