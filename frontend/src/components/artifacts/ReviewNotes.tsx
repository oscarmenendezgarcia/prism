/**
 * The notes of a review, beside the video: those of this video, which go to their second, how many there
 * are of the other videos of the issue, and what was asked for in the versions before this one.
 */

import { type ReactNode, type RefObject } from 'react';
import { SECTION_LABEL } from '@/components/artifacts/ArtifactProgress';
import { Button } from '@/components/shared/Button';
import type { VideoReview } from '@/hooks/useVideoReview';
import { artifactDisplayName } from '@/utils/artifacts';
import { clock } from '@/utils/clock';
import { copyText } from '@/utils/clipboard';
import { countNotes, isAt, notesText, type SentNote, type SentNotes, type VideoNote } from '@/utils/reviewNotes';

const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const ROW = 'flex items-start rounded-[12px] transition-colors duration-base ease-default';
const ICON = `grid place-items-center size-9 pointer-coarse:size-11 flex-shrink-0 rounded-full text-text-tertiary hover:text-text-primary hover:bg-surface-variant press ${FOCUS}`;

/** Its second and its words, which go there. */
function Moment({ note: { second, text }, onShow }: { note: SentNote; onShow: () => void }) {
  return (
    <button type="button" onClick={onShow} data-testid="note-moment" className={`flex-1 min-w-0 min-h-9 pointer-coarse:min-h-11 flex items-baseline gap-2.5 px-2.5 py-2 rounded-[12px] text-left text-[13.5px] leading-5 ${FOCUS}`}>
      <span className="min-w-8 text-[13px] font-bold tabular-nums text-on-primary-container">{clock(second)}</span>
      <span className="min-w-0 break-words">{text}</span>
    </button>
  );
}

interface ReviewNotesProps {
  /** Takes the focus of what goes. */
  title: RefObject<HTMLHeadingElement | null>;
  review: VideoReview;
  artifactId: string;
  /** The second the video is at. */
  second: number;
  earlier: SentNotes[];
  /** Where the note being written is, when it is here. */
  field?: ReactNode;
  onShow: (note: SentNote) => void;
  onEdit: (note: VideoNote) => void;
  onOpenVideo: (id: string) => void;
}

export function ReviewNotes({ title, review: { issue, wait, all, notes, writing, removed, remove, undo }, artifactId, second, earlier, field, onShow, onEdit, onOpenVideo }: ReviewNotesProps) {
  const elsewhere = [...new Map(all.filter((note) => note.artifactId !== artifactId).map((note) => [note.artifactId, note])).values()];
  // Being written here, it is in its field.
  const listed = field ? notes.filter(({ id }) => id !== writing?.id) : notes;

  return (
    <section aria-labelledby="review-notes" data-testid="review-notes" className="flex flex-col gap-1.5">
      <h2 ref={title} id="review-notes" tabIndex={-1} className={`${SECTION_LABEL} outline-none`}>Notes</h2>
      {!wait && all.length > 0 && (
        <div className="flex flex-col items-start gap-2 text-[13px] text-text-secondary">
          <p>{issue.key ?? issue.title} does not wait for your review any more, and nobody got these.</p>
          <div className="flex gap-2">
            <Button variant="outlined" size="sm" className="pointer-coarse:touch-hit" onClick={() => void copyText(notesText(all))}>Copy</Button>
            <Button variant="ghost" size="sm" className="pointer-coarse:touch-hit" onClick={() => remove(all)}>Delete</Button>
          </div>
        </div>
      )}
      {listed.length > 0 && (
        <ul className="flex flex-col -mx-2.5">
          {listed.map((note) => (
            <li key={note.id} data-testid="review-note" className={`${ROW} ${isAt(note, second) ? 'bg-surface-variant' : ''}`}>
              <Moment note={note} onShow={() => onShow(note)} />
              {wait && <button type="button" onClick={() => onEdit(note)} aria-label={`Edit the note at ${clock(note.second)}`} title="Edit" className={ICON}><span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">edit</span></button>}
              <button type="button" onClick={() => remove([note])} aria-label={`Delete the note at ${clock(note.second)}`} title="Delete" className={ICON}><span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">close</span></button>
            </li>
          ))}
        </ul>
      )}
      {removed.length > 0 && (
        <p data-testid="notes-removed" className="flex items-center justify-between gap-2 text-[13px] text-text-secondary">
          {removed.length === 1 ? 'Note deleted' : `${countNotes(removed.length)} deleted`}
          {/* In the place of what was pressed, which went with the note. */}
          <Button key={removed.length} autoFocus variant="ghost" size="sm" className="pointer-coarse:touch-hit" aria-label={removed.length === 1 ? 'Note deleted. Undo' : `${countNotes(removed.length)} deleted. Undo`} onClick={() => { undo(); title.current?.focus(); }}>Undo</Button>
        </p>
      )}
      {field}
      {wait && all.length === 0 && !writing && removed.length === 0 && <p className="text-[13px] text-text-tertiary">Stop the video where something has to change, and write it there.</p>}
      {elsewhere.map(({ artifactId: id, name, version }) => (
        <button key={id} type="button" onClick={() => onOpenVideo(id)} data-testid="notes-elsewhere" className={`flex items-center gap-2 -mx-2.5 px-2.5 min-h-9 pointer-coarse:min-h-11 rounded-[12px] text-left text-[13px] text-text-secondary hover:bg-surface-variant ${FOCUS}`}>
          <span className="min-w-0 flex-1 truncate">{countNotes(all.filter((note) => note.artifactId === id).length)} on {artifactDisplayName(name)}, version {version}</span>
          <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">chevron_right</span>
        </button>
      ))}
      {earlier.map((of, i) => (
        <div key={i} data-testid="earlier-notes" className="flex flex-col gap-1 mt-3">
          <h3 className="text-xs font-semibold text-text-secondary">Asked for in version {of.version}</h3>
          <ul className="flex flex-col -mx-2.5 text-text-secondary">
            {of.notes.map((note, n) => <li key={n} className={ROW}><Moment note={note} onShow={() => onShow(note)} /></li>)}
          </ul>
        </div>
      ))}
    </section>
  );
}
