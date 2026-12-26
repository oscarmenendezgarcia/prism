/**
 * What a video or an audio is reviewed with, for the room to place: its frames or its wave, the button
 * to write a note and where it is written, the notes, and the answer.
 */

import { useRef, type ReactNode, type RefObject } from 'react';
import { FilmStrip } from '@/components/artifacts/FilmStrip';
import { NoteField } from '@/components/artifacts/NoteField';
import { ReviewNotes } from '@/components/artifacts/ReviewNotes';
import type { RoomShape } from '@/components/artifacts/VideoStage';
import { ReviewActions, useReviewAnswer } from '@/components/board/ReviewActions';
import { Button } from '@/components/shared/Button';
import { SteadyTime } from '@/components/shared/SteadyDigits';
import { useEarlierNotes } from '@/hooks/useEarlierNotes';
import { useFilmStrip } from '@/hooks/useFilmStrip';
import type { VideoPlayer } from '@/hooks/useVideo';
import type { VideoReview } from '@/hooks/useVideoReview';
import { useWave } from '@/hooks/useWave';
import { useNotesAreKept } from '@/stores/useReviewNotes';
import type { SentNote, VideoNote } from '@/utils/reviewNotes';
import { unsent, unsentButKept } from '@/utils/unsent';
import type { ArtifactDetail } from '@/types';

interface ReviewPartsProps {
  spaceId: string;
  artifact: ArtifactDetail;
  player: VideoPlayer;
  /** Null when there is nothing to review here, nor notes left from when there was. */
  review: VideoReview | null;
  shape: RoomShape;
  /** The video can be watched here. */
  plays: boolean;
  /** Out of sight, the frames let a finger through. */
  idle: boolean;
  page: RefObject<HTMLElement | null>;
  onDetails: (open: boolean) => void;
  onOpenVideo: (id: string) => void;
  onAnswered: () => void;
  /** The way to move along it, when it is not by its frames. */
  strip?: (notes: VideoNote[], onNote: (note: SentNote) => void) => ReactNode;
}

export function useReviewParts({ spaceId, artifact, player, review, shape, plays, idle, page, onDetails, onOpenVideo, onAnswered, strip }: ReviewPartsProps) {
  const { width, height, second, duration } = player;
  const wait = review?.wait;
  const answerState = useReviewAnswer();
  const earlier = useEarlierNotes(artifact, Boolean(wait));
  const frames = useFilmStrip(spaceId, artifact, !wait || width === 0 ? null : height > width ? 'tall' : 'wide');
  // On a phone, its room is for the video.
  const mayHaveWave = !strip && shape === 'beside' && Boolean(wait);
  const levels = useWave(spaceId, artifact, !mayHaveWave ? 'never' : width > 0 ? 'now' : 'soon');
  // Its room stays while the page is open, though there turns out to be no sound: nothing moves.
  const hasWaveRoom = useRef(false);
  if (levels !== null) hasWaveRoom.current = true;
  const notesAreKept = useNotesAreKept();
  const noteButton = useRef<HTMLButtonElement>(null);
  const notesTitle = useRef<HTMLHeadingElement>(null);
  if (!review) return { notes: null, field: null, answer: null, tools: null, unsentMark: {} };

  // Under the video, a note is written in place of the answer. Anywhere else, among the notes: on a phone
  // that lies, in the sheet.
  const [isUnder, inSheet] = [shape === 'below', shape === 'whole'];
  const { writing } = review;

  const show = ({ second: at }: SentNote) => {
    player.seek(at);
    // On a phone the notes may be over the video.
    if (shape !== 'beside') onDetails(false);
  };

  const field = wait && writing && (
    <NoteField
      key={writing.id}
      second={writing.second}
      text={writing.text}
      onWrite={review.write}
      onDone={() => {
        review.finish();
        requestAnimationFrame(() => (inSheet ? notesTitle : noteButton).current?.focus());
      }}
    />
  );

  const notes = (
    <ReviewNotes
      title={notesTitle}
      review={review}
      artifactId={artifact.id}
      second={second}
      earlier={earlier}
      field={!isUnder && field}
      onShow={show}
      onEdit={(note) => {
        review.edit(note);
        if (isUnder) onDetails(false);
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
      wide={shape !== 'beside'}
      onChanged={() => {
        review.settle();
        onAnswered();
        // What was pressed goes with it. The sheet gives the focus back on closing.
        if (inSheet) onDetails(false);
        else page.current?.focus();
      }}
    />
  );

  const tools = wait && plays ? {
    strip: strip ? strip(review.notes, show) : <FilmStrip frames={frames} player={player} notes={review.notes} onNote={show} levels={levels} hasWaveRoom={mayHaveWave && hasWaveRoom.current} className={idle ? 'pointer-events-none' : ''} />,
    note: (
      <Button
        ref={noteButton}
        variant="tonal"
        className="pointer-coarse:touch-hit flex-shrink-0"
        disabled={!width && duration === null}
        onClick={() => {
          review.start();
          if (!isUnder) onDetails(true);
        }}
        data-testid="add-note"
      >
        <span className="material-symbols-outlined text-[18px] leading-none -ml-1" aria-hidden="true">add_comment</span>
        Note<span className={shape === 'beside' ? '' : 'sr-only'}> at <SteadyTime second={second} duration={duration} /></span>
      </Button>
    ),
  } : null;

  // Not on screen, the form cannot say that what is in it would be lost.
  const hidesDraft = Boolean(isUnder && field && answerState.step === 'send-back' && answerState.draft.trim());

  const isUnsent = hidesDraft || Boolean(wait && review.all.length > 0);
  /** For the page: what it would lose. */
  const unsentMark = hidesDraft || !notesAreKept ? unsent(isUnsent) : unsentButKept(isUnsent);

  return { notes, field, answer, tools, unsentMark };
}
