/**
 * The sound of a file, a part at a time. A browser opens a whole file at once: an hour of MP3 takes
 * it 4 GB of memory, which a phone does not have. So it is cut where a part can be opened on its own,
 * and only some seconds of it are ever open.
 */

import { find, openMp4, type Box, type Mp4, type ReadBytes, type Sample } from '@/utils/mp4';

/** Some of the sound, as it is heard: a list of values from -1 to 1 for each channel. */
export interface SoundPart {
  channels: Float32Array[];
  /** How many values there are in a second. */
  rate: number;
}

export interface Sound {
  /** How long it is, when the file says it. */
  seconds: number | null;
  parts: AsyncGenerator<SoundPart>;
}

/** What it is opened at: enough for a wave, and the least that an older Safari takes. */
const RATE = 22_050;
/** Of each part, as it is in the file: a minute of MP3 at 128 kb/s. */
const PART_BYTES = 1024 * 1024;
/** Of each part of an MP4, whose bits of sound are 21 ms or so: half a minute. */
const PART_SAMPLES = 1500;
/** Between two bits of sound of a video goes picture: this much is read along rather than asked for apart. */
const GAP_BYTES = 64 * 1024;
/** How many times the file is asked for a part, at most. A long video has its sound in thousands of places. */
const READS_MAX = 600;
/** The start of the tag before an MP3, which says how long it is: its cover is in it. */
const TAG_BYTES = 10;
/** More than any that is made to be heard. A file may say 65535, and each would be a list of its own. */
const WAV_CHANNELS_MAX = 32;
/** Before its sound, a WAV has a handful of chunks. */
const WAV_CHUNKS_MAX = 64;

async function opened(part: ArrayBuffer): Promise<SoundPart> {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(part);
  return { channels: Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i)), rate: sound.sampleRate };
}

// ── MP3: a row of frames, each with its own header ──

const isLayer3 = (bytes: Uint8Array, at: number) => bytes[at] === 0xff && (bytes[at + 1] & 0xe6) === 0xe2;

async function* partsOfMp3(read: ReadBytes, size: number): AsyncGenerator<SoundPart> {
  const tag = new Uint8Array(await read(0, Math.min(TAG_BYTES, size)));
  const hasTag = tag[0] === 0x49 && tag[1] === 0x44 && tag[2] === 0x33;
  let from = hasTag ? TAG_BYTES + ((tag[6] << 21) | (tag[7] << 14) | (tag[8] << 7) | tag[9]) : 0;
  let left = new Uint8Array(0);
  /** What does not change from one header to the next: its version, and how many values it has in a second. */
  let mark: [number, number] | null = null;
  while (from < size) {
    const to = Math.min(size, from + PART_BYTES);
    const more = new Uint8Array(await read(from, to));
    const bytes = new Uint8Array(left.length + more.length);
    bytes.set(left);
    bytes.set(more, left.length);
    from = to;
    let start = 0;
    if (!mark) {
      while (start < bytes.length && !isLayer3(bytes, start)) start += 1;
      if (start === bytes.length) return;
      mark = [bytes[start + 1], bytes[start + 2] & 0x0c];
    }
    let end = bytes.length;
    if (from < size) {
      // The last frame may not be whole: it goes with the next part.
      end -= 3;
      while (end > start && !(bytes[end] === 0xff && bytes[end + 1] === mark[0] && (bytes[end + 2] & 0x0c) === mark[1])) end -= 1;
      if (end === start) throw new Error('The frames of this MP3 are not one after the other.');
    }
    left = bytes.slice(end);
    yield await opened(bytes.slice(start, end).buffer);
  }
}

// ── MP4, MOV and M4A: bits of AAC, and an index that says where ──

/** Of an AAC: what its bits have to say of themselves once they are out of the file. */
interface AacShape { rateIndex: number; channels: number }

/** What the index says of the AAC of a track, or null for another kind of sound. */
function aacOf({ data }: Mp4, track: Box): AacShape | null {
  const format = find(data, track, 'mdia', 'minf', 'stbl', 'stsd');
  if (!format) return null;
  const bytes = new Uint8Array(data.buffer, data.byteOffset + format.body, format.end - format.body);
  const name = [...'esds'].map((letter) => letter.charCodeAt(0));
  let at = bytes.findIndex((_, i) => name.every((code, k) => bytes[i + k] === code));
  if (at < 0) return null;
  at += 8;
  /** Goes into the description that has to come next: past its name and its length. */
  const into = (tag: number) => {
    if (bytes[at] !== tag) return false;
    at += 1;
    while (bytes[at] & 0x80) at += 1;
    at += 1;
    return true;
  };
  if (!into(3)) return null;
  at += 3;
  if (!into(4)) return null;
  at += 13;
  if (!into(5)) return null;
  const kind = bytes[at] >> 3;
  const rateIndex = ((bytes[at] & 7) << 1) | (bytes[at + 1] >> 7);
  const channels = (bytes[at + 1] >> 3) & 15;
  // The plain one, and the two that are a plain one with something added.
  return [2, 5, 29].includes(kind) && rateIndex < 13 && channels > 0 && channels < 8 ? { rateIndex, channels } : null;
}

/** The bits, each after the seven bytes that let it be opened on its own (ADTS, ISO/IEC 13818-7). */
function aacStream(bits: Uint8Array[], { rateIndex, channels }: AacShape): ArrayBuffer {
  const stream = new Uint8Array(bits.reduce((sum, bit) => sum + bit.length + 7, 0));
  let at = 0;
  for (const bit of bits) {
    const length = bit.length + 7;
    stream.set([0xff, 0xf1, (1 << 6) | (rateIndex << 2) | (channels >> 2), ((channels & 3) << 6) | (length >> 11), (length >> 3) & 0xff, ((length & 7) << 5) | 0x1f, 0xfc], at);
    stream.set(bit, at + 7);
    at += length;
  }
  return stream.buffer;
}

/** Those that are read at once: one after the other, or almost. */
function together(samples: Sample[]): Sample[][] {
  const groups: Sample[][] = [];
  for (const sample of samples) {
    const last = groups.at(-1);
    const before = last?.at(-1);
    const gap = before ? sample.offset - (before.offset + before.size) : -1;
    if (last && gap >= 0 && gap <= GAP_BYTES) last.push(sample);
    else groups.push([sample]);
  }
  return groups;
}

async function* partsOfAac(read: ReadBytes, samples: Sample[], shape: AacShape): AsyncGenerator<SoundPart> {
  for (let i = 0; i < samples.length; i += PART_SAMPLES) {
    const bits: Uint8Array[] = [];
    for (const group of together(samples.slice(i, i + PART_SAMPLES))) {
      const [{ offset: from }, { offset, size }] = [group[0], group[group.length - 1]];
      const bytes = new Uint8Array(await read(from, offset + size));
      for (const bit of group) bits.push(bytes.subarray(bit.offset - from, bit.offset - from + bit.size));
    }
    yield await opened(aacStream(bits, shape));
  }
}

async function soundOfMp4(read: ReadBytes, size: number): Promise<Sound | null> {
  const file = await openMp4(read, size);
  const track = file?.trackOf('soun');
  const shape = file && track && aacOf(file, track);
  if (!shape) return null;
  const samples = file.samplesOf(track);
  if (samples.length === 0 || together(samples).length > READS_MAX) return null;
  return { seconds: file.seconds || null, parts: partsOfAac(read, samples, shape) };
}

// ── WAV: the values themselves ──

const PLAIN = 1;
const FLOAT = 3;
const EXTENSIBLE = 0xfffe;

/** How a value is read, from 1 to -1, or null for one that is packed in some way. */
function valueReader(kind: number, bits: number): ((data: DataView, at: number) => number) | null {
  if (kind === FLOAT && bits === 32) return (data, at) => data.getFloat32(at, true);
  if (kind === FLOAT && bits === 64) return (data, at) => data.getFloat64(at, true);
  if (kind !== PLAIN) return null;
  if (bits === 8) return (data, at) => (data.getUint8(at) - 128) / 128;
  if (bits === 16) return (data, at) => data.getInt16(at, true) / 2 ** 15;
  if (bits === 24) return (data, at) => (data.getInt16(at + 1, true) + data.getUint8(at) / 256) / 2 ** 15;
  if (bits === 32) return (data, at) => data.getInt32(at, true) / 2 ** 31;
  return null;
}

async function soundOfWav(read: ReadBytes, size: number): Promise<Sound | null> {
  let format: { valueAt: (data: DataView, at: number) => number; count: number; rate: number; width: number } | null = null;
  for (let at = 12, n = 0; n < WAV_CHUNKS_MAX && at + 8 <= size; n += 1) {
    const head = new DataView(await read(at, Math.min(at + 48, size)));
    const name = head.getUint32(0);
    const length = head.getUint32(4, true);
    if (name === 0x666d7420) { // fmt
      const [said, count, rate, width, bits] = [head.getUint16(8, true), head.getUint16(10, true), head.getUint32(12, true), head.getUint16(20, true), head.getUint16(22, true)];
      const valueAt = valueReader(said === EXTENSIBLE ? head.getUint16(32, true) : said, bits);
      if (!valueAt || !count || count > WAV_CHANNELS_MAX || !rate || width !== (count * bits) / 8) return null;
      format = { valueAt, count, rate, width };
    }
    if (name === 0x64617461) { // data
      if (!format) return null;
      const from = at + 8;
      // One that was written as it was recorded does not say how long it is.
      const bytes = Math.min(length || Infinity, size - from);
      const { valueAt, count, rate, width } = format;
      const moments = Math.floor(bytes / width);
      const inPart = Math.max(1, Math.floor(PART_BYTES / width));
      const parts = async function* () {
        for (let first = 0; first < moments; first += inPart) {
          const many = Math.min(inPart, moments - first);
          const data = new DataView(await read(from + first * width, from + (first + many) * width));
          yield { rate, channels: Array.from({ length: count }, (_, c) => Float32Array.from({ length: many }, (__, i) => valueAt(data, i * width + (c * width) / count))) };
        }
      };
      return { seconds: moments / rate, parts: parts() };
    }
    at += 8 + length + (length % 2);
  }
  return null;
}

/** Those whose sound can be read by parts. */
export const READ_BY_PARTS = ['audio/mpeg', 'audio/wav', 'audio/mp4', 'video/mp4', 'video/quicktime'];

/**
 * @param mime - As the server found it, or as its name says.
 * @returns Null for a file whose sound cannot be read by parts.
 * @throws What `read` throws, or an error for a file that is not as it says.
 */
export async function soundOf(read: ReadBytes, size: number, mime: string): Promise<Sound | null> {
  switch (mime) {
    case 'audio/mpeg': return { seconds: null, parts: partsOfMp3(read, size) };
    case 'audio/wav': return soundOfWav(read, size);
    case 'audio/mp4': case 'video/mp4': case 'video/quicktime': return soundOfMp4(read, size);
    default: return null;
  }
}
