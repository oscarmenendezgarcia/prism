/**
 * The wave of a sound, or of a video that has it: as the server keeps it or, when nobody gave it one
 * yet, as those an agent uploads, taken here and given to it.
 */

import { useEffect, useMemo, useState } from 'react';
import { artifactContentUrl, keepArtifactWave } from '@/api/client';
import { useCanEdit } from '@/stores/useAuthStore';
import type { ReadBytes } from '@/utils/mp4';
import { readerOf } from '@/utils/readBytes';
import { isWaveForHere, levelsOf, takeWave } from '@/utils/wave';
import type { Artifact } from '@/types';

/** What was taken since Prism was opened, null for what has none: all of the sound is not read again for it. */
const taken = new Map<string, number[] | null>();

/**
 * @param when - 'soon' keeps its room: it is to be shown, and something else is asked for first.
 * @returns Its levels; undefined while they are on their way, and null when there will be none.
 */
export function useWave(spaceId: string, { id, size, mime, wave }: Artifact, when: 'now' | 'soon' | 'never'): number[] | null | undefined {
  const canEdit = useCanEdit();
  const [here, setHere] = useState<number[] | null>();
  const kept = wave?.levels;
  const keptLevels = useMemo(() => kept && levelsOf(kept), [kept]);
  const known = keptLevels || (isWaveForHere(size, mime) ? (taken.has(id) ? taken.get(id) : here) : null);
  const takesIt = when === 'now' && known === undefined;

  useEffect(() => {
    if (!takesIt) return undefined;
    const asked = new AbortController();
    const read = readerOf(artifactContentUrl(spaceId, id), asked.signal);
    let wasCut = false;
    const reading: ReadBytes = (from, to) => read(from, to).catch((error: unknown) => { wasCut = true; throw error; });
    void takeWave(reading, size, mime).then((found) => {
      if (asked.signal.aborted) return;
      const levels = found && [...found.levels];
      // One that did not come may come the next time.
      if (!wasCut) taken.set(id, levels);
      setHere(levels);
      // Refused, whoever opens it next tries again.
      if (found && canEdit) keepArtifactWave(spaceId, id, found).catch(() => {});
    });
    return () => asked.abort();
  }, [takesIt, spaceId, id, size, mime, canEdit]);

  return when === 'never' ? null : known;
}
