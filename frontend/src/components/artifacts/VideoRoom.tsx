/**
 * The page of a video: a room where the video fills what there is, and whose lights go down while
 * it plays. The controls are ours, get out of the way when nobody touches anything, and come back
 * with a touch, the mouse or a key. What else there is to say of it (what it waits for, its
 * issues, its versions) is beside it on a computer, and in a sheet on a phone.
 *
 * It is laid out in one of three shapes (RoomShape), and the <video> is the same element in all.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { StatusDot, doneLabel, useSpaceStatuses } from '@/components/artifacts/ArtifactProgress';
import { ControlsBelow, ControlsOnVideo, Hides } from '@/components/artifacts/VideoControls';
import { VideoDetails } from '@/components/artifacts/VideoDetails';
import { VideoStage, type RoomShape, type VideoProblem } from '@/components/artifacts/VideoStage';
import { BottomSheet } from '@/components/shared/BottomSheet';
import { Button } from '@/components/shared/Button';
import { BAR_BUTTON, BAR_BUTTON_QUIET, BAR_BUTTON_WORD, BAR_ICON } from '@/components/shared/barButton';
import { useFullscreen } from '@/hooks/useFullscreen';
import { useGlow } from '@/hooks/useGlow';
import { useIdle } from '@/hooks/useIdle';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useVideo } from '@/hooks/useVideo';
import { useVideoKeys } from '@/hooks/useVideoKeys';
import { useVideoPicture } from '@/hooks/useVideoPicture';
import { artifactDisplayName, statusOf } from '@/utils/artifacts';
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
/** The light on the walls: past the edges of the room, where the blur would fade it. */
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
  const { name, replacedBy, version } = artifact;
  const player = useVideo();
  const { video, width, height, playing } = player;
  const [problem, setProblem] = useState<VideoProblem | null>(null);
  const room = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const detailsId = useId();
  const screen = useFullscreen(video, stage);
  const { fullscreen } = screen;

  const lying = useMediaQuery('(orientation: landscape)');
  const fillsPhone = !problem && (lying || height > width);
  const shape: RoomShape = beside ? 'beside' : fillsPhone ? 'whole' : 'below';
  const whole = shape === 'whole';
  const dark = playing || whole;

  const glows = playing && !whole;
  const glow = useGlow(video, glows);
  // Whoever is on a control with the keyboard goes on seeing it.
  const { idle, wake, firstTouch } = useIdle(playing, () => Boolean(room.current?.querySelector('[data-hides] :focus-visible')));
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
  const details = <VideoDetails spaceId={spaceId} artifact={artifact} player={player} links={links} onAnswered={onAnswered} />;

  return (
    <div
      ref={room}
      onPointerMove={wake}
      onPointerDown={wake}
      onFocus={wake}
      data-testid="video-room"
      data-lights={playing ? 'off' : 'on'}
      className={`relative flex-1 min-h-0 flex flex-col overflow-hidden bg-background text-text-primary transition-colors duration-lights ease-default ${dark ? 'dark' : ''}`}
    >
      <canvas ref={glow} width={32} height={18} aria-hidden="true" className={`${GLOW} ${glows ? 'opacity-40' : 'opacity-0'}`} />

      <div {...firstTouch} className={fullscreen ? 'hidden' : 'contents'}>
        <Hides as="header" idle={idle} className={`flex items-center gap-2 md:gap-3 h-header px-2 md:px-5 flex-shrink-0 z-10 ${HEADER[shape]}`}>
          {back}
          <div className="min-w-0 flex-1">{beside && title('text-base tracking-[-0.015em] truncate')}</div>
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

          <div className={`flex-1 min-h-0 @container-size grid justify-items-center ${beside ? 'items-start' : 'items-center'}`}>
            <VideoStage
              spaceId={spaceId}
              artifact={artifact}
              player={player}
              stage={stage}
              shape={shape}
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
                  <ControlsOnVideo {...controls} />
                </Hides>
              )}
              {(beside || (fullscreen && !whole)) && (
                <Hides idle={idle} className={`${ON_VIDEO} gap-1 px-6 pt-16 pb-4`}><ControlsOnVideo {...controls} /></Hides>
              )}
            </VideoStage>
          </div>

          {shape === 'below' && (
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
          </aside>
        )}
      </div>

      {!beside && (
        <BottomSheet open={detailsOpen} onClose={() => onDetails(false)} label="Details" dark={dark} keeps>
          <div className="px-4 pt-2 pb-5">{details}</div>
        </BottomSheet>
      )}
    </div>
  );
}
