/**
 * The notes on a video, beside it: those everyone has and those nobody has yet, which go to their second,
 * how many of the last there are of the other videos of the issue, and those on the versions before this one.
 */

import { type ReactNode, type RefObject } from 'react';
import { SECTION_LABEL } from '@/components/artifacts/ArtifactProgress';
import { Button } from '@/components/shared/Button';
import type { LeftNote } from '@/hooks/useSentNotes';
import type { VideoReview } from '@/hooks/useVideoReview';
import { artifactDisplayName } from '@/utils/artifacts';
import { clock } from '@/utils/clock';
import { copyText } from '@/utils/clipboard';
import { bySecond, countNotes, isAt, notesText, type SentNote, type VideoNote } from '@/utils/reviewNotes';

const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const ROW = 'flex items-start rounded-[12px] transition-colors duration-base ease-default';
const ICON = `grid place-items-center size-9 pointer-coarse:size-11 flex-shrink-0 rounded-full text-text-tertiary hover:text-text-primary hover:bg-surface-variant press ${FOCUS}`;

/** Its second, its words and who left it, if it was sent, or that it could not be; a press goes there. */
function Moment({ note: { second, text, by }, isStuck = false, onShow }: { note: SentNote & Partial<LeftNote>; isStuck?: boolean; onShow: () => void }) {
  return (
    <button type="button" onClick={onShow} data-testid="note-moment" className={`flex-1 min-w-0 min-h-9 pointer-coarse:min-h-11 flex items-baseline gap-2.5 px-2.5 py-2 rounded-[12px] text-left text-[13.5px] leading-5 ${FOCUS}`}>
      <span className="min-w-8 text-[13px] font-bold tabular-nums text-on-primary-container">{clock(second)}</span>
      <span className="min-w-0 break-words">
        {text}
        {by && <span className="block text-xs text-text-tertiary">{by}</span>}
        {isStuck && <span className="block text-xs text-warning-on">Not saved</span>}
      </span>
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
  /** Where the note being written is, when it is here. */
  field?: ReactNode;
  onShow: (note: SentNote) => void;
  onEdit: (note: VideoNote) => void;
  onOpenVideo: (id: string) => void;
}

export function ReviewNotes({ title, review: { issue, wait, mayWrite, all, notes, isSending, stuck, sent, earlier, writing, removed, save, remove, undo }, artifactId, second, field, onShow, onEdit, onOpenVideo }: ReviewNotesProps) {
  const elsewhere = [...new Map(all.filter((note) => note.artifactId !== artifactId).map((note) => [note.artifactId, note])).values()];
  // The one being written is in its field.
  const mine = notes.filter(({ id }) => id !== writing?.id);
  const listed: (LeftNote | VideoNote)[] = [...sent, ...mine].sort(bySecond);

  return (
    <section aria-labelledby="review-notes" data-testid="review-notes" className="flex flex-col gap-1.5">
      <h2 ref={title} id="review-notes" tabIndex={-1} className={`${SECTION_LABEL} outline-none`}>Notes</h2>
      {stuck.length > 0 && (
        <div data-testid="notes-stuck" className="flex flex-col items-start gap-2 text-[13px] text-text-secondary">
          <p>{countNotes(stuck.length)} not saved: only you have {stuck.length === 1 ? 'it' : 'them'}, on this device.</p>
          <div className="flex gap-2">
            {mayWrite
              ? <Button variant="outlined" size="sm" className="pointer-coarse:touch-hit" onClick={() => void save(stuck)}>Save</Button>
              : <Button variant="outlined" size="sm" className="pointer-coarse:touch-hit" onClick={() => void copyText(notesText(stuck))}>Copy</Button>}
            <Button variant="ghost" size="sm" className="pointer-coarse:touch-hit" onClick={() => remove(stuck)}>Delete</Button>
          </div>
        </div>
      )}
      {listed.length > 0 && (
        <ul className="flex flex-col -mx-2.5">
          {listed.map((note) => (
            <li key={note.id} data-testid="review-note" className={`${ROW} ${isAt(note, second) ? 'bg-surface-variant' : ''}`}>
              <Moment note={note} isStuck={stuck.some(({ id }) => id === note.id)} onShow={() => onShow(note)} />
              {'by' in note || isSending(note) ? null : (
                <>
                  {mayWrite && <button type="button" onClick={() => onEdit(note)} aria-label={`Edit the note at ${clock(note.second)}`} title="Edit" className={ICON}><span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">edit</span></button>}
                  <button type="button" onClick={() => remove([note])} aria-label={`Delete the note at ${clock(note.second)}`} title="Delete" className={ICON}><span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">close</span></button>
                </>
              )}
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
      {mayWrite && listed.length === 0 && !writing && removed.length === 0 && (
        <p className="text-[13px] text-text-tertiary">
          {wait ? 'Stop where something has to change, and write it there.' : `Stop at any moment and write about it. It is saved as a comment on ${issue.key ?? issue.title}.`}
        </p>
      )}
      {elsewhere.map(({ artifactId: id, name, version }) => (
        <button key={id} type="button" onClick={() => onOpenVideo(id)} data-testid="notes-elsewhere" className={`flex items-center gap-2 -mx-2.5 px-2.5 min-h-9 pointer-coarse:min-h-11 rounded-[12px] text-left text-[13px] text-text-secondary hover:bg-surface-variant ${FOCUS}`}>
          <span className="min-w-0 flex-1 truncate">{countNotes(all.filter((note) => note.artifactId === id).length)} on {artifactDisplayName(name)}, version {version}</span>
          <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">chevron_right</span>
        </button>
      ))}
      {earlier.map((of) => (
        <div key={of.version} data-testid="earlier-notes" className="flex flex-col gap-1 mt-3">
          <h3 className="text-xs font-semibold text-text-secondary">On version {of.version}</h3>
          <ul className="flex flex-col -mx-2.5 text-text-secondary">
            {of.notes.map((note) => <li key={note.id} className={ROW}><Moment note={note} onShow={() => onShow(note)} /></li>)}
          </ul>
        </div>
      ))}
    </section>
  );
}
