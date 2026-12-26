/**
 * Prism — what kind of video some bytes are, whatever their name says.
 *
 * It only looks at how the file is laid out: that it is an MP4, a QuickTime or a WebM, that it has
 * a picture and, if it is not a WebM, whose players do without an index, that it was not cut short.
 * Whether a browser can play what is inside, only the browser knows.
 */

'use strict';

const EBML = 0x1a45dfa3;
const WEBM_DOCTYPE = Buffer.from('\x42\x82\x84webm', 'latin1');
/** Where the tracks of a WebM are, and as much of the index of an MP4 as is looked into for its own. */
const WEBM_HEAD_BYTES = 64 * 1024;
const INDEX_BYTES = 4 * 1024 * 1024;
/** Before its index, a file has a handful of boxes. */
const BOXES_MAX = 64;

/** Of a `hdlr` box, how far from its name it says what its track is: past its version and four more. */
const HANDLER_AT = 12;

/**
 * What tracks an MP4 or QuickTime says it has in its index (`moov`): 'vide', 'soun'… None when the
 * index is not whole: one that was cut short while recording or copying, and nothing can play.
 *
 * @returns {Set<string>}
 */
function mp4Tracks(readAt, size) {
  const tracks = new Set();
  let at = 0;
  for (let n = 0; n < BOXES_MAX && at + 16 <= size; n += 1) {
    const box = readAt(at, 16);
    const short = box.readUInt32BE(0);
    const length = short === 1 ? Number(box.readBigUInt64BE(8)) : short;
    if (box.toString('latin1', 4, 8) === 'moov') {
      const index = at + length <= size ? readAt(at, Math.min(length, INDEX_BYTES)) : Buffer.alloc(0);
      for (let found = index.indexOf('hdlr'); found >= 0; found = index.indexOf('hdlr', found + 4)) {
        tracks.add(index.toString('latin1', found + HANDLER_AT, found + HANDLER_AT + 4));
      }
      return tracks;
    }
    if (length < 8) return tracks;
    at += length;
  }
  return tracks;
}

/**
 * @param {(from: number, length: number) => Buffer} readAt - Some of the bytes: fewer at the end.
 * @param {number} size
 * @returns {'video/mp4'|'video/quicktime'|'video/webm'|null} null when it is none of them.
 */
function videoType(readAt, size) {
  if (size < 16) return null;
  const head = readAt(0, WEBM_HEAD_BYTES);
  if (head.readUInt32BE(0) === EBML) {
    return head.subarray(0, 64).includes(WEBM_DOCTYPE) && head.includes('V_') ? 'video/webm' : null;
  }
  if (head.toString('latin1', 4, 8) !== 'ftyp' || !mp4Tracks(readAt, size).has('vide')) return null;
  return head.toString('latin1', 8, 12) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
}

module.exports = { mp4Tracks, videoType };
