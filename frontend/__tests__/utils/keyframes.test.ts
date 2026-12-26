/** The frames for the strip of a video: found with its index alone, without reading the rest of it. */

import { describe, expect, it } from 'vitest';
import { keyFrames } from '../../src/utils/keyframes';
import type { ReadBytes } from '../../src/utils/mp4';

const u32 = (...values: number[]) => values.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
const box = (type: string, ...parts: number[][]) => { const body = parts.flat(); return [...u32(body.length + 8), ...ascii(type), ...body]; };

const SAMPLES = 40;
const SAMPLE_BYTES = 10;
/** Each frame is ten times its number. */
const MEDIA = Array.from({ length: SAMPLES * SAMPLE_BYTES }, (_, i) => Math.floor(i / SAMPLE_BYTES) + 1);

interface Shape { indexFirst?: boolean; far?: boolean; keys?: number[] | null; count?: number; sizeOf?: (sample: number) => number }

/** Four frames a second for ten seconds, in chunks of eight: a sound track first, as phones write them. */
function movie({ indexFirst = false, far = false, keys = [1, 9, 17, 25, 33], count = SAMPLES, sizeOf = () => SAMPLE_BYTES }: Shape = {}) {
  const kind = box('ftyp', ascii('isom'), u32(0));
  const index = (mediaAt: number) => {
    const chunks = [0, 8, 16, 24, 32].map((first) => mediaAt + first * SAMPLE_BYTES);
    const table = box('stbl',
      box('stsd', u32(0, 0)), box('stts', u32(0, 1, SAMPLES, 250)), ...(keys ? [box('stss', u32(0, keys.length, ...keys))] : []),
      box('stsc', u32(0, 1, 1, 8, 1)), box('stsz', u32(0, 0, count, ...Array.from({ length: SAMPLES }, (_, i) => sizeOf(i + 1)))),
      far ? box('co64', u32(0, chunks.length, ...chunks.flatMap((at) => [0, at]))) : box('stco', u32(0, chunks.length, ...chunks)));
    const track = (handler: string) => box('trak', box('tkhd', u32(...Array<number>(21).fill(0))),
      box('mdia', box('mdhd', u32(0, 0, 0, 1000, 10_000, 0)), box('hdlr', u32(0, 0), ascii(handler), u32(0, 0, 0, 0)), box('minf', box('vmhd', u32(0, 0, 0)), table)));
    return box('moov', box('mvhd', u32(0, 0, 0, 1000, 10_000)), track('soun'), track('vide'));
  };
  const media = box('mdat', MEDIA);
  return new Uint8Array(indexFirst ? [...kind, ...index(kind.length + index(0).length + 8), ...media] : [...kind, ...media, ...index(kind.length + 8)]);
}

function reader(file: Uint8Array) {
  const asked: number[] = [];
  const read: ReadBytes = async (from, to) => { asked.push(to - from); return file.slice(from, to).buffer; };
  return { read, asked };
}
const framesOf = async (clip: Blob) => {
  const bytes = await new Promise<Uint8Array>((resolve) => {
    const reading = new FileReader();
    reading.onload = () => resolve(new Uint8Array(reading.result as ArrayBuffer));
    reading.readAsArrayBuffer(clip);
  });
  return [...bytes.slice(-SAMPLE_BYTES * 5)].filter((_, i) => i % SAMPLE_BYTES === 0);
};

describe('the key frames of a video', () => {
  it.each<[string, Shape]>([['at its end', {}], ['at its beginning', { indexFirst: true }], ['with places past 4 GB', { far: true }]])('are found with the index %s', async (_, shape) => {
    const file = movie(shape);
    const { read } = reader(file);
    const found = await keyFrames(read, file.length, 5);
    expect(found!.times).toEqual([0, 2, 4, 6, 8]);
    expect(await framesOf(found!.clip)).toEqual([1, 9, 17, 25, 33]);
  });

  it('are all that is read of the picture', async () => {
    const file = movie();
    const { read, asked } = reader(file);
    await keyFrames(read, file.length, 5);
    expect(asked.filter((bytes) => bytes === SAMPLE_BYTES)).toHaveLength(5);
    expect(asked).toHaveLength(3 + 1 + 5);
  });

  it('are each asked for once, though fewer than were wanted', async () => {
    const file = movie({ keys: [1, 21] });
    expect((await keyFrames(reader(file).read, file.length, 12))!.times).toEqual([0, 5]);
  });

  it('are any frame, when it does not say which', async () => {
    const file = movie({ keys: null });
    expect((await keyFrames(reader(file).read, file.length, 5))!.times).toEqual([1, 3, 5, 7, 9]);
  });

  it('leave out one that would be past the end of the file', async () => {
    const file = movie({ keys: [1, 40], sizeOf: (sample) => (sample === 40 ? 0xfffffff0 : SAMPLE_BYTES) });
    expect((await keyFrames(reader(file).read, file.length, 5))!.times).toEqual([0]);
  });

  it('are none in what is not an MP4, or says what cannot be', async () => {
    const webm = new Uint8Array(400).fill(0x1a);
    expect(await keyFrames(reader(webm).read, webm.length, 5)).toBeNull();
    const broken = movie({ count: 0xffffffff });
    expect(await keyFrames(reader(broken).read, broken.length, 5)).toBeNull();
  });
});
