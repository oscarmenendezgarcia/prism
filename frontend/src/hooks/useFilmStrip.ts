import { useEffect, useState } from 'react';
import { artifactContentUrl } from '@/api/client';
import { filmStrip, type StripFrame } from '@/utils/filmStrip';
import type { Artifact } from '@/types';

/** A tall video has more of them in the same strip. */
const MOST = { wide: 12, tall: 24 };

/**
 * The frames of a video for its strip.
 * @param shape - Null while they are not wanted, or it is not known: the video itself is asked for first.
 * @returns Undefined while they are on their way, and null when there will be none.
 */
export function useFilmStrip(spaceId: string, { id, size, mime }: Artifact, shape: keyof typeof MOST | null): StripFrame[] | null | undefined {
  // The others have no index to find them with.
  const hasIndex = mime === 'video/mp4' || mime === 'video/quicktime';
  const [frames, setFrames] = useState<StripFrame[] | null>();

  useEffect(() => {
    if (!hasIndex || !shape) return undefined;
    const asked = new AbortController();
    void filmStrip(artifactContentUrl(spaceId, id), size, MOST[shape], asked.signal).then((found) => {
      if (!asked.signal.aborted) setFrames(found);
    });
    return () => asked.abort();
  }, [spaceId, id, size, hasIndex, shape]);

  return hasIndex ? frames : null;
}
