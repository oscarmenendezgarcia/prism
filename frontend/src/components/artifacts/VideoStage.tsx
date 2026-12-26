/**
 * The video, as large as it fits, with what goes on it; or, when it cannot be watched here, why, with
 * the way out.
 */

import { useLayoutEffect, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { artifactContentUrl, hasArtifactContent } from '@/api/client';
import { DownloadLink, LoadFailed, Placeholder } from '@/components/artifacts/ArtifactViewer';
import type { VideoPlayer } from '@/hooks/useVideo';
import type { ArtifactDetail } from '@/types';

/**
 * How the room is laid out. `beside`: there is room for a column beside the video, and its controls
 * are on it. `whole`: it takes the whole screen of a phone, with everything on it. `below`: a phone
 * held up with a video that is wide, and what goes with it is below.
 */
export type RoomShape = 'beside' | 'whole' | 'below';

/** This browser cannot play it, or it did not come. */
export type VideoProblem = 'unplayable' | 'failed';

/** Safari on a phone shows no frame of a video until it plays, unless it is asked for one. */
const FIRST_FRAME_S = 0.001;

/** The largest box of the shape of the video that fits; 16:9 until it says its own. */
const FITS = 'aspect-(--video-ratio) w-[min(100cqw,100cqh*var(--video-ratio))]';
/** The same with a margin under it, for one that is tall and has walls at its sides. */
const FITS_FRAMED = 'aspect-(--video-ratio) w-[min(100cqw,(100cqh_-_1.5rem)*var(--video-ratio))] rounded-[14px]';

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

/** Why it stopped. A browser says the same of what it cannot play and of what never came: the server knows. */
export async function problemOf(spaceId: string, id: string, error: MediaError | null): Promise<VideoProblem> {
  const wasCut = error?.code === MediaError.MEDIA_ERR_NETWORK;
  return !wasCut && await hasArtifactContent(spaceId, id) ? 'unplayable' : 'failed';
}

export function Unplayable({ what, spaceId, artifact }: { what: 'video' | 'audio'; spaceId: string; artifact: ArtifactDetail }) {
  return (
    <Placeholder icon={what === 'video' ? 'videocam_off' : 'volume_off'} role="alert">
      <p>This browser cannot play this {what}. Download it to {what === 'video' ? 'watch' : 'listen to'} it in another app.</p>
      <div className="mt-3"><DownloadLink spaceId={spaceId} artifact={artifact} label={`Download ${artifact.name}`} /></div>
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
  problem: VideoProblem | null;
  onProblem: (problem: VideoProblem | null) => void;
  /** Of the room, when it is on. */
  className: string;
  /** What goes on the video. */
  children: ReactNode;
}

export function VideoStage({ spaceId, artifact, player, stage, shape, marked, problem, onProblem, className, children }: VideoStageProps) {
  const { id, name } = artifact;
  const { video, events, width, height, playing, stalled, toggle, stop } = player;
  // Where it starts: asked for again after it was cut, where it was.
  const [from, setFrom] = useState(FIRST_FRAME_S);

  useLayoutEffect(() => {
    if (width && height) stage.current?.style.setProperty('--video-ratio', String(width / height));
    // Asked for again, its box is another one.
  }, [stage, width, height, problem]);

  const onError = async (e: SyntheticEvent<HTMLVideoElement>) => {
    const { error, currentTime } = e.currentTarget;
    stop();
    const found = await problemOf(spaceId, id, error);
    setFrom(Math.max(currentTime, FIRST_FRAME_S));
    onProblem(found);
  };

  if (problem === 'failed') return <LoadFailed onRetry={() => onProblem(null)} />;
  if (problem === 'unplayable') return <Unplayable what="video" spaceId={spaceId} artifact={artifact} />;
  return (
    <div ref={stage} className={`relative overflow-hidden bg-surface-sunken [--video-ratio:calc(16/9)] ${sizeOf(shape, height > width)} ${className}`}>
      <video
        ref={video}
        src={`${artifactContentUrl(spaceId, id)}#t=${from}`}
        playsInline
        preload="metadata"
        aria-label={name}
        data-testid="artifact-video"
        {...events}
        onLoadedMetadata={(e) => {
          events.onLoadedMetadata();
          if (e.currentTarget.videoWidth > 0) return;
          stop();
          onProblem('unplayable');
        }}
        onError={(e) => { void onError(e); }}
        onClick={toggle}
        className="block w-full h-full object-contain"
      />
      <Mark stalled={stalled} shown={!playing && marked} />
      {children}
    </div>
  );
}
