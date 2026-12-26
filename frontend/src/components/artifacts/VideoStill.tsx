/**
 * A video as it is known in a list or on a card: a frame of it, with how long it lasts. An audio, by its wave. The box is
 * there before the picture, and stays with an icon if it does not come: nothing moves around it.
 */

import { useState } from 'react';
import { artifactPictureUrl } from '@/api/client';
import { ArtifactIconTile } from '@/components/artifacts/ArtifactProgress';
import { WaveStill } from '@/components/artifacts/Wave';
import { viewOf } from '@/utils/artifacts';
import { clock } from '@/utils/clock';
import { levelsOf } from '@/utils/wave';
import type { ArtifactRef, VideoPicture } from '@/types';

interface VideoStillProps {
  spaceId: string;
  artifactId: string;
  picture: VideoPicture;
  /** Its size and its corners. */
  className: string;
  /** 'cover' fills the box; 'whole' shows all of it, in one too small to lose any. */
  fit?: 'cover' | 'whole';
  /** Whether it says how long it lasts, for the eye: the words beside it say it too. */
  timed?: boolean;
}

export function VideoStill({ spaceId, artifactId, picture, className, fit = 'cover', timed = true }: VideoStillProps) {
  const src = artifactPictureUrl(spaceId, artifactId);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span data-testid="video-still" className={`relative grid place-items-center overflow-hidden bg-surface-variant ${className}`}>
      {failed === src ? (
        <span className="material-symbols-outlined text-[20px] leading-none text-text-secondary" aria-hidden="true">movie</span>
      ) : (
        // Not to be dragged: on the board, what is dragged is its card.
        <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(src)} className={`absolute inset-0 w-full h-full ${fit === 'cover' ? 'object-cover' : 'object-contain'}`} />
      )}
      {timed && picture.seconds !== null && (
        <span aria-hidden="true" className="dark absolute right-1.5 bottom-1.5 h-5 px-1.5 rounded-md bg-surface-sunken/75 text-text-primary text-[11.5px] font-semibold leading-5 tabular-nums">{clock(picture.seconds)}</span>
      )}
    </span>
  );
}

/** The size of a still in a row. */
export const ROW_STILL = 'w-[72px] h-[45px]';

/** What goes before the name of a document in a row: a frame of a video, the wave of an audio, or its icon. */
export function ArtifactTile({ spaceId, artifact, className }: { spaceId: string; artifact: Pick<ArtifactRef, 'id' | 'name' | 'picture' | 'wave'>; className?: string }) {
  if (artifact.wave && viewOf(artifact.name) === 'audio') return <WaveStill levels={levelsOf(artifact.wave.levels)} className={`${ROW_STILL} p-2 rounded-[10px] flex-shrink-0`} />;
  if (!artifact.picture) return <ArtifactIconTile name={artifact.name} className={className} />;
  return <VideoStill spaceId={spaceId} artifactId={artifact.id} picture={artifact.picture} fit="whole" timed={false} className={`${ROW_STILL} rounded-[10px] flex-shrink-0`} />;
}
