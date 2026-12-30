/**
 * The video, as large as it fits, with what goes on it; or, when it cannot be watched here, why, with
 * the way out.
 */

import { useLayoutEffect, type ReactNode, type RefObject } from 'react';
import { artifactContentUrl } from '@/api/client';
import { DownloadLink, LoadFailed, Placeholder, RetryButton } from '@/components/artifacts/ArtifactViewer';
import type { MediaOpening } from '@/hooks/useMediaProblem';
import type { Subtitles } from '@/hooks/useSubtitles';
import type { VideoPlayer } from '@/hooks/useVideo';
import type { ArtifactDetail } from '@/types';

/**
 * How the room is laid out. `beside`: there is room for a column beside the video, and its controls
 * are on it. `whole`: it takes the whole screen of a phone, with everything on it. `below`: a phone
 * held up with a video that is wide, and what goes with it is below.
 */
export type RoomShape = 'beside' | 'whole' | 'below';

/** Safari on a phone shows no frame of a video until it plays, unless it is asked for one. */
const FIRST_FRAME_S = 0.001;

/** The largest box of the shape of the video that fits; 16:9 until it says its own. */
const FITS = 'aspect-(--video-ratio) w-[min(100cqw,100cqh*var(--video-ratio))]';
/** The same with a margin under it, for one that is tall and has walls at its sides. */
const FITS_FRAMED = 'aspect-(--video-ratio) w-[min(100cqw,(100cqh_-_1.5rem)*var(--video-ratio))] rounded-[14px]';

/** As far as what is on it reaches: lying down, a phone has the title and the rest in one line. */
const SUBTITLES_ABOVE: Record<RoomShape, string> = {
  beside: '[&::-webkit-media-text-track-container]:-translate-y-32',
  below: '[&::-webkit-media-text-track-container]:-translate-y-32',
  whole: '[&::-webkit-media-text-track-container]:-translate-y-56 landscape:[&::-webkit-media-text-track-container]:-translate-y-36',
};

function sizeOf(shape: RoomShape, tall: boolean): string {
  if (shape === 'whole') return 'w-full h-full';
  return tall ? FITS_FRAMED : FITS;
}

/** For the eye: a press on it goes to the video, and the button with a name is among the controls. */
function Mark({ stalled, shown }: { stalled: boolean; shown: boolean }) {
  const look = stalled ? 'delay-300' : shown ? '' : 'opacity-0 scale-[0.96]';
  return (
    <span aria-hidden="true" className={`dark absolute inset-0 m-auto size-14 rounded-full grid place-items-center bg-surface-sunken/60 text-text-primary pointer-events-none transition-[opacity,scale] duration-base ease-out ${look}`}>
      <span className={`material-symbols-outlined text-[30px] leading-none ${stalled ? 'animate-spin' : 'icon-filled'}`}>{stalled ? 'progress_activity' : 'play_arrow'}</span>
    </span>
  );
}

export function Unplayable({ what, spaceId, artifact, onRetry }: { what: 'video' | 'audio'; spaceId: string; artifact: ArtifactDetail; onRetry: () => void }) {
  return (
    <Placeholder icon={what === 'video' ? 'videocam_off' : 'volume_off'} role="alert">
      <p>This browser cannot play this {what}. Download it to {what === 'video' ? 'watch' : 'listen to'} it in another app.</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <DownloadLink spaceId={spaceId} artifact={artifact} label={`Download ${artifact.name}`} />
        <RetryButton onRetry={onRetry} />
      </div>
    </Placeholder>
  );
}

interface VideoStageProps {
  spaceId: string;
  artifact: ArtifactDetail;
  player: VideoPlayer;
  stage: RefObject<HTMLDivElement | null>;
  shape: RoomShape;
  /** There is no large button to play it under it. */
  marked: boolean;
  opening: MediaOpening;
  subtitles: Subtitles | null;
  /** Its controls are on it, in sight: the subtitles go above them. */
  covered: boolean;
  /** Of the room, when it is on. */
  className: string;
  /** What goes on the video. */
  children: ReactNode;
}

export function VideoStage({ spaceId, artifact, player, stage, shape, marked, opening, subtitles, covered, className, children }: VideoStageProps) {
  const { id, name } = artifact;
  const { video, events, width, height, playing, stalled, toggle } = player;
  const { problem, from, onFail, onRetry } = opening;

  useLayoutEffect(() => {
    if (width && height) stage.current?.style.setProperty('--video-ratio', String(width / height));
    // Asked for again, its box is another one.
  }, [stage, width, height, problem]);

  if (problem === 'failed') return <LoadFailed onRetry={onRetry} />;
  if (problem === 'unplayable') return <Unplayable what="video" spaceId={spaceId} artifact={artifact} onRetry={onRetry} />;
  return (
    <div ref={stage} className={`relative overflow-hidden bg-surface-sunken [--video-ratio:calc(16/9)] ${sizeOf(shape, height > width)} ${className}`}>
      <video
        ref={video}
        src={`${artifactContentUrl(spaceId, id)}#t=${Math.max(from, FIRST_FRAME_S)}`}
        playsInline
        preload="metadata"
        aria-label={name}
        data-testid="artifact-video"
        {...events}
        onLoadedMetadata={(e) => {
          events.onLoadedMetadata();
          if (!e.currentTarget.videoWidth) void onFail(e.currentTarget);
        }}
        onError={(e) => { void onFail(e.currentTarget); }}
        onClick={toggle}
        className={`block w-full h-full object-contain ${covered ? SUBTITLES_ABOVE[shape] : ''}`}
      >
        {subtitles && <track key={subtitles.id} ref={subtitles.track} kind="subtitles" label="Subtitles" src={artifactContentUrl(spaceId, subtitles.id)} />}
      </video>
      <Mark stalled={stalled} shown={!playing && marked} />
      {children}
    </div>
  );
}
