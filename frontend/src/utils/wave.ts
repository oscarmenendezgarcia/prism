/**
 * The wave of a sound: how loud it is all along. A browser works it out once, from the sound itself,
 * and the server keeps it with more levels than any screen draws: each bar is all of those under it.
 */

import { READ_BY_PARTS, soundOf, type SoundPart } from '@/utils/sound';
import type { ReadBytes } from '@/utils/mp4';

/** As the server keeps it. */
export interface TakenWave {
  /** A byte for each, from 0 to 255: the loudest is always 255. */
  levels: Uint8Array<ArrayBuffer>;
  seconds: number;
}

const LEVELS = 1000;
/** Longer than any sound of 200 MB worth its wave: a file may say it has one value a second, and each would be kept. */
const SECONDS_MAX = 12 * 60 * 60;
/** To take it, all of the sound is read. A phone, perhaps far from home, does not do it for more: an hour of MP3 is 57 MB. */
const PHONE_MAX_BYTES = 64 * 1024 * 1024;
/** How many times a second it is measured. How long the sound is, is only known at its end. */
const PER_SECOND = 100;
/** So that what is quiet looks quiet: a sound half as strong is a third as tall. */
const CONTRAST = 1.5;

// ── Taking it ──

/** The sum of some values, each squared. */
function powerOf(values: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i += 1) sum += values[i] * values[i];
  return sum;
}

/** The strength of each moment of a part, squared: the mean of what is heard in it, and not its peak. */
function powersOf({ channels, rate }: SoundPart): number[] {
  const count = Math.max(1, Math.round(rate / PER_SECOND));
  const length = channels[0]?.length ?? 0;
  return Array.from({ length: Math.ceil(length / count) }, (_, i) => {
    const [from, to] = [i * count, Math.min((i + 1) * count, length)];
    return channels.reduce((sum, values) => sum + powerOf(values, from, to), 0) / ((to - from) * channels.length);
  });
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** So many of them, each the mean of those it stands for; or the same one again, when there are fewer. */
function grouped(values: number[], count: number): number[] {
  return Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i / count) * values.length);
    return mean(values.slice(from, Math.max(from + 1, Math.floor(((i + 1) / count) * values.length))));
  });
}

/** Whether to take it, here. */
export const isWaveForHere = (size: number, mime: string): boolean =>
  READ_BY_PARTS.includes(mime) && (size <= PHONE_MAX_BYTES || !window.matchMedia('(pointer: coarse)').matches);

/** @returns Null for a file whose wave this browser cannot take. */
export async function takeWave(read: ReadBytes, size: number, mime: string): Promise<TakenWave | null> {
  try {
    const sound = await soundOf(read, size, mime);
    if (!sound || (sound.seconds ?? 0) > SECONDS_MAX) return null;
    const powers: number[] = [];
    let heard = 0;
    for await (const part of sound.parts) {
      for (const power of powersOf(part)) powers.push(power);
      heard += (part.channels[0]?.length ?? 0) / part.rate;
      if (heard > SECONDS_MAX) return null;
    }
    if (heard === 0) return null;
    const strengths = grouped(powers, LEVELS).map(Math.sqrt);
    const loudest = strengths.reduce((most, strength) => Math.max(most, strength), 0);
    return { levels: Uint8Array.from(strengths, (strength) => (loudest > 0 ? Math.round((strength / loudest) * 255) : 0)), seconds: sound.seconds ?? heard };
  } catch {
    return null;
  }
}

/** The levels as the server sends them. */
export const levelsOf = (base64: string): number[] => Array.from(atob(base64), (letter) => letter.charCodeAt(0));

// ── Drawing it ──

/** Of each bar, from 0 to 1. The loudest is as tall as there is room. */
export function barsOf(levels: number[], count: number): number[] {
  const strengths = grouped(levels.map((level) => level * level), count).map(Math.sqrt);
  const loudest = Math.max(...strengths, 1e-6);
  return strengths.map((strength) => (strength / loudest) ** CONTRAST);
}

interface Shape {
  width: number;
  height: number;
  /** Of a bar, and of the gap after it. */
  bar: number;
  gap: number;
}

/** All the bars, as one path: from the middle, up and down, with their ends round. */
export function wavePath(levels: number[], { width, height, bar, gap }: Shape): string {
  const count = Math.max(1, Math.floor((width + gap) / (bar + gap)));
  const r = bar / 2;
  return barsOf(levels, count).map((strength, i) => {
    const h = Math.max(bar, strength * height);
    return `M${((i * (width + gap)) / count).toFixed(2)} ${((height - h) / 2 + r).toFixed(2)}a${r} ${r} 0 0 1 ${bar} 0v${(h - bar).toFixed(2)}a${r} ${r} 0 0 1 ${-bar} 0z`;
  }).join('');
}

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800];
/** What a moment written under it takes, with the room around it. */
const MOMENT_PX = 72;

/** The moments written under it: as many as fit, never on its end. */
export function momentsOf(duration: number, width: number): number[] {
  if (!(duration > 0) || width <= 0) return [];
  const step = STEPS.find((seconds) => (seconds / duration) * width >= MOMENT_PX) ?? 3600;
  return Array.from({ length: Math.ceil(duration / step) }, (_, i) => i * step).filter((at) => ((duration - at) / duration) * width > MOMENT_PX * 0.67);
}
