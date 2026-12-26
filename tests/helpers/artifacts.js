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
 * @param {{ brand?: string, track?: 'vide'|'soun', bytes?: number, seed?: number }} [options]
 */
function movie({ brand = 'isom', track = 'vide', bytes = 1024, seed = 1 } = {}) {
  const picture = Buffer.alloc(bytes);
  for (let i = 0; i < bytes; i += 1) picture[i] = (i * 31 + (i >> 8) + seed) % 251;
  return Buffer.concat([box('ftyp', Buffer.from(`${brand}\0\0\0\0${brand}`, 'latin1')), box('mdat', picture), box('moov', box('trak', box('hdlr', Buffer.from(`\0\0\0\0\0\0\0\0${track}`, 'latin1'))))]);
}

const webm = ({ docType = 'webm', codec = 'V_VP9' } = {}) => Buffer.concat([
  Buffer.from('\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01\x42\x82', 'latin1'), Buffer.from([0x80 + docType.length]), Buffer.from(docType),
  Buffer.alloc(40), Buffer.from(codec), Buffer.alloc(200, 7),
]);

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

module.exports = { addArtifact, jpeg, movie, webm };
