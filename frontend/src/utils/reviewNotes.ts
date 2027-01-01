/**
 * What someone says of a video, each thing at its second, or of an image or a document, each on its place, as
 * it travels in the answer to a review or in a comment on its issue: text that a person and an agent read as
 * it is, and that is read back to show it there and beside the next version. One block for each thing, since
 * an issue may have made several:
 *
 *     Notes on `teaser.mp4`, version 1:
 *     - 0:07 It stops at three hours. Let it go round.
 *     - 0:34 One second longer.
 *
 *     Notes on `plan.md`, version 2:
 *     1. Line 9, in “What changes for riders”, on “an extra fee”: How much? Say it here.
 *
 * What is already sent is only found again if this goes on reading it: a new way to say a place (places.ts)
 * has to leave the one before.
 */

import { clock } from '@/utils/clock';
import { placeText, readPlaced, type Place } from '@/utils/places';

export interface VideoNote {
  id: string;
  artifactId: string;
  /** Of its video, said with the note. */
  name: string;
  version: number;
  /** In seconds, with its decimals. Of one on a place, its turn among the others. */
  second: number;
  /** On an image or a document, where. */
  place?: Place;
  text: string;
}

/** A note as it was sent. */
export interface SentNote {
  second: number;
  place?: Place;
  text: string;
}

/** One with a mark on what moves along its video. */
export type MarkedNote = SentNote & Pick<VideoNote, 'id'>;

/** What was sent of one video, image or document. */
export interface SentNotes {
  name: string;
  version: number;
  notes: SentNote[];
}

const HEADING = /^Notes on `(.+)`, version (\d+):$/;
const NOTE = /^- ((?:\d+:)?\d+:\d\d) (.+)$/;

export const bySecond = (a: SentNote, b: SentNote) => a.second - b.second;

/** Whether a video that is at this second shows what a note is about: from its second, for two. */
export const isAt = ({ second }: SentNote, now: number) => now >= Math.floor(second) && now < Math.floor(second) + 2;

/** «1 note», «2 notes». */
export const countNotes = (n: number) => `${n} ${n === 1 ? 'note' : 'notes'}`;

/** What is said beside the way back. */
export const notesDeleted = (n: number) => (n === 1 ? 'Note deleted' : `${countNotes(n)} deleted`);

/** What is said before approving with notes that nobody has. */
export const notesWouldBeLost = (n: number) => `Your ${countNotes(n)} ${n === 1 ? 'is' : 'are'} not sent, and approving deletes ${n === 1 ? 'it' : 'them'}.`;

/** One that is on its way, among those already sent. */
export const asSent = ({ name, version, ...note }: VideoNote): SentNotes => ({ name, version, notes: [note] });

/** @param sent - What its issue has already: the notes on a place go on from its last number, as they do on screen. */
export function notesText(notes: VideoNote[], sent: SentNotes[] = []): string {
  const said = notes.filter(({ text }) => text.trim() !== '').sort(bySecond);
  const videos = [...new Set(said.map(({ artifactId }) => artifactId))].map((id) => said.filter(({ artifactId }) => artifactId === id));
  const sentOn = ({ name, version }: VideoNote) => sent.filter((one) => one.name === name && one.version === version).flatMap((one) => one.notes).filter(({ place }) => place).length;
  return videos.map((ofVideo) => [
    `Notes on \`${ofVideo[0].name}\`, version ${ofVideo[0].version}:`,
    ...ofVideo.map(({ second, place, text }, i) => `${place ? `${sentOn(ofVideo[0]) + i + 1}. ${placeText(place)}:` : `- ${clock(second)}`} ${text.trim().replace(/\s+/g, ' ')}`),
  ].join('\n')).join('\n\n');
}

const secondsOf = (moment: string) => moment.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);

/** The notes in a comment, by what they are on: none in one that says something else. */
export function readNotes(text: string): SentNotes[] {
  const videos: SentNotes[] = [];
  for (const line of text.split('\n')) {
    const [, name, version] = HEADING.exec(line) ?? [];
    const [, moment, says] = NOTE.exec(line) ?? [];
    const notes = videos.at(-1)?.notes;
    const placed = notes && readPlaced(line);
    if (name) videos.push({ name, version: Number(version), notes: [] });
    else if (moment) notes?.push({ second: secondsOf(moment), text: says });
    else if (placed) notes.push({ ...placed, second: notes.length });
  }
  return videos.filter(({ notes }) => notes.length > 0);
}
