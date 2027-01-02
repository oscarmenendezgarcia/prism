/**
 * The notes on a video, an image or a document, beside it: those everyone has and those nobody has yet, which
 * go to their place, how many of the last there are on the other results of the issue, and those on the
 * versions before this one.
 */

import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { SECTION_LABEL } from '@/components/artifacts/ArtifactProgress';
import { NoteNumber } from '@/components/artifacts/PlaceMark';
import { Button } from '@/components/shared/Button';
import type { LeftNote } from '@/hooks/useSentNotes';
import type { VideoReview } from '@/hooks/useVideoReview';
import { artifactDisplayName } from '@/utils/artifacts';
import { clock } from '@/utils/clock';
import { placeLabel, placeName } from '@/utils/places';
import { copyText } from '@/utils/clipboard';
import { bySecond, countNotes, isAt, notesDeleted, notesText, type SentNote, type VideoNote } from '@/utils/reviewNotes';

const FOCUS = 'focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary';
const ROW = 'flex items-start rounded-[12px] hover:bg-surface-variant transition-colors duration-base ease-default';
const ICON = `grid place-items-center size-9 pointer-coarse:size-11 flex-shrink-0 rounded-full text-text-tertiary hover:text-text-primary hover:bg-border press ${FOCUS}`;

interface NoteRowProps {
  note: SentNote & Partial<LeftNote>;
  /** Of one on a place, which has no second. */
  number?: number;
  isEarlier?: boolean;
  /** Its place is the one shown. */
  isOn?: boolean;
  /** What became of what it was about. */
  state?: string | null;
  isStuck?: boolean;
  onShow: () => void;
  onEdit?: (isKey: boolean) => void;
  onRemove?: () => void;
}

/** Where it is, its words and who left it, if it was sent, or that it could not be; a press goes there. */
export function NoteRow({ note: { second, place, text, by }, number, isEarlier, isOn, state, isStuck, onShow, onEdit, onRemove }: NoteRowProps) {
  const label = place && placeLabel(place);
  const name = place ? `note ${number}` : `the note at ${clock(second)}`;
  return (
    <>
      <button type="button" onClick={onShow} aria-current={isOn || undefined} data-testid="note-moment" className={`flex-1 min-w-0 min-h-9 pointer-coarse:min-h-11 flex ${place ? 'items-start' : 'items-baseline'} gap-2.5 px-2.5 py-2 rounded-[12px] text-left text-[13.5px] leading-5 ${FOCUS}`}>
        {place && number
          ? <><span className="sr-only">Note {number}, at {placeName(place)}. </span><NoteNumber n={number} isEarlier={isEarlier} /></>
          : <span className="min-w-8 text-[13px] font-bold tabular-nums text-on-primary-container">{clock(second)}</span>}
        <span className="min-w-0 break-words">
          {label && <span aria-hidden="true" className="block text-[12.5px] text-text-tertiary">{label}</span>}
          {text}
          {(by || state) && <span className="block text-xs text-text-tertiary">{[by, state].filter(Boolean).join(' · ')}</span>}
          {isStuck && <span className="block text-xs text-warning-on">Not saved</span>}
        </span>
      </button>
      {onEdit && <button type="button" onClick={(e) => onEdit(e.detail === 0)} aria-label={`Edit ${name}`} title="Edit" className={ICON}><span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">edit</span></button>}
      {onRemove && <button type="button" onClick={onRemove} aria-label={`Delete ${name}`} title="Delete" className={ICON}><span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">close</span></button>}
    </>
  );
}

/** What the notes on an image or a document have, and those on a video do not. */
export interface PlacedNotes {
  numberOf: (id: string) => number;
  /** The one whose place is shown. */
  selected: string | null;
  /** What became, in this version, of what one before it was about. */
  stateOf: (id: string) => string | null;
  /** What to do when there are none. */
  hint: string;
  /** Beside the title: the way to take one. */
  tool: ReactNode;
}

interface ReviewNotesProps {
  /** Takes the focus of what goes. */
  title: RefObject<HTMLHeadingElement | null>;
  review: VideoReview;
  artifactId: string;
  /** The second a video is at. */
  second?: number;
  /** On an image or a document. */
  placed?: PlacedNotes;
  /** Where the note being written is, when it is here. */
  field?: ReactNode;
  onShow: (note: LeftNote | VideoNote) => void;
  /** `isKey`: with the keyboard. */
  onEdit: (note: VideoNote, isKey: boolean) => void;
  onOpenVideo: (id: string) => void;
}

export function ReviewNotes({ title, review: { issue, wait, mayWrite, all, notes, isSending, stuck, sent, earlier, sentOnAll, writing, removed, save, remove, undo }, artifactId, second, placed, field, onShow, onEdit, onOpenVideo }: ReviewNotesProps) {
  const elsewhere = [...new Map(all.filter((note) => note.artifactId !== artifactId).map((note) => [note.artifactId, note])).values()];
  // In the place of what was pressed, which went with the note; not from one being written.
  const undoButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!writing || document.activeElement === document.body) undoButton.current?.focus();
  }, [removed.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // The one being written is in its field.
  const mine = notes.filter(({ id }) => id !== writing?.id);
  const listed: (LeftNote | VideoNote)[] = [...sent, ...mine].sort(bySecond);
  const isMine = (note: LeftNote | VideoNote): note is VideoNote => !('by' in note) && !isSending(note);
  const isOn = (note: LeftNote | VideoNote) => (placed ? placed.selected === note.id : second !== undefined && isAt(note, second));
  const savedOn = `It is saved as a comment on ${issue.key ?? issue.title}.`;
  const hint = placed?.hint ?? (wait ? 'Stop where something has to change, and write it there.' : 'Stop at any moment and write about it.');

  return (
    <section aria-labelledby="review-notes" data-testid="review-notes" className="flex flex-col gap-1.5">
      <div className={placed?.tool ? 'flex items-center justify-between gap-2 min-h-9' : 'contents'}>
        <h2 ref={title} id="review-notes" tabIndex={-1} className={`${SECTION_LABEL} outline-none`}>Notes</h2>
        {placed?.tool}
      </div>
      {stuck.length > 0 && (
        <div data-testid="notes-stuck" className="flex flex-col items-start gap-2 text-[13px] text-text-secondary">
          <p>{countNotes(stuck.length)} not saved: only you have {stuck.length === 1 ? 'it' : 'them'}, on this device.</p>
          <div className="flex gap-2">
            {mayWrite
              ? <Button variant="outlined" size="sm" className="pointer-coarse:touch-hit" onClick={() => void save(stuck)}>Save</Button>
              : <Button variant="outlined" size="sm" className="pointer-coarse:touch-hit" onClick={() => void copyText(notesText(stuck, sentOnAll))}>Copy</Button>}
            <Button variant="ghost" size="sm" className="pointer-coarse:touch-hit" onClick={() => remove(stuck)}>Delete</Button>
          </div>
        </div>
      )}
      {listed.length > 0 && (
        <ul className="flex flex-col -mx-2.5">
          {listed.map((note) => (
            <li key={note.id} data-note={note.id} data-testid="review-note" className={`${ROW} ${isOn(note) ? 'bg-surface-variant' : ''}`}>
              <NoteRow
                note={note}
                number={placed?.numberOf(note.id)}
                isOn={placed && isOn(note)}
                isStuck={stuck.some(({ id }) => id === note.id)}
                onShow={() => onShow(note)}
                onEdit={mayWrite && isMine(note) ? (isKey) => onEdit(note, isKey) : undefined}
                onRemove={isMine(note) ? () => remove([note]) : undefined}
              />
            </li>
          ))}
        </ul>
      )}
      {removed.length > 0 && (
        <p data-testid="notes-removed" className="flex items-center justify-between gap-2 text-[13px] text-text-secondary">
          {notesDeleted(removed.length)}
          <Button key={removed.length} ref={undoButton} variant="ghost" size="sm" className="pointer-coarse:touch-hit" aria-label={`${notesDeleted(removed.length)}. Undo`} onClick={() => { undo(); title.current?.focus(); }}>Undo</Button>
        </p>
      )}
      {field}
      {mayWrite && listed.length === 0 && !writing && removed.length === 0 && (
        <p className="text-[13px] text-text-tertiary">
          {wait ? hint : `${hint} ${savedOn}`}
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
            {of.notes.map((note, i) => (
              <li key={note.id} className={`${ROW} ${placed && isOn(note) ? 'bg-surface-variant' : ''}`}>
                <NoteRow note={note} number={i + 1} isEarlier isOn={placed && isOn(note)} state={placed?.stateOf(note.id)} onShow={() => onShow(note)} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
