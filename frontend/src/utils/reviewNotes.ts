/**
 * What someone says of a video, each thing at its second, as it travels in the answer to a review or in a
 * comment on its issue: text that a person and an agent read as it is, and that is read back to show it on
 * the video and beside its next version. One block for each video, since an issue may have made several:
 *
 *     Notes on `teaser.mp4`, version 1:
 *     - 0:07 It stops at three hours. Let it go round.
 *     - 0:34 One second longer.
 */

import { clock } from '@/utils/clock';

export interface VideoNote {
  id: string;
  artifactId: string;
  /** Of its video, said with the note. */
  name: string;
  version: number;
  /** In seconds, with its decimals. */
  second: number;
  text: string;
}

/** A note as it was sent. */
export interface SentNote {
  second: number;
  text: string;
}

/** One with a mark on what moves along its video. */
export type MarkedNote = SentNote & Pick<VideoNote, 'id'>;

/** What was sent of one video. */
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

/** What is said before approving with notes that nobody has. */
export const notesWouldBeLost = (n: number) => `Your ${countNotes(n)} ${n === 1 ? 'is' : 'are'} not sent, and approving deletes ${n === 1 ? 'it' : 'them'}.`;

export function notesText(notes: VideoNote[]): string {
  const said = notes.filter(({ text }) => text.trim() !== '').sort(bySecond);
  const videos = [...new Set(said.map(({ artifactId }) => artifactId))].map((id) => said.filter(({ artifactId }) => artifactId === id));
  return videos.map((ofVideo) => [
    `Notes on \`${ofVideo[0].name}\`, version ${ofVideo[0].version}:`,
    ...ofVideo.map(({ second, text }) => `- ${clock(second)} ${text.trim().replace(/\s+/g, ' ')}`),
  ].join('\n')).join('\n\n');
}

const secondsOf = (moment: string) => moment.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);

/** The notes in a comment, by video: none in one that says something else. */
export function readNotes(text: string): SentNotes[] {
  const videos: SentNotes[] = [];
  for (const line of text.split('\n')) {
    const [, name, version] = HEADING.exec(line) ?? [];
    const [, moment, says] = NOTE.exec(line) ?? [];
    if (name) videos.push({ name, version: Number(version), notes: [] });
    else if (moment) videos.at(-1)?.notes.push({ second: secondsOf(moment), text: says });
  }
  return videos.filter(({ notes }) => notes.length > 0);
}
