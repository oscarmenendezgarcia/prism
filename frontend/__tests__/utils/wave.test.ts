/** The wave of a sound: heard a part at a time, whatever its kind, and drawn. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReadBytes } from '../../src/utils/mp4';
import { barsOf, levelsOf, momentsOf, takeWave, wavePath } from '../../src/utils/wave';

const MB = 1024 * 1024;
const u16 = (v: number) => [v & 255, (v >> 8) & 255];
const u32 = (v: number) => [...u16(v & 0xffff), ...u16(v >>> 16)];
const big = (...values: number[]) => values.flatMap((v) => u32(v).reverse());
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
const box = (type: string, ...parts: number[][]) => { const body = parts.flat(); return [...big(body.length + 8), ...ascii(type), ...body]; };

function reader(file: Uint8Array) {
  const asked: number[] = [];
  const read: ReadBytes = async (from, to) => { asked.push(to - from); return file.slice(from, to).buffer; };
  return { read, asked };
}

/** Quiet and then loud, one moment of each channel after another. */
function wav({ kind = 1, bits = 16, count = 2, seconds = 2, before = [] as number[], said = undefined as number | undefined } = {}) {
  const rate = 8000;
  const width = (bits / 8) * count;
  const data = new DataView(new ArrayBuffer(rate * seconds * width));
  for (let at = 0; at < data.byteLength; at += bits / 8) {
    const value = at < data.byteLength / 2 ? 0.25 : -0.5;
    if (kind === 3) data.setFloat32(at, value, true);
    else if (bits === 8) data.setUint8(at, 128 + value * 128);
    else if (bits === 16) data.setInt16(at, value * 2 ** 15, true);
    else if (bits === 24) data.setInt16(at + 1, value * 2 ** 15, true);
    else data.setInt32(at, value * 2 ** 31, true);
  }
  const head = [...ascii('RIFF'), ...u32(0), ...ascii('WAVE'), ...before,
    ...ascii('fmt '), ...u32(16), ...u16(kind), ...u16(count), ...u32(rate), ...u32(rate * width), ...u16(width), ...u16(bits),
    ...ascii('data'), ...u32(said ?? data.byteLength)];
  const file = new Uint8Array(head.length + data.byteLength);
  file.set(head);
  file.set(new Uint8Array(data.buffer), head.length);
  return file;
}

/** What the browser is given to open. */
let opened: Uint8Array[];
beforeEach(() => {
  opened = [];
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData(part: ArrayBuffer) {
      opened.push(new Uint8Array(part));
      const values = new Float32Array(22_050).fill(opened.length === 1 ? 0.25 : 0.5);
      return { numberOfChannels: 1, sampleRate: 22_050, getChannelData: () => values };
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the wave of a WAV', () => {
  it.each([[1, 8], [1, 16], [1, 24], [1, 32], [3, 32]])('of kind %i and %i bits is of its own values', async (kind, bits) => {
    const file = wav({ kind, bits });
    const { levels, seconds } = (await takeWave(reader(file).read, file.length, 'audio/wav'))!;
    expect([levels.length, seconds, levels[0], levels[499], levels[500], levels[999]]).toEqual([1000, 2, 128, 128, 255, 255]);
    expect(opened).toHaveLength(0);
  });

  it('is found after what other programs write before it, and when it does not say how long it is', async () => {
    const file = wav({ before: [...ascii('LIST'), ...u32(3), 1, 2, 3, 0], said: 0xffffffff });
    expect((await takeWave(reader(file).read, file.length, 'audio/wav'))!.seconds).toBe(2);
  });

  it('is read a part at a time', async () => {
    const file = wav({ seconds: 100 });
    const { read, asked } = reader(file);
    await takeWave(read, file.length, 'audio/wav');
    expect(Math.max(...asked)).toBeLessThanOrEqual(MB);
  });

  it('is flat with no sound in it', async () => {
    const file = wav().fill(0, 44);
    expect((await takeWave(reader(file).read, file.length, 'audio/wav'))!.levels.every((level) => level === 0)).toBe(true);
  });

  it('is none of one made to fill the memory of whoever opens it', async () => {
    const slow = wav({ bits: 8, count: 1, seconds: 400 });
    new DataView(slow.buffer).setUint32(24, 1, true);
    const { read, asked } = reader(slow);
    expect(await takeWave(read, slow.length, 'audio/wav')).toBeNull();
    expect(Math.max(...asked)).toBeLessThan(100);
    const wide = wav({ bits: 8, count: 60_000, seconds: 0.001 });
    expect(await takeWave(reader(wide).read, wide.length, 'audio/wav')).toBeNull();
  });

  it('is none of one that is packed, or has nothing', async () => {
    const packed = wav({ kind: 7, bits: 8 });
    expect(await takeWave(reader(packed).read, packed.length, 'audio/wav')).toBeNull();
    const empty = wav({ seconds: 0 });
    expect(await takeWave(reader(empty).read, empty.length, 'audio/wav')).toBeNull();
  });
});

describe('the wave of an MP3', () => {
  const FRAME = 417;
  const mp3 = (frames: number, tag: number[] = []) => {
    const file = new Uint8Array(tag.length + frames * FRAME);
    file.set(tag);
    for (let i = 0; i < frames; i += 1) file.set([0xff, 0xfb, 0x90, 0x44], tag.length + i * FRAME);
    return file;
  };

  it('is of whole frames, past its tag, each in one part only', async () => {
    const tag = [...ascii('ID3'), 4, 0, 0, 0, 0, 1, 0, ...Array<number>(128).fill(0xff)];
    const file = mp3(6000, tag);
    const wave = (await takeWave(reader(file).read, file.length, 'audio/mpeg'))!;
    expect(opened).toHaveLength(3);
    for (const part of opened) expect([...part.slice(0, 2), part.length % FRAME]).toEqual([0xff, 0xfb, 0]);
    expect(opened.reduce((sum, part) => sum + part.length, 0)).toBe(6000 * FRAME);
    expect([wave.seconds, wave.levels[0], wave.levels[999]]).toEqual([3, 128, 255]);
  });

  it('is none of what has no frames', async () => {
    const file = new Uint8Array(3 * MB);
    expect(await takeWave(reader(file).read, file.length, 'audio/mpeg')).toBeNull();
  });
});

describe('the wave of an M4A', () => {
  const COUNT = 2000;
  const SIZE = 10;
  function m4a({ kind = 2, handler = 'soun' } = {}) {
    const type = box('ftyp', ascii('M4A '), big(0));
    // AAC-LC (2), 44100 Hz (4), two channels.
    const config = [(kind << 3) | 2, (0 << 7) | (2 << 3)];
    const esds = box('esds', big(0), [3, 25, 0, 0, 0, 4, 17, ...Array<number>(13).fill(0), 5, 2, ...config]);
    const index = box('moov', box('mvhd', big(0, 0, 0, 1000, 46_000)), box('trak', box('mdia', box('mdhd', big(0, 0, 0, 44_100, COUNT * 1024, 0)), box('hdlr', big(0, 0), ascii(handler), big(0, 0, 0, 0)),
      box('minf', box('stbl', box('stsd', big(0, 1), box('mp4a', Array<number>(28).fill(0), esds)), box('stts', big(0, 1, COUNT, 1024)),
        box('stsc', big(0, 1, 1, COUNT, 1)), box('stsz', big(0, SIZE, COUNT)), box('stco', big(0, 1, type.length + 8)))))));
    return new Uint8Array([...type, ...box('mdat', Array.from({ length: COUNT * SIZE }, (_, i) => Math.floor(i / SIZE) & 255)), ...index]);
  }

  it('is of its bits, each with what lets it be opened on its own', async () => {
    const file = m4a();
    const { read, asked } = reader(file);
    const wave = (await takeWave(read, file.length, 'audio/mp4'))!;
    expect(opened.map((part) => part.length / (SIZE + 7))).toEqual([1500, 500]);
    const bit = [...opened[0].slice(17, 34)];
    expect(bit).toEqual([0xff, 0xf1, 0x50, 0x80, 0x02, 0x3f, 0xfc, ...Array<number>(SIZE).fill(1)]);
    expect(wave.seconds).toBe(46);
    expect(asked.filter((bytes) => bytes === 1500 * SIZE || bytes === 500 * SIZE)).toHaveLength(2);
  });

  it('is none of another kind of sound, or of a video without it', async () => {
    for (const shape of [{ kind: 17 }, { handler: 'vide' }]) {
      const file = m4a(shape);
      expect(await takeWave(reader(file).read, file.length, 'video/mp4')).toBeNull();
    }
  });
});

it('there is none of what does not come, or of what no browser hears by parts', async () => {
  expect(await takeWave(async () => { throw new Error('gone'); }, MB, 'audio/mpeg')).toBeNull();
  expect(await takeWave(reader(new Uint8Array(MB)).read, MB, 'video/webm')).toBeNull();
});

describe('drawn', () => {
  it('has the levels of the server', () => expect(levelsOf(btoa('\x00\x80\xff'))).toEqual([0, 128, 255]));

  it('has a bar for each part, the loudest as tall as there is room', () => {
    const bars = barsOf([0, 0, 128, 128, 255, 255], 3);
    expect([bars[0], bars[2]]).toEqual([0, 1]);
    expect(bars[1]).toBeCloseTo(0.355, 2);
    expect(barsOf([0], 4)).toEqual([0, 0, 0, 0]);
  });

  it('goes from side to side, whatever the width', () => {
    const path = wavePath([10, 200, 90], { width: 200, height: 50, bar: 4, gap: 3 });
    expect(path.match(/M/g)).toHaveLength(29);
    expect(path).toMatch(/^M0\.00 /);
  });

  it('says as many moments as fit, none on its end', () => {
    expect(momentsOf(60, 400)).toEqual([0, 15, 30, 45]);
    expect(momentsOf(3600, 400)).toEqual([0, 900, 1800, 2700]);
    expect([momentsOf(0, 400), momentsOf(60, 0)]).toEqual([[], []]);
  });
});
