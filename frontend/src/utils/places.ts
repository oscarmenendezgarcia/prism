/**
 * Where on something that is not a video a note is, and how it is said: in words that a person and an
 * agent read as they are, and that are read back to show the note in its place.
 *
 *     1. At 32% across, 41% down (pixel 512, 492 of 1600 × 1200): It gets lost here.
 *     2. Line 9, in “What changes for riders”, on “up to three hours”: Say what the fourth costs.
 *     3. On the whole document: Too long.
 */

/** On an image: from its top left corner, from 0 to 1, and its size in pixels. */
export interface Spot { kind: 'spot'; x: number; y: number; size: { width: number; height: number } }

/** On some words of a document. */
export interface Words {
  kind: 'words';
  /** What it says there, with single spaces. Of a long one, how it begins and how it ends, with “ … ” between. */
  quote: string;
  /** Which of the times it is said, from 1. */
  nth: number;
  /** The heading it is under. */
  section: string | null;
  /** Of the file, when whoever writes it has lines: a text. */
  line: number | null;
}

/** On a document, and on no words of it: what has none, like a drawing, or all of it. */
export interface Whole { kind: 'whole' }

export type Place = Spot | Words | Whole;

/** A place, and its turn among the notes of a document, which go as they are read. Those of an image go as they are written. */
export interface Placed { place: Place; second?: number }

/** What became of the words of a note in a later version. Of a long one only how it begins and ends is known. */
export function placeState(place: Place | undefined, isThere: boolean): string {
  if (!isThere) return 'These words changed';
  return place?.kind === 'words' && place.quote.includes(' … ') ? 'It begins and ends the same' : 'These words are the same';
}

const percent = (part: number) => `${Math.round(part * 100)}%`;
const ordinal = (n: number) => `${n}${/1\d$/.test(`${n}`) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const WHOLE = 'On the whole document';

export function placeText(place: Place): string {
  if (place.kind === 'whole') return WHOLE;
  if (place.kind === 'spot') {
    const { x, y, size: { width, height } } = place;
    return `At ${percent(x)} across, ${percent(y)} down (pixel ${Math.round(x * width)}, ${Math.round(y * height)} of ${width} × ${height})`;
  }
  const { quote, nth, section, line } = place;
  const said = [line !== null && `line ${line}`, section && `in “${section}”`, `on “${quote}”${nth > 1 ? ` (${ordinal(nth)} time it is said)` : ''}`].filter(Boolean).join(', ');
  return said[0].toUpperCase() + said.slice(1);
}

const SPOT = /^At \d+% across, \d+% down \(pixel (\d+), (\d+) of (\d+) × (\d+)\)$/;
const WORDS = /^(?:line (\d+), )?(?:in “([^”]+)”, )?on “([^”]+)”(?: \((\d+)\w+ time it is said\))?$/i;

function readPlace(said: string): Place | null {
  if (said === WHOLE) return { kind: 'whole' };
  const spot = SPOT.exec(said);
  if (spot) {
    const [x, y, width, height] = spot.slice(1).map(Number);
    return x <= width && y <= height && width > 0 && height > 0 ? { kind: 'spot', x: x / width, y: y / height, size: { width, height } } : null;
  }
  const words = WORDS.exec(said);
  if (!words) return null;
  const [, line, section = null, quote, nth = 1] = words;
  return { kind: 'words', quote, nth: Number(nth), section, line: line ? Number(line) : null };
}

/** One line of a comment: its place, and what was said. */
export function readPlaced(line: string): { place: Place; text: string } | null {
  const [, said, text] = /^\d+\. ((?:At \d+%|(?:Line|In|On)\b)(?:“[^”]*”|[^“:])*): (.+)$/.exec(line) ?? [];
  const place = said ? readPlace(said) : null;
  return place && { place, text };
}

/** What a note is on, as the agent will read it, over its words. Null on an image, where its mark says it. */
export function placeLabel(place: Place): string | null {
  if (place.kind === 'spot') return null;
  return place.kind === 'whole' ? 'The whole document' : `${place.section ? `${place.section} · ` : ''}“${place.quote}”`;
}

/** For whoever cannot see where it is. */
export const placeName = (place: Place): string => (place.kind === 'spot' ? `${percent(place.x)} across, ${percent(place.y)} down` : placeLabel(place)!);
