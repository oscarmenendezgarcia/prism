/**
 * Shows the notes on a video or an audio, with what they are taken with, or takes it all out of the way.
 * It says how many there are, and a dot that somebody still has to get some of them.
 */

import { BAR_BUTTON, BAR_BUTTON_ON, BAR_BUTTON_QUIET, BAR_BUTTON_WORD, BAR_ICON } from '@/components/shared/barButton';
import type { VideoReview } from '@/hooks/useVideoReview';
import type { VideoNote } from '@/utils/reviewNotes';

interface NotesButtonProps {
  review: VideoReview;
  onPress: () => void;
  /** There is little room beside it: on a phone, only its icon and how many. */
  short?: boolean;
}

export function NotesButton({ review: { shown, all, notes, sent, writing, isSending }, onPress, short = false }: NotesButtonProps) {
  const count = sent.length + notes.length;
  // Of one being written in sight there is nothing to tell.
  const isInSight = ({ id }: VideoNote) => shown && id === writing?.id;
  const unsent = all.filter((note) => !isInSight(note) && !isSending(note)).length;
  return (
    <button type="button" onClick={onPress} aria-pressed={shown} title={shown ? 'Hide the notes' : 'Show the notes'} data-testid="notes-toggle" className={`${BAR_BUTTON} ${BAR_BUTTON_WORD} ${shown ? BAR_BUTTON_ON : BAR_BUTTON_QUIET}`}>
      <span className="relative flex" aria-hidden="true">
        <span className={`${BAR_ICON} ${shown ? 'icon-filled' : ''}`}>comment</span>
        {unsent > 0 && <span data-testid="notes-unsent" className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-warning ring-2 ring-background" />}
      </span>
      <span className={short ? 'max-sm:sr-only' : 'max-[359px]:sr-only'}>Notes</span>
      {count > 0 && <span>{count}</span>}
      {unsent > 0 && <span className="sr-only">, {unsent} not sent</span>}
    </button>
  );
}
