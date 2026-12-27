/** The notes of a review on what moves along a video or a sound, each at its moment. */

import type { CSSProperties } from 'react';
import type { VideoPlayer } from '@/hooks/useVideo';
import { clock } from '@/utils/clock';
import { isAt, type MarkedNote } from '@/utils/reviewNotes';

interface NoteMarksProps {
  notes: MarkedNote[];
  player: VideoPlayer;
  onNote: (note: MarkedNote) => void;
  /** Where they are, from the top. */
  height: string;
}

/** For the eye and the finger. The list of the notes has the same, with its words. */
export function NoteMarks({ notes, player: { duration, second }, onNote, height }: NoteMarksProps) {
  if (duration === null) return null;
  return notes.map((note) => (
    <span
      key={note.id}
      style={{ '--at': note.second / duration } as CSSProperties} // lint-ok: where it is depends on the note
      className={`at-moment grid ${height}`}
    >
      <button type="button" tabIndex={-1} aria-hidden="true" title={`${clock(note.second)} ${note.text}`} onClick={() => onNote(note)} data-testid="note-mark" className="pointer-coarse:touch-hit press">
        <span className={`block size-4 -rotate-45 rounded-full rounded-bl-[3px] bg-primary ring-2 ring-background transition-[scale] duration-base ease-out ${isAt(note, second) ? 'scale-[1.35]' : ''}`} />
      </button>
    </span>
  ));
}
