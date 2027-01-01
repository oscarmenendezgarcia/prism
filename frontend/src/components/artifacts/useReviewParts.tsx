/**
 * What notes are taken with on a video or an audio, for the room to place: its frames or its wave, the
 * button to write one and where it is written, and those there are. And the answer, when it waits for the
 * review of whoever is looking: that stays when the notes are out of sight.
 */

import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { FilmStrip } from '@/components/artifacts/FilmStrip';
import { NoteField } from '@/components/artifacts/NoteField';
import { ReviewNotes } from '@/components/artifacts/ReviewNotes';
import { ReviewActions, useReviewAnswer } from '@/components/board/ReviewActions';
import { Button } from '@/components/shared/Button';
import { SteadyTime } from '@/components/shared/SteadyDigits';
import { useFilmStrip } from '@/hooks/useFilmStrip';
import type { VideoPlayer } from '@/hooks/useVideo';
import type { VideoReview } from '@/hooks/useVideoReview';
import { useWave } from '@/hooks/useWave';
import { useNotesAreKept } from '@/stores/useReviewNotes';
import type { MarkedNote, SentNote } from '@/utils/reviewNotes';
import { unsent, unsentButKept } from '@/utils/unsent';
import type { ArtifactDetail } from '@/types';

/**
 * Where a note is written. `beside` the video, among the others, on a computer; the same in the `sheet` of
 * a phone, when the video has all of it; `under` the video of a phone held up, in place of the answer; and
 * `over` the video, when it is what fills the screen.
 */
export type NotesPlace = 'beside' | 'sheet' | 'under' | 'over';

interface ReviewPartsProps {
  spaceId: string;
  artifact: ArtifactDetail;
  player: VideoPlayer;
  /** Null when there is nowhere to leave a note. */
  review: VideoReview | null;
  place: NotesPlace;
  /** The video can be watched here. */
  plays: boolean;
  /** Out of sight, the frames let a finger through. */
  idle: boolean;
  page: RefObject<HTMLElement | null>;
  onDetails: (open: boolean) => void;
  onOpenVideo: (id: string) => void;
  onAnswered: () => void;
  /** The way to move along it, when it is not by its frames. */
  strip?: (notes: MarkedNote[], onNote: (note: SentNote) => void) => ReactNode;
}

/**
 * For the page: what it would lose.
 * @param hidesDraft - An answer half written is not on screen, and its form cannot say it.
 */
export function useUnsentMark(review: VideoReview | null, hidesDraft: boolean) {
  const notesAreKept = useNotesAreKept();
  const isUnsent = hidesDraft || Boolean(review?.all.some((note) => !review.isSending(note)));
  return hidesDraft || !notesAreKept ? unsent(isUnsent) : unsentButKept(isUnsent);
}

export function useReviewParts({ spaceId, artifact, player, review, place, plays, idle, page, onDetails, onOpenVideo, onAnswered, strip }: ReviewPartsProps) {
  const { width, height, second, duration } = player;
  const { wait, shown = false } = review ?? {};
  const answerState = useReviewAnswer();
  // Out of the way and back, its frames are not read again.
  const wasShown = useRef(false);
  if (shown) wasShown.current = true;
  const frames = useFilmStrip(spaceId, artifact, !wasShown.current || width === 0 ? null : height > width ? 'tall' : 'wide');
  // On a phone, and over the video, its room is for the video.
  const mayHaveWave = !strip && place === 'beside' && wasShown.current;
  const levels = useWave(spaceId, artifact, !mayHaveWave ? 'never' : width > 0 ? 'now' : 'soon');
  // Its room stays while the page is open, though there turns out to be no sound: nothing moves.
  const hasWaveRoom = useRef(false);
  if (levels !== null) hasWaveRoom.current = true;
  const noteButton = useRef<HTMLButtonElement>(null);
  const notesTitle = useRef<HTMLHeadingElement>(null);
  // The place where it was being written may go, as when a phone is turned, or was out of sight: the sheet has it.
  const writesInSheet = place === 'sheet' && shown && Boolean(review?.writing);
  useEffect(() => { if (writesInSheet) onDetails(true); }, [writesInSheet, onDetails]);
  const unsentMark = useUnsentMark(review, Boolean(place === 'under' && shown && review?.writing && answerState.step === 'send-back' && answerState.draft.trim()));
  if (!review) return { notes: null, field: null, answer: null, tools: null, unsentMark };

  const isAmongNotes = place === 'beside' || place === 'sheet';
  const onPhone = place === 'under' || place === 'sheet';
  const { writing, mayWrite } = review;

  const show = ({ second: at }: SentNote) => {
    player.seek(at);
    // On a phone the notes may be over the video.
    if (onPhone) onDetails(false);
  };

  const leaves = (how: () => void) => () => {
    how();
    requestAnimationFrame(() => (place === 'sheet' ? notesTitle : noteButton).current?.focus());
  };

  const field = shown && writing && (
    <NoteField
      key={writing.id}
      second={writing.second}
      text={writing.text}
      savedOn={wait ? null : review.issue.key ?? 'the issue'}
      onWrite={review.write}
      onDone={leaves(review.finish)}
      onLeave={leaves(review.leave)}
    />
  );

  const notes = shown && (
    <ReviewNotes
      title={notesTitle}
      review={review}
      artifactId={artifact.id}
      second={second}
      field={isAmongNotes && field}
      onShow={show}
      onEdit={(note) => {
        review.edit(note);
        if (place === 'under') onDetails(false);
      }}
      onOpenVideo={onOpenVideo}
    />
  );

  const answer = wait && (
    <ReviewActions
      state={answerState}
      wait={wait}
      spaceId={spaceId}
      taskId={review.issue.id}
      results={review.issue.results.length}
      sent={review.sentOnAll}
      wide={onPhone}
      onChanged={() => {
        review.settle();
        onAnswered();
        // What was pressed goes with it. The sheet gives the focus back on closing.
        if (place === 'sheet') onDetails(false);
        else page.current?.focus();
      }}
    />
  );

  const marked: MarkedNote[] = [...review.sent, ...review.notes];
  const tools = shown && plays ? {
    strip: strip ? strip(marked, show) : <FilmStrip frames={frames} player={player} notes={marked} onNote={show} levels={levels} hasWaveRoom={mayHaveWave && hasWaveRoom.current} className={idle ? 'pointer-events-none' : ''} />,
    note: mayWrite && (
      <Button
        ref={noteButton}
        variant="tonal"
        className="pointer-coarse:touch-hit flex-shrink-0"
        disabled={!width && duration === null}
        onClick={() => {
          review.start();
          if (isAmongNotes) onDetails(true);
        }}
        data-testid="add-note"
      >
        <span className="material-symbols-outlined text-[18px] leading-none -ml-1" aria-hidden="true">add_comment</span>
        Note<span className={onPhone ? 'sr-only' : ''}> at <SteadyTime second={second} duration={duration} /></span>
      </Button>
    ),
  } : null;

  return { notes, field: !isAmongNotes && field, answer, tools, unsentMark };
}
