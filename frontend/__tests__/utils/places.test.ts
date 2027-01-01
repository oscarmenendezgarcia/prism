/**
 * How the place of a note is said, and read back. What was sent lives only as that text: if one of these has
 * to change, what is already in the comments of an issue is not found any more.
 */

import { describe, expect, it } from 'vitest';
import { placeLabel, placeName, placeState, placeText, readPlaced, type Place, type Words } from '../../src/utils/places';
import { notesText, readNotes, type VideoNote } from '../../src/utils/reviewNotes';

const words = (of: Partial<Words>): Place => ({ kind: 'words', quote: 'x', nth: 1, section: null, line: null, ...of });
const noteOn = (place: Place, i: number, text = `Say it ${i}`): VideoNote => ({ id: `${i}`, artifactId: 'plan', name: 'plan `b`.md', version: 3, second: i, place, text });

const SAID: Array<[string, Place]> = [
  ['At 50% across, 25% down (pixel 800, 300 of 1600 × 1200)', { kind: 'spot', x: 0.5, y: 0.25, size: { width: 1600, height: 1200 } }],
  ['On the whole document', { kind: 'whole' }],
  ['Line 9, in “What changes: riders”, on “an extra fee”', words({ quote: 'an extra fee', section: 'What changes: riders', line: 9 })],
  ['In “Prices”, on “Book now”', words({ quote: 'Book now', section: 'Prices' })],
  ['Line 3, on “He said: go”', words({ quote: 'He said: go', line: 3 })],
  ['On “with "straight" quotes: and a colon” (2nd time it is said)', words({ quote: 'with "straight" quotes: and a colon', nth: 2 })],
  ['On “3 (2nd time it is said)”', words({ quote: '3 (2nd time it is said)' })],
  ['Line 120, on “After that we charge … with an adult” (13th time it is said)', words({ quote: 'After that we charge … with an adult', nth: 13, line: 120 })],
  ['On “10” (22nd time it is said)', words({ quote: '10', nth: 22 })],
  ['On “10” (111th time it is said)', words({ quote: '10', nth: 111 })],
];

describe('a place', () => {
  it.each(SAID)('is said «%s», and read back as it was', (said, place) => {
    expect(placeText(place)).toBe(said);
    expect(readPlaced(`4. ${said}: Too long.`)).toEqual({ place, text: 'Too long.' });
  });

  it.each(['Plain.', 'With a colon: yes', 'on “this”: no', '- 0:07 trick', '1. In “a”, on “b”: c', 'On the whole document: x', 'ñ é 🚲', '“'])('goes with a note that says %j', (text) => {
    expect(readNotes(notesText(SAID.map(([, place], i) => noteOn(place, i, text))))[0].notes.map((note) => note.text)).toEqual(SAID.map(() => text));
  });

  it.each(['1. Shorter: yes', '1. On “”: nothing', '1. In “”, on “a”: nothing', 'On “a”: with no number', '1. On “a” and more: no', '1. On “never closed: no', '1. At NaN% across, NaN% down (pixel NaN, NaN of 0 × 0): no', '1. At 0% across, 0% down (pixel 0, 0 of 0 × 0): no', '1. At 900% across, 0% down (pixel 900, 0 of 100 × 100): no'])('is not in %j', (line) => {
    expect(readPlaced(line)).toBeNull();
  });

  it('is named for who reads the list and for who hears it', () => {
    expect([placeLabel(SAID[2][1]), placeLabel(SAID[1][1]), placeLabel(SAID[0][1])]).toEqual(['What changes: riders · “an extra fee”', 'The whole document', null]);
    expect(placeName(SAID[0][1])).toBe('50% across, 25% down');
  });
});

describe('in a later version', () => {
  it('says of some words whether they are there, and of a long piece only what it knows', () => {
    expect([placeState(SAID[2][1], true), placeState(SAID[7][1], true), placeState(SAID[7][1], false)]).toEqual(['These words are the same', 'It begins and ends the same', 'These words changed']);
  });
});

describe('the notes on a document', () => {
  it('travel as text, one on each line, in the order they are read, and are read back in it', () => {
    const notes = [noteOn(SAID[2][1], 7, ' How\n much? '), noteOn(SAID[1][1], 1, 'Too long')];
    const said = notesText(notes);
    expect(said).toBe('Notes on `plan `b`.md`, version 3:\n1. On the whole document: Too long\n2. Line 9, in “What changes: riders”, on “an extra fee”: How much?');
    expect(readNotes(`Hello.\n\n${said}`)).toEqual([{ name: 'plan `b`.md', version: 3, notes: [{ second: 0, place: SAID[1][1], text: 'Too long' }, { second: 1, place: SAID[2][1], text: 'How much?' }] }]);
  });

  it('go on counting after those already sent', () => {
    const said = readNotes('Notes on `plan `b`.md`, version 3:\n1. On the whole document: a\n2. On “b”: c\n\nNotes on `plan `b`.md`, version 2:\n1. On the whole document: of another\n\nNotes on `plan `b`.md`, version 3:\n1. On “d”: e');
    expect(notesText([noteOn(SAID[1][1], 1), { ...noteOn(SAID[1][1], 1), artifactId: 'home', name: 'home.md' }], said)).toMatch(/^.*version 3:\n4\. On the whole document: .*\n\n.*home.*\n1\. On the whole/);
  });

  it('go beside those on a video of the same issue, each as its own', () => {
    const said = notesText([noteOn(SAID[1][1], 1), { id: 'v', artifactId: 'clip', name: 'clip.mp4', version: 1, second: 7.4, text: 'It stops' }]);
    expect(said).toBe('Notes on `plan `b`.md`, version 3:\n1. On the whole document: Say it 1\n\nNotes on `clip.mp4`, version 1:\n- 0:07 It stops');
    expect(readNotes(said)[1]).toEqual({ name: 'clip.mp4', version: 1, notes: [{ second: 7, text: 'It stops' }] });
  });
});
