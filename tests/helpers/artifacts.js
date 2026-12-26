'use strict';

const box = (type, body = Buffer.alloc(0)) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};

/**
 * What Prism takes for a video, laid out as a recorder writes it: what it is, the picture, and
 * then the index. `seed` tells one from another.
 *
 * @param {{ brand?: string, track?: 'vide'|'soun', bytes?: number, seed?: number, title?: string }} [options]
 */
function movie({ brand = 'isom', track = 'vide', bytes = 1024, seed = 1, title = '' } = {}) {
  const picture = Buffer.alloc(bytes);
  for (let i = 0; i < bytes; i += 1) picture[i] = (i * 31 + (i >> 8) + seed) % 251;
  return Buffer.concat([box('ftyp', Buffer.from(`${brand}\0\0\0\0${brand}`, 'latin1')), box('mdat', picture), box('moov', Buffer.concat([box('trak', box('hdlr', Buffer.from(`\0\0\0\0\0\0\0\0${track}`, 'latin1'))), box('udta', Buffer.from(title))]))]);
}

const webm = ({ docType = 'webm', codec = 'V_VP9' } = {}) => Buffer.concat([
  Buffer.from('\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01\x42\x82', 'latin1'), Buffer.from([0x80 + docType.length]), Buffer.from(docType),
  Buffer.alloc(40), Buffer.from(codec), Buffer.alloc(200, 7),
]);

/** A WAV of silence, but for `seed`: one channel, 8 kHz, 16 bits. */
function wav({ bytes = 1024, seed = 1 } = {}) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(36 + bytes, 4);
  head.write('WAVEfmt ', 8, 'latin1');
  [[16, 4], [1, 2], [1, 2], [8000, 4], [16000, 4], [2, 2], [16, 2]].reduce((at, [value, width]) => head.writeUIntLE(value, at, width), 16);
  head.write('data', 36, 'latin1');
  head.writeUInt32LE(bytes, 40);
  return Buffer.concat([head, Buffer.alloc(bytes, Buffer.from([seed % 251, 0]))]);
}

/** Some frames of MP3, of 128 kb/s at 44.1 kHz, after a tag of `tag` bytes. */
function mp3({ frames = 4, seed = 1, tag = 0 } = {}) {
  const frame = Buffer.alloc(417, seed % 200);
  Buffer.from([0xff, 0xfb, 0x90, 0x00]).copy(frame);
  const id3 = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, (tag >> 14) & 0x7f, (tag >> 7) & 0x7f, tag & 0x7f]);
  return Buffer.concat([...(tag ? [id3, Buffer.alloc(tag)] : []), ...Array.from({ length: frames }, () => frame)]);
}

/**
 * As much of a JPEG as says how large it is: its segments, and its picture made of `fill`.
 *
 * @param {{ width?: number, height?: number, fill?: number, weight?: number, before?: Array<[number, number]> }} [options]
 *   before: the segments that come first, each its marker and its length.
 */
function jpeg({ width = 640, height = 360, fill = 7, weight = 500, before = [[0xe0, 16]] } = {}) {
  const segment = (marker, body) => {
    const head = Buffer.from([0xff, marker, 0, 0]);
    head.writeUInt16BE(body.length + 2, 2);
    return Buffer.concat([head, body]);
  };
  const frame = Buffer.from([8, 0, 0, 0, 0, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  frame.writeUInt16BE(height, 1);
  frame.writeUInt16BE(width, 3);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]), ...before.map(([marker, length]) => segment(marker, Buffer.alloc(length - 2))), segment(0xc0, frame),
    Buffer.from([0xff, 0xda]), Buffer.alloc(weight, fill), Buffer.from([0xff, 0xd9]),
  ]);
}

/** Add an artifact to a store that has its bytes at hand. */
function addArtifact(store, { spaceId, name, bytes, ...input }) {
  const upload = store.artifacts.receive({ spaceId, name });
  if (upload.error) return upload;
  try {
    return upload.write(bytes) ?? store.artifacts.add(upload, input);
  } finally {
    upload.discard();
  }
}

module.exports = { addArtifact, jpeg, movie, mp3, wav, webm };
