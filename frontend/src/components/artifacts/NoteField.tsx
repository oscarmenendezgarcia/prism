/**
 * Where a note is written, with the second or the place it is about. It is kept on this device as it is
 * written. In a review there is nothing to save; anywhere else, done with it, it is saved for everyone, and
 * Escape leaves it here.
 */

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { NoteNumber } from '@/components/artifacts/PlaceMark';
import { clock } from '@/utils/clock';
import { placeLabel, placeName, type Place } from '@/utils/places';
import type { Arrow } from '@/utils/readDocument';

const TEXT_MAX = 1000;
/** The words, and what gives the field their height, one over the other. */
const WORDS = 'col-start-1 row-start-1 py-2 text-field leading-5 break-words';

interface PlacedField {
  number: number;
  place: Place;
  onNudge: (way: Arrow, withShift: boolean) => void;
}

const DRAG = 'Drag the mark to move it';
const BY_KEYS = {
  spot: 'The arrow keys move it.',
  words: 'Up and down: another paragraph. Left and right: fewer or more words; with Shift, at the beginning.',
};

/** Where the note is, over its words: what the agent will read. With the keyboard, the arrows change it. */
function WhereItIs({ number, place, onNudge }: PlacedField) {
  const arrowsId = useId();
  return (
    <button
      type="button"
      aria-label={`Place of note ${number}: ${placeName(place)}${place.kind === 'spot' ? `. ${DRAG}` : ''}`}
      aria-describedby={arrowsId}
      onKeyDown={(e) => {
        if (!e.key.startsWith('Arrow')) return;
        e.preventDefault();
        e.stopPropagation();
        onNudge(e.key as Arrow, e.shiftKey);
      }}
      data-testid="note-place"
      className="group flex items-start gap-2 min-w-0 basis-full -ml-1.5 mr-1.5 mt-0.5 pl-1.5 pr-2 py-1 text-left text-[12.5px] leading-5 text-text-secondary rounded-[10px] cursor-default focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
    >
      <NoteNumber n={number} />
      <span className="min-w-0 break-words">
        {placeLabel(place) ?? DRAG}
        <span id={arrowsId} className="hidden group-focus-visible:block text-text-tertiary">{BY_KEYS[place.kind === 'spot' ? 'spot' : 'words']}</span>
      </span>
    </button>
  );
}

interface NoteFieldProps {
  second: number;
  /** On an image or a document: its number, where it is, and the way to take it somewhere else. */
  placed?: PlacedField;
  text: string;
  /** The issue it is saved on, for everyone. Null when it goes with the answer to a review. */
  savedOn: string | null;
  /** It comes in softly; not when a key opened it. */
  eases?: boolean;
  onWrite: (text: string) => void;
  onDone: () => void;
  onLeave: () => void;
}

export function NoteField({ second, placed, text, savedOn, eases, onWrite, onDone, onLeave }: NoteFieldProps) {
  const momentId = useId();
  // Only as it opens: one that is already there does not come in again.
  const [comesIn] = useState(eases);
  const field = useRef<HTMLTextAreaElement>(null);
  // One that is changed goes on from its end.
  useLayoutEffect(() => { const end = field.current!.value.length; field.current!.setSelectionRange(end, end); }, []);
  const done = !text ? 'Close with no note' : savedOn ? 'Save the note' : 'Keep the note';
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onDone(); }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.key !== 'Escape') return;
        e.preventDefault();
        onLeave();
      }}
      data-escape-local
      // Its line is of the words; each of its buttons has its own.
      className={`flex flex-wrap items-end gap-x-1 w-full rounded-[14px] bg-surface forced-colors:outline forced-colors:has-[textarea:focus]:outline-2 shadow-[inset_0_0_0_1px_var(--color-border)] has-[textarea:focus]:shadow-[inset_0_0_0_2px_var(--color-primary)] pl-3 pr-1 py-1 ${comesIn ? 'animate-fade-in-up' : ''}`}
    >
      {placed && <WhereItIs {...placed} />}
      <label className="pointer-coarse:touch-hit flex-1 min-w-0 flex items-start gap-2.5 cursor-text">
        {placed
          ? <span id={momentId} className="sr-only">Note {placed.number}, at {placeName(placed.place)}</span>
          : <span id={momentId} className="py-2 text-[13px] leading-5 font-bold tabular-nums text-on-primary-container"><span className="sr-only">Note at </span>{clock(second)}</span>}
        <span className="flex-1 min-w-0 grid max-h-32 overflow-y-auto">
          <span aria-hidden="true" className={`${WORDS} pointer-coarse:text-base pointer-coarse:leading-5 invisible whitespace-pre-wrap`}>{text} </span>
          <textarea
            ref={field}
            autoFocus
            aria-labelledby={momentId}
            aria-description={placed && 'To say where it is with the arrow keys, go back one control'}
            value={text}
            placeholder={savedOn ? `Comment on ${savedOn}` : 'What has to change here'}
            rows={1}
            maxLength={TEXT_MAX}
            enterKeyHint="done"
            onChange={(e) => onWrite(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.key !== 'Enter') return;
              e.preventDefault();
              onDone();
            }}
            data-testid="note-field"
            className={`${WORDS} w-full h-full resize-none overflow-hidden bg-transparent text-text-primary placeholder:text-text-tertiary focus:outline-none`}
          />
        </span>
      </label>
      <button type="submit" aria-label={done} title={done} className="grid place-items-center size-9 flex-shrink-0 rounded-full text-on-primary-container hover:bg-surface-variant pointer-coarse:touch-hit focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press">
        <span className="material-symbols-outlined text-[20px] leading-none" aria-hidden="true">{text ? 'check' : 'close'}</span>
      </button>
    </form>
  );
}
