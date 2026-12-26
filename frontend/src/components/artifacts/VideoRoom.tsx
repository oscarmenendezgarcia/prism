/**
 * The page of a video: a room where the video fills what there is, and whose lights go down while
 * it plays. The controls are ours, get out of the way when nobody touches anything, and come back
 * with a touch, the mouse or a key. What else there is to say of it (what it waits for, its
 * issues, its versions) is beside it on a computer, and in a sheet on a phone.
 *
 * Whoever has to review it has the tools for that too: its frames to move along it, notes at their
 * second, and the answer, all in sight while it plays. For anyone else, there are none.
 *
 * It is laid out in one of three shapes (RoomShape), and the <video> is the same element in all.
 */

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { StatusDot, doneLabel, useSpaceStatuses } from '@/components/artifacts/ArtifactProgress';
import { FilmStrip } from '@/components/artifacts/FilmStrip';
import { NoteField } from '@/components/artifacts/NoteField';
import { ReviewNotes } from '@/components/artifacts/ReviewNotes';
import { ControlsBelow, ControlsOnVideo, Hides, ReviewControlsNarrow, ReviewControlsWide } from '@/components/artifacts/VideoControls';
import { VideoDetails } from '@/components/artifacts/VideoDetails';
import { VideoStage, type RoomShape, type VideoProblem } from '@/components/artifacts/VideoStage';
import { ReviewActions, useReviewAnswer } from '@/components/board/ReviewActions';
import { BottomSheet } from '@/components/shared/BottomSheet';
import { Button } from '@/components/shared/Button';
import { BAR_BUTTON, BAR_BUTTON_IDLE, BAR_BUTTON_QUIET, BAR_BUTTON_WORD, BAR_ICON } from '@/components/shared/barButton';
import { useEarlierNotes } from '@/hooks/useEarlierNotes';
import { useFilmStrip } from '@/hooks/useFilmStrip';
import { useFullscreen } from '@/hooks/useFullscreen';
import { useGlow } from '@/hooks/useGlow';
import { useIdle } from '@/hooks/useIdle';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useVideo } from '@/hooks/useVideo';
import { useVideoKeys } from '@/hooks/useVideoKeys';
import { useVideoPicture } from '@/hooks/useVideoPicture';
import { useVideoReview } from '@/hooks/useVideoReview';
import { artifactDisplayName, statusOf, viewOf } from '@/utils/artifacts';
import { clock } from '@/utils/clock';
import { countNotes, type SentNote } from '@/utils/reviewNotes';
import { unsentButKept } from '@/utils/unsent';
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
  onDetails: (open: boolean) => void;
  /** Another version, or another video of the same issue. */
  onOpenVersion: (id: string) => void;
  /** What it waited for was answered. */
  onAnswered: () => void;
}

const HEADER: Record<RoomShape, string> = {
  beside: 'relative',
  below: 'relative',
  // On the video, each of its buttons has a ground of its own.
  whole: 'absolute inset-x-0 top-0 bg-linear-to-b from-surface-sunken/60 to-transparent [&_:is(button,a)]:bg-surface-sunken/50 [&_:is(button,a)]:text-text-primary',
};
const ON_VIDEO = 'dark absolute inset-x-0 bottom-0 flex flex-col text-text-primary bg-linear-to-t from-surface-sunken/85 via-surface-sunken/55 to-transparent';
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

/** The other videos of the issue, reviewed with this one: each press goes to the next. */
function NextVideo({ artifact: { id, producer }, onOpen }: { artifact: ArtifactDetail; onOpen: (id: string) => void }) {
  const videos = (producer?.results ?? []).filter(({ name }) => viewOf(name) === 'video');
  const at = videos.findIndex((video) => video.id === id);
  if (at < 0 || videos.length < 2) return null;
  const next = videos[(at + 1) % videos.length];
  return (
    <button type="button" onClick={() => onOpen(next.id)} aria-label={`Video ${at + 1} of ${videos.length}. Next: ${artifactDisplayName(next.name)}`} title={`Next: ${artifactDisplayName(next.name)}`} data-testid="next-video" className={`${BAR_BUTTON} ${BAR_BUTTON_IDLE} gap-1 pl-3 pr-1.5`}>
      {at + 1} of {videos.length}
      <span className={BAR_ICON} aria-hidden="true">chevron_right</span>
    </button>
  );
}

export function VideoRoom({ spaceId, artifact, page, beside, wasOld, back, actions, links, detailsOpen, onDetails, onOpenVersion, onAnswered }: VideoRoomProps) {
  const { name, replacedBy, version } = artifact;
  const player = useVideo();
  const { video, width, height, playing } = player;
  const [problem, setProblem] = useState<VideoProblem | null>(null);
  const room = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const detailsId = useId();
  const screen = useFullscreen(video, stage);
  const { fullscreen } = screen;

  const review = useVideoReview(artifact, player);
  const reviewing = review?.wait ? review : null;
  const answerState = useReviewAnswer();
  const earlier = useEarlierNotes(artifact, reviewing !== null);
  const tall = height > width;
  const frames = useFilmStrip(spaceId, artifact, !reviewing || width === 0 ? null : tall ? 'tall' : 'wide');
  const noteButton = useRef<HTMLButtonElement>(null);
  const notesTitle = useRef<HTMLHeadingElement>(null);
  // On a computer it is all in sight from the start, and gone with the review.
  const reviewsBeside = beside && reviewing !== null;
  useLayoutEffect(() => {
    if (!reviewsBeside) return undefined;
    onDetails(true);
    return () => onDetails(false);
  }, [reviewsBeside, onDetails]);

  const lying = useMediaQuery('(orientation: landscape)');
  const fillsPhone = !problem && (lying || (tall && !reviewing));
  const shape: RoomShape = beside ? 'beside' : fillsPhone ? 'whole' : 'below';
  const whole = shape === 'whole';
  const dark = playing || whole;
  /** A phone held up: under the video, what it is reviewed with. */
  const upright = reviewing !== null && shape === 'below';

  const glows = playing && !whole;
  const glow = useGlow(video, glows);
  // Whoever is on a control with the keyboard goes on seeing it.
  const { idle, wake, firstTouch } = useIdle(playing && (!reviewing || whole || fullscreen), () => Boolean(room.current?.querySelector('[data-hides] :focus-visible')));
  useVideoKeys(page, player, wake);
  useVideoPicture(spaceId, artifact, video, !problem);
  // A new version is said among them.
  useEffect(wake, [wake, replacedBy?.id]);

  // ── Pieces ──
  // With no colour of its own: it changes with the walls, and not before them.
  const title = (look: string) => <h1 id="artifact-page-title" className={`font-extrabold ${look}`}>{artifactDisplayName(name)}</h1>;

  const pill = (ground: string) => (
    <button
      type="button"
      onClick={() => onDetails(true)}
      aria-haspopup="dialog"
      aria-expanded={detailsOpen}
      data-testid="video-details"
      className={`${BAR_BUTTON} gap-2 pl-3 pr-2 min-w-0 max-w-full flex-shrink ${ground} text-text-primary`}
    >
      <LinkedTo artifact={artifact} />
      <span className={BAR_ICON} aria-hidden="true">expand_less</span>
    </button>
  );

  const news = (place: string, look: string) => (
    <Hides idle={idle} role="status" className={place}>
      {replacedBy && (
        <div data-testid="artifact-replaced" className={`flex items-center gap-3 text-[13px] font-medium text-text-primary whitespace-nowrap ${look}`}>
          {wasOld ? `This is version ${version}` : `Version ${replacedBy.version} is here`}
          <Button variant="secondary" size="sm" className="pointer-coarse:touch-hit" onClick={() => onOpenVersion(replacedBy.id)}>Open<span className="sr-only"> version {replacedBy.version}</span></Button>
        </div>
      )}
    </Hides>
  );

  const controls = { player, screen, idle };

  // ── The review ──
  const answered = () => {
    onAnswered();
    // What was pressed goes with it. The sheet gives the focus back on closing.
    if (whole) onDetails(false);
    else page.current?.focus();
  };
  const answer = reviewing && (
    <ReviewActions
      key={reviewing.issue.id}
      state={answerState}
      wait={reviewing.wait!}
      spaceId={spaceId}
      taskId={reviewing.issue.id}
      scope={{ 0: '', 1: '', 2: 'both' }[reviewing.issue.results.length] ?? `all ${reviewing.issue.results.length}`}
      onChanged={answered}
      wide={!beside}
    />
  );
  const writing = reviewing?.writing;
  const field = writing && (
    <NoteField key={writing.id} second={writing.second} text={writing.text} onWrite={reviewing.write} onDone={() => { reviewing.finish(); requestAnimationFrame(() => (whole ? notesTitle : noteButton).current?.focus()); }} />
  );
  // On a phone, the notes are over the video.
  const show = ({ second }: SentNote) => {
    player.seek(second);
    if (!beside) onDetails(false);
  };
  const strip = reviewing && !problem && <FilmStrip frames={frames} player={player} notes={reviewing.notes} onNote={show} className={idle ? 'pointer-events-none' : ''} />;
  const startNote = () => {
    reviewing!.start();
    // Where it is written, unless that is under the video.
    if (!upright) onDetails(true);
  };
  const addNote = reviewing && !problem && (
    <Button ref={noteButton} variant="tonal" className="pointer-coarse:touch-hit flex-shrink-0 tabular-nums" disabled={!width} onClick={startNote} data-testid="add-note">
      <span className="material-symbols-outlined text-[18px] leading-none -ml-1" aria-hidden="true">add_comment</span>
      Note<span className={beside ? '' : 'sr-only'}> at {clock(player.second)}</span>
    </Button>
  );
  const tools = strip && addNote && { player, screen, strip, note: addNote };

  const notes = review && (
    <ReviewNotes
      title={notesTitle}
      review={review}
      artifactId={artifact.id}
      second={player.second}
      earlier={earlier}
      field={!upright && field}
      onShow={show}
      onEdit={(note) => { review.edit(note); if (upright) onDetails(false); }}
      onOpenVideo={onOpenVersion}
    />
  );
  const details = <VideoDetails spaceId={spaceId} artifact={artifact} player={player} links={links} notes={notes} answeredBeside={reviewing !== null} onAnswered={onAnswered} />;
  // Under a video that is wide there is room for them; under one that is tall, for what the agent said.
  const detailsUnder = upright && !tall;

  return (
    <div
      ref={room}
      onPointerMove={wake}
      onPointerDown={wake}
      onFocus={wake}
      data-testid="video-room"
      data-lights={playing ? 'off' : 'on'}
      {...unsentButKept(reviewing !== null && reviewing.all.length > 0)}
      className={`relative flex-1 min-h-0 flex flex-col overflow-clip bg-background text-text-primary transition-colors duration-lights ease-default ${dark ? 'dark' : ''}`}
    >
      <canvas ref={glow} width={32} height={18} aria-hidden="true" className={`${GLOW} ${glows ? 'opacity-40' : 'opacity-0'}`} />

      <div {...firstTouch} className={fullscreen ? 'hidden' : 'contents'}>
        <Hides as="header" idle={idle} className={`flex items-center gap-2 md:gap-3 h-header px-2 md:px-5 flex-shrink-0 z-10 ${HEADER[shape]}`}>
          {back}
          <div className="min-w-0 flex-1">{beside && title('text-base tracking-[-0.015em] truncate')}</div>
          {reviewing && <NextVideo artifact={artifact} onOpen={onOpenVersion} />}
          {beside && (
            <button type="button" onClick={() => onDetails(!detailsOpen)} aria-expanded={detailsOpen} aria-controls={detailsId} data-testid="video-details" className={`${BAR_BUTTON} ${BAR_BUTTON_WORD} ${BAR_BUTTON_QUIET}`}>
              <span className={BAR_ICON} aria-hidden="true">side_navigation</span>
              Details
            </button>
          )}
          {actions}
        </Hides>
      </div>

      <div className="relative flex-1 min-h-0 flex">
        <div {...firstTouch} className="relative flex-1 min-w-0 min-h-0 flex flex-col">
          {!whole && news('absolute left-1/2 top-2 -translate-x-1/2 z-10', 'rounded-full bg-surface-elevated shadow-lg p-1.5 pl-4 animate-fade-in-up')}

          <div className={`min-h-0 @container-size grid justify-items-center ${detailsUnder && !problem ? 'w-full aspect-video' : 'flex-1'} ${beside && !reviewing ? 'items-start' : 'items-center'}`}>
            <VideoStage
              spaceId={spaceId}
              artifact={artifact}
              player={player}
              stage={stage}
              shape={shape}
              marked={shape !== 'below' || upright}
              problem={problem}
              onProblem={setProblem}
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
                  <ControlsOnVideo {...controls} {...tools} />
                </Hides>
              )}
              {((beside && !reviewing) || (fullscreen && !whole)) && (
                <Hides idle={idle} className={`${ON_VIDEO} gap-1 px-6 pt-16 pb-4`}><ControlsOnVideo {...controls} /></Hides>
              )}
            </VideoStage>
          </div>

          {beside && tools && <ReviewControlsWide {...tools} />}

          {upright && (
            <>
              {/* The name of the page, which has no room here. */}
              {title('sr-only')}
              {tools && <ReviewControlsNarrow {...tools} writing={Boolean(field)} />}
              {detailsUnder ? <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4">{details}</div> : !field && (
                <button type="button" onClick={() => onDetails(true)} aria-haspopup="dialog" aria-expanded={detailsOpen} data-testid="video-details" className="flex items-center gap-2 min-h-touch px-4 text-left text-[13px] flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
                  <span className="min-w-0 flex-1 truncate">{reviewing.wait!.text ?? 'Waiting for your review'}</span>
                  <span className="font-bold whitespace-nowrap">{reviewing.all.length > 0 ? countNotes(reviewing.all.length) : 'Details'}</span>
                  <span className={BAR_ICON} aria-hidden="true">expand_less</span>
                </button>
              )}
              <div className="px-4 py-3 border-t border-border-subtle flex-shrink-0">{field || answer}</div>
            </>
          )}

          {shape === 'below' && !upright && (
            <Hides idle={idle} className="relative flex flex-col gap-3.5 px-5 pt-3 pb-5 flex-shrink-0">
              <div className="flex flex-col items-start gap-2.5 min-w-0">
                {title('text-2xl leading-[1.15] tracking-[-0.02em] line-clamp-2 break-words')}
                {pill('bg-surface-variant')}
              </div>
              {!problem && <ControlsBelow {...controls} />}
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
          <div className="flex flex-col gap-5 px-4 pt-2 pb-5">{details}{whole && answer}</div>
        </BottomSheet>
      )}
    </div>
  );
}
