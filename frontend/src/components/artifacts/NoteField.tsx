/**
 * Where a note is written, with the second it is about. It is kept on this device as it is written. In a
 * review there is nothing to save; anywhere else, done with it, it is saved for everyone, and Escape
 * leaves it here.
 */

import { useId } from 'react';
import { clock } from '@/utils/clock';

const TEXT_MAX = 1000;
/** The words, and what gives the field their height, one over the other. */
const WORDS = 'col-start-1 row-start-1 py-2 text-field leading-5 break-words';

interface NoteFieldProps {
  second: number;
  text: string;
  /** The issue it is saved on, for everyone. Null when it goes with the answer to a review. */
  savedOn: string | null;
  onWrite: (text: string) => void;
  onDone: () => void;
  onLeave: () => void;
}

export function NoteField({ second, text, savedOn, onWrite, onDone, onLeave }: NoteFieldProps) {
  const momentId = useId();
  const done = !text ? 'Close with no note' : savedOn ? 'Save the note' : 'Keep the note';
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onDone(); }}
      className="flex items-end gap-1 w-full rounded-[14px] bg-surface shadow-[inset_0_0_0_1px_var(--color-border)] focus-within:shadow-[inset_0_0_0_2px_var(--color-primary)] pl-3 pr-1 py-1"
    >
      <label className="pointer-coarse:touch-hit flex-1 min-w-0 flex items-start gap-2.5 cursor-text">
        <span id={momentId} className="py-2 text-[13px] leading-5 font-bold tabular-nums text-on-primary-container"><span className="sr-only">Note at </span>{clock(second)}</span>
        <span className="flex-1 min-w-0 grid max-h-32 overflow-y-auto">
          <span aria-hidden="true" className={`${WORDS} invisible whitespace-pre-wrap`}>{text} </span>
          <textarea
            autoFocus
            aria-labelledby={momentId}
            value={text}
            placeholder={savedOn ? `Comment on ${savedOn}` : 'What has to change here'}
            rows={1}
            maxLength={TEXT_MAX}
            enterKeyHint="done"
            onChange={(e) => onWrite(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || (e.key !== 'Escape' && e.key !== 'Enter')) return;
              e.preventDefault();
              if (e.key === 'Enter') onDone();
              else onLeave();
            }}
            data-escape-local
            data-testid="note-field"
            className={`${WORDS} w-full h-full resize-none overflow-hidden bg-transparent text-text-primary placeholder:text-text-tertiary focus:outline-none`}
          />
        </span>
      </label>
      <button type="submit" aria-label={done} title={done} className="grid place-items-center size-9 flex-shrink-0 rounded-full text-on-primary-container hover:bg-surface-variant pointer-coarse:touch-hit focus:outline-none focus-visible:ring-2 focus-visible:ring-primary press">
        <span className="material-symbols-outlined text-[20px] leading-none" aria-hidden="true">{text ? 'check' : 'close'}</span>
      </button>
    </form>
  );
}
