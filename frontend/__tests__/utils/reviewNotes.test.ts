import { describe, expect, it } from 'vitest';
import { isAt, notesText, readNotes, type VideoNote } from '../../src/utils/reviewNotes';

const note = (second: number, text: string, over: Partial<VideoNote> = {}): VideoNote => ({ id: `${second}${text}`, artifactId: 'wide', name: 'wide.mp4', version: 1, second, text, ...over });
const TALL = { artifactId: 'tall', name: 'tall `cut`.mp4', version: 2 };

describe('the notes of a review', () => {
  const NOTES = [note(34.8, ' One second\n\nlonger. '), note(12, 'Too dark', TALL), note(7.2, 'Let it go round'), note(3, '  '), note(3671, 'The end')];

  it('are said by video and in order, each on a line', () => {
    expect(notesText(NOTES)).toBe([
      'Notes on `wide.mp4`, version 1:', '- 0:07 Let it go round', '- 0:34 One second longer.', '- 1:01:11 The end', '',
      'Notes on `tall `cut`.mp4`, version 2:', '- 0:12 Too dark',
    ].join('\n'));
  });

  it('are read back as they were said', () => {
    expect(readNotes(notesText(NOTES))).toEqual([
      { name: 'wide.mp4', version: 1, notes: [{ second: 7, text: 'Let it go round' }, { second: 34, text: 'One second longer.' }, { second: 3671, text: 'The end' }] },
      { name: 'tall `cut`.mp4', version: 2, notes: [{ second: 12, text: 'Too dark' }] },
    ]);
  });

  it.each(['Make it shorter', '- 0:07 with no video', 'Notes on `wide.mp4`, version 1:\nnothing'])('are none in %j', (text) => {
    expect(readNotes(text)).toEqual([]);
  });

  it('are of what the video shows from their second on, for two', () => {
    expect([6.9, 7, 8.9, 9].map((now) => isAt(note(7.6, 'x'), now))).toEqual([false, true, true, false]);
  });
});
