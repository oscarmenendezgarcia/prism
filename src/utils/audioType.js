/**
 * Prism — what kind of sound some bytes are, whatever their name says.
 *
 * As with a video (utils/videoType.js), it only looks at how the file is laid out: that it is an MP3,
 * an MP4 with sound and no picture, or a WAV. Whether a browser can play what is inside, only the
 * browser knows.
 */

'use strict';

const { mp4Tracks } = require('./videoType');

/** Where the first frame of an MP3 has to begin, after its tag: some leave a gap. */
const MP3_GAP_BYTES = 64 * 1024;
/** Of a frame, at most: 320 kb/s at 32 kHz, and its padding. */
const MP3_FRAME_MAX_BYTES = 1441;
const MP3_HEAD_BYTES = 4;
const KBPS = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
/** By the two bits of its version: 2.5, one that does not exist, 2 and 1. */
const HERTZ = [[11025, 12000, 8000], null, [22050, 24000, 16000], [44100, 48000, 32000]];
/** Before its sound, a WAV has a handful of chunks. */
const WAV_CHUNKS_MAX = 64;

/** How long the frame of MP3 that begins at `at` is, or 0 when none does. */
function mp3FrameLength(bytes, at) {
  if (at + MP3_HEAD_BYTES > bytes.length || bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) return 0;
  const version = (bytes[at + 1] >> 3) & 3;
  const isLayer3 = ((bytes[at + 1] >> 1) & 3) === 1;
  const kbps = KBPS[version === 3 ? 1 : 2][bytes[at + 2] >> 4];
  const hertz = HERTZ[version]?.[(bytes[at + 2] >> 2) & 3];
  if (!isLayer3 || !kbps || !hertz) return 0;
  return Math.floor(((version === 3 ? 144 : 72) * kbps * 1000) / hertz) + ((bytes[at + 2] >> 1) & 1);
}

/** How much the tag before the sound takes, with its cover and its lyrics. */
function id3Length(readAt) {
  const head = readAt(0, 10);
  if (head.length < 10 || head.toString('latin1', 0, 3) !== 'ID3') return 0;
  const footer = head[5] & 0x10 ? 10 : 0;
  return 10 + footer + ((head[6] & 0x7f) << 21 | (head[7] & 0x7f) << 14 | (head[8] & 0x7f) << 7 | (head[9] & 0x7f));
}

/** Two frames, one after the other: a single header may be there by chance. */
function isMp3(readAt, size) {
  const from = id3Length(readAt);
  if (from >= size) return false;
  const bytes = readAt(from, MP3_GAP_BYTES + 2 * MP3_FRAME_MAX_BYTES);
  for (let at = 0; at < Math.min(MP3_GAP_BYTES, bytes.length); at += 1) {
    const length = mp3FrameLength(bytes, at);
    if (length && mp3FrameLength(bytes, at + length)) return true;
  }
  return false;
}

/** It says how it is written, and then there is some sound. */
function isWav(readAt, size) {
  let isDescribed = false;
  let at = 12;
  for (let n = 0; n < WAV_CHUNKS_MAX && at + 8 < size; n += 1) {
    const chunk = readAt(at, 8);
    const name = chunk.toString('latin1', 0, 4);
    if (name === 'data') return isDescribed;
    const length = chunk.readUInt32LE(4);
    if (name === 'fmt ') isDescribed = length >= 16;
    at += 8 + length + (length % 2);
  }
  return false;
}

/**
 * @param {(from: number, length: number) => Buffer} readAt - Some of the bytes: fewer at the end.
 * @param {number} size
 * @returns {'audio/mpeg'|'audio/mp4'|'audio/wav'|null} null when it is none of them.
 */
function audioType(readAt, size) {
  if (size < 16) return null;
  const head = readAt(0, 12).toString('latin1');
  if (head.startsWith('RIFF') && head.endsWith('WAVE')) return isWav(readAt, size) ? 'audio/wav' : null;
  if (head.slice(4, 8) === 'ftyp') {
    const tracks = mp4Tracks(readAt, size);
    return tracks.has('soun') && !tracks.has('vide') ? 'audio/mp4' : null;
  }
  return isMp3(readAt, size) ? 'audio/mpeg' : null;
}

module.exports = { audioType };
