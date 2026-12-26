/**
 * The wave of a sound, or of a video that has it: as the server keeps it or, when nobody gave it one
 * yet, as those an agent uploads, taken here and given to it.
 */

import { useEffect, useMemo, useState } from 'react';
import { artifactContentUrl, keepArtifactWave } from '@/api/client';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useCanEdit } from '@/stores/useAuthStore';
import { readerOf } from '@/utils/readBytes';
import { levelsOf, takeWave } from '@/utils/wave';
import type { Artifact } from '@/types';

/** To take it, all of the sound is read. A phone, perhaps far from home, does not do it for more: an hour of MP3 is 57 MB. */
const PHONE_MAX_BYTES = 64 * 1024 * 1024;

/**
 * @param wanted - Whether it is to be shown.
 * @returns Its levels; undefined while they are on their way, and null when there will be none.
 */
export function useWave(spaceId: string, { id, size, mime, wave }: Artifact, wanted: boolean): number[] | null | undefined {
  const canEdit = useCanEdit();
  const isPhone = useMediaQuery('(pointer: coarse)');
  const [taken, setTaken] = useState<number[] | null>();
  const kept = wave?.levels;
  const keptLevels = useMemo(() => kept && levelsOf(kept), [kept]);
  const isTooMuch = isPhone && size > PHONE_MAX_BYTES;
  const takesIt = wanted && !kept && taken === undefined && !isTooMuch;

  useEffect(() => {
    if (!takesIt) return undefined;
    const asked = new AbortController();
    void takeWave(readerOf(artifactContentUrl(spaceId, id), asked.signal), size, mime).then((found) => {
      if (asked.signal.aborted) return;
      setTaken(found && [...found.levels]);
      // Refused, whoever opens it next tries again.
      if (found && canEdit) keepArtifactWave(spaceId, id, found).catch(() => {});
    });
    return () => asked.abort();
  }, [takesIt, spaceId, id, size, mime, canEdit]);

  if (!wanted) return null;
  return keptLevels || (isTooMuch ? null : taken);
}
