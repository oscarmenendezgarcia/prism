/**
 * The subtitles of a video: the .vtt with its name that the same issue made. They are on from the
 * start. The browser draws them, so that they are also in the full screen of an iPhone, which is
 * Safari's own; there it has its own button for them, and what it says is what holds.
 */

import { useEffect, useState, type Ref } from 'react';
import type { ArtifactDetail } from '@/types';
import { subtitlesOf } from '@/utils/artifacts';

export interface Subtitles {
  /** The artifact they are. */
  id: string;
  shown: boolean;
  toggle: () => void;
  /** For the <track>. */
  track: Ref<HTMLTrackElement>;
}

/** @returns null when it has none. */
export function useSubtitles({ name, producer }: ArtifactDetail): Subtitles | null {
  const [element, setElement] = useState<HTMLTrackElement | null>(null);
  const [shown, setShown] = useState(true);

  useEffect(() => {
    if (!element) return undefined;
    const { track } = element;
    const { textTracks } = element.parentElement as HTMLVideoElement;
    track.mode = shown ? 'showing' : 'hidden';
    const onChange = () => setShown(track.mode === 'showing');
    textTracks.addEventListener('change', onChange);
    return () => textTracks.removeEventListener('change', onChange);
  }, [element, shown]);

  const file = subtitlesOf(name, producer?.results ?? []);
  return file ? { id: file.id, shown, toggle: () => setShown(!shown), track: setElement } : null;
}
