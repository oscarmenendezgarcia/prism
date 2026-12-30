/**
 * The page of a video: a room where the video fills what there is, and whose lights go down while
 * it plays. The controls are ours, get out of the way when nobody touches anything, and come back
 * with a touch, the mouse or a key. What else there is to say of it (what it waits for, its
 * issues, its versions) is beside it on a computer, and in a sheet on a phone.
 *
 * Whoever may comment on the issue that made it may take notes on it, each at its second: a button shows
 * its frames, the marks of the notes and the way to write one, or takes it all away. For whoever has to
 * review it they are there from the start, all in sight while it plays, with the answer.
 *
 * It is laid out in one of three shapes (RoomShape), and the <video> is the same element in all.
 */

import React, { useEffect, useId, useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { StatusDot, doneLabel, useSpaceStatuses } from '@/components/artifacts/ArtifactProgress';
import { NextResult } from '@/components/artifacts/NextResult';
import { NotesButton } from '@/components/artifacts/NotesButton';
import { NEWS_LOOK, NEWS_PLACE, VersionNews } from '@/components/artifacts/VersionNews';
import { ControlsBelow, ControlsOnVideo, Hides, NoteControlsNarrow, NoteControlsWide } from '@/components/artifacts/VideoControls';
import { useReviewParts, type NotesPlace } from '@/components/artifacts/useReviewParts';
import { VideoDetails } from '@/components/artifacts/VideoDetails';
import { VideoStage, type RoomShape } from '@/components/artifacts/VideoStage';
import { BottomSheet } from '@/components/shared/BottomSheet';
import { BAR_BUTTON, BAR_BUTTON_QUIET, BAR_BUTTON_WORD, BAR_ICON } from '@/components/shared/barButton';
import { useFullscreen } from '@/hooks/useFullscreen';
import { useGlow } from '@/hooks/useGlow';
import { useIdle } from '@/hooks/useIdle';
import { useMediaProblem } from '@/hooks/useMediaProblem';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useSubtitles } from '@/hooks/useSubtitles';
import { useVideo } from '@/hooks/useVideo';
import { useVideoKeys } from '@/hooks/useVideoKeys';
import { useVideoPicture } from '@/hooks/useVideoPicture';
import { useVideoReview } from '@/hooks/useVideoReview';
import { artifactDisplayName, statusOf } from '@/utils/artifacts';
import { countNotes } from '@/utils/reviewNotes';
import { goAsking } from '@/utils/unsent';
import type { ArtifactDetail } from '@/types';

interface VideoRoomProps {
  spaceId: string;
  artifact: ArtifactDetail;
  /** The dialog this fills. */
  page: React.RefObject<HTMLElement | null>;
  /** There is room for a column beside the video. */
  beside: boolean;
  /** Whether it already had a newer version when it was opened. */
  wasOld: boolean;
  /** What the bar at the top has, as on the page of any artifact: on the left, and on the right. */
  back: React.ReactNode;
  actions: React.ReactNode;
  /** Its issues and its versions. */
  links: React.ReactNode;
  detailsOpen: boolean;
  onDetails: Dispatch<SetStateAction<boolean>>;
  /** Another version, or another video of the same issue. */
  onOpenVersion: (id: string) => void;
  /** What it waited for was answered. */
  onAnswered: () => void;
}

const HEADER: Record<RoomShape, string> = {
  beside: 'relative',
  below: 'relative',
  // On the video, each of its buttons has a ground of its own.
  whole: 'absolute inset-x-0 top-0 bg-linear-to-b from-surface-sunken/60 to-transparent [&_:is(button,a)]:bg-surface-sunken/50 [&_:is(button,a)]:text-text-primary [&_[aria-pressed=true]]:bg-surface-sunken/80 [&_[aria-pressed=true]]:text-on-primary-container',
};
/** So dark that all of them read on a video that is white. */
const ON_VIDEO = 'dark absolute inset-x-0 bottom-0 flex flex-col text-text-primary bg-linear-to-t from-surface-sunken/95 via-surface-sunken/55 via-60% to-transparent';
/** The light on the walls: past the edges of the room, where the blur would fade it. The room clips it: hidden, a field that takes the focus would scroll to it. */
const GLOW = 'absolute -inset-[12%] w-[124%] h-[124%] blur-[64px] saturate-125 pointer-events-none transition-opacity duration-lights ease-default';

/** The issue it is the result of, or how those that came from it are going. */
function LinkedTo({ artifact: { producer, cards } }: { artifact: ArtifactDetail }) {
  const statuses = useSpaceStatuses();
  if (cards.total > 0) return <span className="truncate">{doneLabel(cards.done, cards.total)}</span>;
  if (!producer) return <span className="truncate">Not linked</span>;
  return (
    <>
      <StatusDot statusId={producer.statusId} category={producer.category} />
      <span className="truncate">{producer.key ?? producer.title} · {statusOf(producer.statusId, producer.category, statuses).name}</span>
    </>
  );
}

export function VideoRoom({ spaceId, artifact, page, beside, wasOld, back, actions, links, detailsOpen, onDetails, onOpenVersion, onAnswered }: VideoRoomProps) {
  const { name, replacedBy } = artifact;
  const player = useVideo();
  const { video, width, height, playing } = player;
  const opening = useMediaProblem(spaceId, artifact.id, player.stop, page);
  const { problem } = opening;
  const room = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const detailsId = useId();
  const screen = useFullscreen(video, stage);
  const { fullscreen } = screen;
  const subtitles = useSubtitles(artifact);

  const review = useVideoReview(artifact, player);
  const reviewing = review?.wait ? review : null;
  /** Of what is not sent. */
  const noteCount = reviewing?.all.length ?? 0;
  const noting = review?.shown ?? false;
  const tall = height > width;
  // On a computer the list of the notes comes and goes with them. What was open before stays, and what was
  // closed since.
  const notesBeside = beside && noting;
  useLayoutEffect(() => {
    if (!notesBeside) return undefined;
    onDetails(true);
    return () => onDetails((isOpen) => isOpen && detailsOpen);
  }, [notesBeside, onDetails]);

  const lying = useMediaQuery('(orientation: landscape)');
  const fillsPhone = !problem && (lying || (tall && !noting));
  const shape: RoomShape = beside ? 'beside' : fillsPhone ? 'whole' : 'below';
  const whole = shape === 'whole';
  const dark = playing || whole;
  /** On a phone that it fills, they are with all the rest. */
  const controlsOnIt = !whole && (fullscreen || (beside && !noting));
  /** A phone held up: under the video, what notes are taken with. */
  const upright = noting && shape === 'below';
  const place: NotesPlace = fullscreen ? 'over' : beside ? 'beside' : upright ? 'under' : 'sheet';

  const glows = playing && !whole;
  const glow = useGlow(video, glows);
  // Whoever is on a control with the keyboard goes on seeing it.
  const { idle, wake, firstTouch } = useIdle(playing && (!noting || whole || fullscreen) && !(noting && review?.writing), () => Boolean(room.current?.querySelector('[data-hides] :focus-visible')));
  useVideoKeys(page, player, wake);
  useVideoPicture(spaceId, artifact, video, !problem);
  // A new version is said among them.
  useEffect(wake, [wake, replacedBy?.id]);

  // ── Pieces ──
  // With no colour of its own: it changes with the walls, and not before them.
  const title = (look: string) => <h1 id="artifact-page-title" className={`font-extrabold ${look}`}>{artifactDisplayName(name)}</h1>;

  const toggleDetails = () => {
    // Its field goes with them: it is left as one that is not sent, which is told.
    if (detailsOpen && noting) review?.leave();
    onDetails(!detailsOpen);
  };
  const opensSheet = { type: 'button', onClick: () => onDetails(true), 'aria-haspopup': 'dialog', 'aria-expanded': detailsOpen, 'data-testid': 'video-details' } as const;
  const pill = (ground: string) => (
    <button
      {...opensSheet}
      className={`${BAR_BUTTON} gap-2 pl-3 pr-2 min-w-0 max-w-full flex-shrink ${ground} text-text-primary`}
    >
      {reviewing ? <span className="truncate">Review{noteCount > 0 && ` · ${countNotes(noteCount)}`}</span> : <LinkedTo artifact={artifact} />}
      <span className={BAR_ICON} aria-hidden="true">expand_less</span>
    </button>
  );

  const news = (place: string, look: string) => (
    <Hides idle={idle} role="status" className={place}><VersionNews artifact={artifact} wasOld={wasOld} onOpen={onOpenVersion} className={look} /></Hides>
  );

  const parts = useReviewParts({ spaceId, artifact, player, review, place, plays: !problem, idle, page, onDetails, onOpenVideo: onOpenVersion, onAnswered });
  const { notes, field, answer, tools, unsentMark } = parts;
  const details = <VideoDetails spaceId={spaceId} artifact={artifact} player={player} links={links} notes={notes} answeredBeside={reviewing !== null} onAnswered={onAnswered} />;
  const fieldUnder = !fullscreen && field;
  const controls = { player, screen, subtitles };
  const notesButton = review && (
    <NotesButton
      review={review}
      // On a phone, the way to the next one takes its room.
      short={reviewing !== null && reviewing.issue.results.length > 1}
      // On a phone the details change place with them, and an answer half written there would go.
      onPress={beside || reviewing ? review.toggle : () => goAsking(review.toggle)}
    />
  );
  // Over the whole screen there is no bar at the top, nor anything else around it.
  const onVideo = <ControlsOnVideo {...controls} idle={idle} {...tools} notes={fullscreen && notesButton} field={fullscreen && field} />;
  // Under a video that is wide there is room for them; under one that is tall, for a line.
  const detailsUnder = upright && !tall;

  return (
    <div
      ref={room}
      onPointerMove={wake}
      onPointerDown={wake}
      onFocus={wake}
      data-testid="video-room"
      data-lights={playing ? 'off' : 'on'}
      {...unsentMark}
      className={`relative flex-1 min-h-0 flex flex-col overflow-clip @container-size/room bg-background text-text-primary transition-colors duration-lights ease-default ${dark ? 'dark' : ''}`}
    >
      <p role="status" className="sr-only">{review?.news}</p>
      <canvas ref={glow} width={32} height={18} aria-hidden="true" className={`${GLOW} ${glows ? 'opacity-40' : 'opacity-0'}`} />

      {/* With the keyboard of the smallest phone open, its room is for the video. */}
      <div {...firstTouch} className={fullscreen ? 'hidden' : 'contents [@container_room_(max-height:18rem)]:hidden'}>
        <Hides as="header" idle={idle} className={`flex items-center gap-2 md:gap-3 h-header px-2 md:px-5 flex-shrink-0 z-10 ${HEADER[shape]}`}>
          {back}
          <div className="min-w-0 flex-1">{beside && title('text-base tracking-[-0.015em] truncate')}</div>
          {!fullscreen && notesButton}
          {reviewing && <NextResult artifact={artifact} onOpen={onOpenVersion} />}
          {beside && (
            <button type="button" onClick={toggleDetails} aria-expanded={detailsOpen} aria-controls={detailsId} data-testid="video-details" className={`${BAR_BUTTON} ${BAR_BUTTON_WORD} ${BAR_BUTTON_QUIET}`}>
              <span className={BAR_ICON} aria-hidden="true">side_navigation</span>
              {/* Closed, the way to answer is in there. */}
              {reviewing && !detailsOpen ? 'Review' : 'Details'}
            </button>
          )}
          {actions}
        </Hides>
      </div>

      <div className="relative flex-1 min-h-0 flex">
        <div {...firstTouch} className="relative flex-1 min-w-0 min-h-0 flex flex-col">
          {!whole && news(NEWS_PLACE, NEWS_LOOK)}

          <div className={`min-h-0 @container-size grid justify-items-center ${detailsUnder && !problem ? 'w-full aspect-video' : 'flex-1'} ${beside && !noting ? 'items-start' : 'items-center'}`}>
            <VideoStage
              spaceId={spaceId}
              artifact={artifact}
              player={player}
              stage={stage}
              shape={shape}
              marked={shape !== 'below' || upright}
              opening={opening}
              subtitles={subtitles}
              covered={!idle && (whole || controlsOnIt)}
              className={`${fullscreen ? 'dark' : ''} ${idle ? 'cursor-none' : ''}`}
            >
              {whole && (
                <Hides idle={idle} className={`${ON_VIDEO} gap-3 px-4 pt-28 pb-3.5`}>
                  {/* Out of sight and not gone: the title is the name of the page. */}
                  <div hidden={fullscreen} className="flex flex-col landscape:flex-row landscape:items-center gap-2.5 min-w-0">
                    {news('flex', 'rounded-full bg-surface-sunken/60 p-1.5 pl-4')}
                    {title('text-xl leading-tight tracking-[-0.02em] line-clamp-2 landscape:order-first landscape:flex-1')}
                    <div className="flex min-w-0">{pill('bg-text-primary/[0.18]')}</div>
                  </div>
                  {onVideo}
                </Hides>
              )}
              {controlsOnIt && (
                <Hides idle={idle} className={`${ON_VIDEO} gap-1 px-6 pt-16 pb-4`}>{onVideo}</Hides>
              )}
            </VideoStage>
          </div>

          {beside && tools && !fullscreen && <NoteControlsWide {...controls} {...tools} />}

          {upright && (
            <>
              {/* The name of the page, which has no room here. */}
              {title('sr-only')}
              {tools && !fullscreen && <NoteControlsNarrow {...controls} {...tools} writing={Boolean(fieldUnder)} />}
              {detailsUnder ? <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4">{details}</div> : !fieldUnder && (
                <button {...opensSheet} className="flex items-center gap-2 min-h-touch px-4 text-left text-[13px] flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
                  <span className="min-w-0 flex-1 flex items-center gap-2">{reviewing ? <span className="truncate">{reviewing.wait!.text ?? 'Waiting for your review'}</span> : <LinkedTo artifact={artifact} />}</span>
                  <span className="font-bold whitespace-nowrap">{noteCount > 0 ? countNotes(noteCount) : 'Details'}</span>
                  <span className={BAR_ICON} aria-hidden="true">expand_less</span>
                </button>
              )}
              {(fieldUnder || answer) && <div className="px-4 py-3 border-t border-border-subtle flex-shrink-0">{fieldUnder || answer}</div>}
            </>
          )}

          {shape === 'below' && !upright && (
            <Hides idle={idle} className="relative flex flex-col gap-3.5 px-5 pt-3 pb-5 flex-shrink-0">
              <div className="flex flex-col items-start gap-2.5 min-w-0">
                {title('text-2xl leading-[1.15] tracking-[-0.02em] line-clamp-2 break-words')}
                {pill('bg-surface-variant')}
              </div>
              {!problem && <ControlsBelow {...controls} idle={idle} />}
            </Hides>
          )}
        </div>

        {beside && (
          <aside id={detailsId} aria-label="Details" className={`${detailsOpen && !fullscreen ? 'flex' : 'hidden'} flex-col w-[380px] flex-shrink-0 border-l border-border-subtle bg-background`}>
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-5">{details}</div>
            {answer && <div className="px-4 py-3.5 border-t border-border-subtle flex-shrink-0">{answer}</div>}
          </aside>
        )}
      </div>

      {!beside && !detailsUnder && (
        <BottomSheet open={detailsOpen} onClose={() => onDetails(false)} label="Details" dark={dark} keeps>
          <div className="flex flex-col gap-5 px-4 pt-2 pb-5">{details}{!upright && answer}</div>
        </BottomSheet>
      )}
    </div>
  );
}
