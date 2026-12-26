'use strict';

const START = 0xffd8;
const END = 0xffd9;
/** How far into its segment a frame says how large it is. */
const FRAME_BYTES = 9;
/** The segments that say how large the picture is: C0 to CF, except the three that are something else. */
const isFrame = (marker) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

/**
 * How large the picture of a JPEG is, as its header says it. Nothing in it is decoded.
 *
 * @param {Buffer} bytes
 * @returns {{ width: number, height: number }|null} null when it is not a whole JPEG.
 */
function jpegSize(bytes) {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== START || bytes.readUInt16BE(bytes.length - 2) !== END) return null;
  for (let at = 2; at + FRAME_BYTES <= bytes.length && bytes[at] === 0xff;) {
    if (isFrame(bytes[at + 1])) return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}

module.exports = { jpegSize };
