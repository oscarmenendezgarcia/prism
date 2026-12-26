/**
 * Frames from all along a video that is on the server, without downloading it.
 *
 * Asking a <video> for a moment makes it fetch all there is from the key frame before it: twelve
 * moments of one of 106 MB were 85 MB. The key frames alone, which need no other, are some 2 MB of
 * it. An MP4 or a MOV has an index that says where they are, so those are read, and put together as
 * a video of their own, of one second each, that any browser opens. Not with WebCodecs, which a
 * browser does not have where Prism is opened over http.
 */

import { boxesIn, find, openMp4, type Box, type Mp4, type ReadBytes, type Sample } from '@/utils/mp4';

export interface KeyFrames {
  /** An MP4 with nothing else: the first from second 0 to 1, the next to 2… */
  clip: Blob;
  /** When each of them is, in the video they are from. */
  times: number[];
}

/** What each of them lasts in the clip. */
export const FRAME_SECONDS = 1;

/** Of all the frames together. Those of a video where every frame is a key one are large. */
const FRAMES_MAX_BYTES = 8 * 1024 * 1024;
/** What the end of a track header says of the picture: its layer, its turn and its size. */
const TRACK_LOOK = 60;

/** Up to `most` of them, for moments all along the video, and no heavier than they may be. */
function spread(frames: Sample[], seconds: number, most: number): Sample[] {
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
function clipOf({ data }: Mp4, track: Box, frames: Uint8Array[]): Blob | null {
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
  const movie = await openMp4(read, size);
  const track = movie?.trackOf('vide');
  if (!movie || !track) return null;
  const all: Sample[] = [];
  for (const sample of movie.samplesOf(track)) if (sample.isKey && sample.size <= FRAMES_MAX_BYTES) all.push(sample);
  if (all.length === 0) return null;

  const chosen = spread(all, movie.seconds, most);
  const frames: Uint8Array[] = [];
  // One at a time: the video goes first.
  for (const { offset, size: length } of chosen) frames.push(new Uint8Array(await read(offset, offset + length)));
  const clip = clipOf(movie, track, frames);
  return clip && { clip, times: chosen.map(({ time }) => time) };
}
