/**
 * Frames from all along a video that is on the server, without downloading it.
 *
 * Asking a <video> for a moment makes it fetch all there is from the key frame before it: twelve
 * moments of one of 106 MB were 85 MB. The key frames alone, which need no other, are some 2 MB of
 * it. An MP4 or a MOV has an index that says where they are, so those are read, and put together as
 * a video of their own, of one second each, that any browser opens. Not with WebCodecs, which a
 * browser does not have where Prism is opened over http.
 *
 * What is read is as the format says it: ISO/IEC 14496-12.
 */

/** Some bytes of the video, `to` not included. */
export type ReadBytes = (from: number, to: number) => Promise<ArrayBuffer>;

export interface KeyFrames {
  /** An MP4 with nothing else: the first from second 0 to 1, the next to 2… */
  clip: Blob;
  /** When each of them is, in the video they are from. */
  times: number[];
}

/** What each of them lasts in the clip. */
export const FRAME_SECONDS = 1;

interface Box { type: string; start: number; body: number; end: number }
interface KeyFrame { time: number; offset: number; size: number }

/** The index of an hour of video is some 3 MB. */
const INDEX_MAX_BYTES = 8 * 1024 * 1024;
/** Of all the frames together. Those of a video where every frame is a key one are large. */
const FRAMES_MAX_BYTES = 8 * 1024 * 1024;
/** Ten hours at 60 frames a second. A broken file may say that it has any number. */
const SAMPLES_MAX = 10 * 3600 * 60;
/** How many boxes to go past before the index, which has two or three. Each is a request. */
const BOXES_MAX = 16;
/** The start of a box: its size, its name, and its size again when it does not fit in the first. */
const BOX_HEAD = 16;
/** What the end of a track header says of the picture: its layer, its turn and its size. */
const TRACK_LOOK = 60;

// ── Reading ──

const nameAt = (data: DataView, at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => data.getUint8(at + i)));

function boxAt(data: DataView, at: number, limit: number): Box {
  const short = data.getUint32(at);
  const [size, head] = short === 1 ? [Number(data.getBigUint64(at + 8)), 16] : [short || limit - at, 8];
  return { type: nameAt(data, at + 4), start: at, body: at + head, end: at + size };
}

function boxesIn(data: DataView, { body, end }: Pick<Box, 'body' | 'end'>): Box[] {
  const boxes: Box[] = [];
  for (let at = body; at + 8 <= end;) {
    const box = boxAt(data, at, end);
    if (box.end < at + 8 || box.end > end) break;
    boxes.push(box);
    at = box.end;
  }
  return boxes;
}

/** A box inside others, by its path. */
function find(data: DataView, inside: Box, ...path: string[]): Box | undefined {
  return path.reduce<Box | undefined>((box, type) => box && boxesIn(data, box).find((child) => child.type === type), inside);
}

/** The index of the file, wherever it is: at its beginning, or after all the rest. */
async function readIndex(read: ReadBytes, size: number): Promise<DataView | null> {
  for (let at = 0, boxes = 0; at + BOX_HEAD <= size && boxes < BOXES_MAX; boxes += 1) {
    const { type, end } = boxAt(new DataView(await read(at, at + BOX_HEAD)), 0, size - at);
    if (end < 8) return null;
    if (type === 'moov') return end > INDEX_MAX_BYTES ? null : new DataView(await read(at, at + end));
    at += end;
  }
  return null;
}

/** The rows of a table, of `width` numbers each. Before them, a version and how many there are. */
function rows(data: DataView, { body }: Box, width: number): number[][] {
  return Array.from({ length: data.getUint32(body + 4) }, (_, row) => Array.from({ length: width }, (__, i) => data.getUint32(body + 8 + (row * width + i) * 4)));
}

/** How long the video is, as its header says it. */
function secondsOf(data: DataView, { body }: Box): number {
  const isLong = data.getUint8(body) === 1;
  return isLong ? Number(data.getBigUint64(body + 24)) / data.getUint32(body + 20) : data.getUint32(body + 16) / data.getUint32(body + 12);
}

function keyFramesOf(data: DataView, track: Box, fileSize: number): KeyFrame[] {
  const table = (type: string) => find(data, track, 'mdia', 'minf', 'stbl', type);
  const [clockBox, durations, sizes, perChunk] = [find(data, track, 'mdia', 'mdhd'), table('stts'), table('stsz'), table('stsc')];
  const [chunks, farChunks, keys] = [table('stco'), table('co64'), table('stss')];
  if (!clockBox || !durations || !sizes || !perChunk || !(chunks || farChunks)) return [];

  const ticksPerSecond = data.getUint32(clockBox.body + (data.getUint8(clockBox.body) === 1 ? 20 : 12));
  const offsets = chunks ? rows(data, chunks, 1).map(([at]) => at) : rows(data, farChunks!, 2).map(([high, low]) => high * 2 ** 32 + low);
  const runs = rows(data, perChunk, 3);
  const steps = rows(data, durations, 2);
  // Without a list, every frame is a key one.
  const isKey = keys && new Set(rows(data, keys, 1).map(([sample]) => sample));
  const [sameSize, count] = [data.getUint32(sizes.body + 4), data.getUint32(sizes.body + 8)];
  if (count > SAMPLES_MAX) return [];

  const found: KeyFrame[] = [];
  let [sample, run, step, inStep, ticks] = [1, 0, 0, 0, 0];
  offsets.forEach((start, chunk) => {
    while (run + 1 < runs.length && runs[run + 1][0] <= chunk + 1) run += 1;
    let offset = start;
    for (let i = 0; i < runs[run][1] && sample <= count; i += 1, sample += 1) {
      const size = sameSize || data.getUint32(sizes.body + 12 + (sample - 1) * 4);
      const isThere = size > 0 && size <= FRAMES_MAX_BYTES && offset + size <= fileSize;
      if (isThere && (!isKey || isKey.has(sample))) found.push({ time: ticks / ticksPerSecond, offset, size });
      offset += size;
      ticks += steps[step]?.[1] ?? 0;
      inStep += 1;
      if (inStep === steps[step]?.[0]) [step, inStep] = [step + 1, 0];
    }
  });
  return found;
}

/** Up to `most` of them, for moments all along the video, and no heavier than they may be. */
function spread(frames: KeyFrame[], seconds: number, most: number): KeyFrame[] {
  const moments = Array.from({ length: most }, (_, i) => ((i + 0.5) / most) * seconds);
  let chosen = [...new Set(moments.map((moment) => frames.filter(({ time }) => time <= moment).at(-1) ?? frames[0]))];
  while (chosen.length > 1 && chosen.reduce((sum, { size }) => sum + size, 0) > FRAMES_MAX_BYTES) chosen = chosen.filter((_, i) => i % 2 === 0);
  return chosen;
}

// ── Writing ──

const joined = (parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const whole = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  parts.reduce((at, part) => { whole.set(part, at); return at + part.length; }, 0);
  return whole;
};

function numbers(...values: number[]): Uint8Array {
  const data = new DataView(new ArrayBuffer(values.length * 4));
  values.forEach((value, i) => data.setUint32(i * 4, value));
  return new Uint8Array(data.buffer);
}

const letters = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));

function box(type: string, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const body = joined(parts);
  return joined([numbers(body.length + 8), letters(type), body]);
}

/** A video of these frames, of a second each, that looks as the track they are from. */
function clipOf(data: DataView, track: Box, frames: Uint8Array[]): Blob | null {
  const copy = ({ start, end }: Pick<Box, 'start' | 'end'>) => new Uint8Array(data.buffer.slice(start, end));
  const [header, handler, media, format] = [find(data, track, 'tkhd'), find(data, track, 'mdia', 'hdlr'), find(data, track, 'mdia', 'minf'), find(data, track, 'mdia', 'minf', 'stbl', 'stsd')];
  if (!header || !handler || !media || !format) return null;

  const [second, count] = [1000, frames.length];
  const each = FRAME_SECONDS * second;
  const length = count * each;
  const asIs = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
  const movie = (framesAt: number) => box('moov',
    box('mvhd', numbers(0, 0, 0, second, length, 0x10000, 0x1000000, 0, 0, ...asIs, 0, 0, 0, 0, 0, 0, 2)),
    box('trak',
      box('tkhd', numbers(3, 0, 0, 1, 0, length), copy({ start: header.end - TRACK_LOOK, end: header.end })),
      box('mdia',
        box('mdhd', numbers(0, 0, 0, second, length, 0x55c40000)),
        copy(handler),
        box('minf',
          ...boxesIn(data, media).filter(({ type }) => type !== 'stbl').map(copy),
          box('stbl',
            copy(format),
            box('stts', numbers(0, 1, count, each)),
            box('stsc', numbers(0, 1, 1, count, 1)),
            box('stsz', numbers(0, 0, count, ...frames.map((frame) => frame.length))),
            box('stco', numbers(0, 1, framesAt)))))));

  const kind = box('ftyp', letters('isom'), numbers(0), letters('isommp42'));
  // Its length does not depend on the place it says.
  const framesAt = kind.length + movie(0).length + 8;
  return new Blob([kind, movie(framesAt), box('mdat', ...frames)], { type: 'video/mp4' });
}

/**
 * @param read - Reads some bytes of the video.
 * @param size - Of all of it, in bytes.
 * @param most - How many frames, at most.
 * @returns Null for a video whose frames cannot be found like this, as a WebM.
 * @throws What `read` throws, or a RangeError for a file that is not as it says.
 */
export async function keyFrames(read: ReadBytes, size: number, most: number): Promise<KeyFrames | null> {
  const data = await readIndex(read, size);
  if (!data) return null;
  const index = boxAt(data, 0, data.byteLength);
  const track = boxesIn(data, index).find((one) => {
    const handler = one.type === 'trak' && find(data, one, 'mdia', 'hdlr');
    return handler && nameAt(data, handler.body + 8) === 'vide';
  });
  const all = track ? keyFramesOf(data, track, size) : [];
  if (!track || all.length === 0) return null;

  const movieHeader = find(data, index, 'mvhd');
  const seconds = movieHeader ? secondsOf(data, movieHeader) : 0;
  const chosen = spread(all, seconds, most);
  const frames: Uint8Array[] = [];
  // One at a time: the video goes first.
  for (const { offset, size: length } of chosen) frames.push(new Uint8Array(await read(offset, offset + length)));
  const clip = clipOf(data, track, frames);
  return clip && { clip, times: chosen.map(({ time }) => time) };
}
