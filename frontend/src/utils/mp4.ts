/**
 * What an MP4, a MOV or an M4A has in it and where, from its index alone: without reading the rest,
 * which may be hundreds of megabytes. As the format says it: ISO/IEC 14496-12.
 */

/** Some bytes of a file, `to` not included. */
export type ReadBytes = (from: number, to: number) => Promise<ArrayBuffer>;

export interface Box { type: string; start: number; body: number; end: number }

/** A frame of picture, or a bit of sound. */
export interface Sample {
  /** In seconds. */
  time: number;
  offset: number;
  size: number;
  /** It needs no other to be opened. */
  isKey: boolean;
}

export interface Mp4 {
  data: DataView;
  /** How long it is, as its header says it. */
  seconds: number;
  /** The first track of picture, 'vide', or of sound, 'soun'. */
  trackOf: (handler: string) => Box | undefined;
  /** What is in a track, in order, without what is broken. */
  samplesOf: (track: Box) => Sample[];
}

/** The index of an hour of video is some 3 MB. */
const INDEX_MAX_BYTES = 8 * 1024 * 1024;
/** Ten hours at 60 frames a second. A broken file may say that it has any number. */
const SAMPLES_MAX = 10 * 3600 * 60;
/** How many boxes to go past before the index, which has two or three. Each is a request. */
const BOXES_MAX = 16;
/** The start of a box: its size, its name, and its size again when it does not fit in the first. */
const BOX_HEAD = 16;

const nameAt = (data: DataView, at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => data.getUint8(at + i)));

function boxAt(data: DataView, at: number, limit: number): Box {
  const short = data.getUint32(at);
  const [size, head] = short === 1 ? [Number(data.getBigUint64(at + 8)), 16] : [short || limit - at, 8];
  return { type: nameAt(data, at + 4), start: at, body: at + head, end: at + size };
}

export function boxesIn(data: DataView, { body, end }: Pick<Box, 'body' | 'end'>): Box[] {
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
export function find(data: DataView, inside: Box, ...path: string[]): Box | undefined {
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

/** How long the file is, as its header says it. */
function secondsOf(data: DataView, { body }: Box): number {
  const isLong = data.getUint8(body) === 1;
  return isLong ? Number(data.getBigUint64(body + 24)) / data.getUint32(body + 20) : data.getUint32(body + 16) / data.getUint32(body + 12);
}

/** Not a generator, which is how it reads best: WebKit closes the page when it frees memory while one as long as this is open. */
function samplesOf(data: DataView, track: Box, fileSize: number): Sample[] {
  const table = (type: string) => find(data, track, 'mdia', 'minf', 'stbl', type);
  const [clockBox, durations, sizes, perChunk] = [find(data, track, 'mdia', 'mdhd'), table('stts'), table('stsz'), table('stsc')];
  const [chunks, farChunks, keys] = [table('stco'), table('co64'), table('stss')];
  if (!clockBox || !durations || !sizes || !perChunk || !(chunks || farChunks)) return [];

  const ticksPerSecond = data.getUint32(clockBox.body + (data.getUint8(clockBox.body) === 1 ? 20 : 12));
  const offsets = chunks ? rows(data, chunks, 1).map(([at]) => at) : rows(data, farChunks!, 2).map(([high, low]) => high * 2 ** 32 + low);
  const runs = rows(data, perChunk, 3);
  const steps = rows(data, durations, 2);
  // Without a list, none needs another.
  const isKey = keys && new Set(rows(data, keys, 1).map(([sample]) => sample));
  const [sameSize, count] = [data.getUint32(sizes.body + 4), data.getUint32(sizes.body + 8)];
  if (count > SAMPLES_MAX) return [];

  const found: Sample[] = [];
  let [sample, run, step, inStep, ticks] = [1, 0, 0, 0, 0];
  offsets.forEach((start, chunk) => {
    while (run + 1 < runs.length && runs[run + 1][0] <= chunk + 1) run += 1;
    let offset = start;
    for (let i = 0; i < runs[run][1] && sample <= count; i += 1, sample += 1) {
      const size = sameSize || data.getUint32(sizes.body + 12 + (sample - 1) * 4);
      if (size > 0 && offset + size <= fileSize) found.push({ time: ticks / ticksPerSecond, offset, size, isKey: !isKey || isKey.has(sample) });
      offset += size;
      ticks += steps[step]?.[1] ?? 0;
      inStep += 1;
      if (inStep === steps[step]?.[0]) [step, inStep] = [step + 1, 0];
    }
  });
  return found;
}

/**
 * @param size - Of all of it, in bytes.
 * @returns Null for a file with no such index, as a WebM.
 * @throws What `read` throws, or a RangeError for a file that is not as it says.
 */
export async function openMp4(read: ReadBytes, size: number): Promise<Mp4 | null> {
  const data = await readIndex(read, size);
  if (!data) return null;
  const index = boxAt(data, 0, data.byteLength);
  const header = find(data, index, 'mvhd');
  return {
    data,
    seconds: header ? secondsOf(data, header) : 0,
    trackOf: (kind) => boxesIn(data, index).find((one) => {
      const handler = one.type === 'trak' && find(data, one, 'mdia', 'hdlr');
      return handler && nameAt(data, handler.body + 8) === kind;
    }),
    samplesOf: (track) => samplesOf(data, track, size),
  };
}
