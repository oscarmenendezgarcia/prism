import { useEffect, useState } from 'react';
import { getTaskForPanel } from '@/api/client';
import { readNotes, type SentNotes } from '@/utils/reviewNotes';
import type { ArtifactDetail } from '@/types';

const NONE: SentNotes[] = [];

/**
 * What was asked for in the versions before this one, the last first, read from the comments of its issue.
 * @param on - Whether someone wants them.
 */
export function useEarlierNotes({ spaceId, producer, version, versions }: ArtifactDetail, on: boolean): SentNotes[] {
  const [sent, setSent] = useState(NONE);
  const taskId = on && version > 1 ? producer?.id : undefined;

  useEffect(() => {
    if (!taskId) return undefined;
    let gone = false;
    getTaskForPanel(spaceId, taskId).then((fresh) => {
      if (!gone) setSent((fresh?.data.comments ?? []).flatMap(({ text }) => readNotes(text)));
      // Without them, the review goes on.
    }, () => {});
    return () => { gone = true; };
  }, [spaceId, taskId]);

  if (!taskId) return NONE;
  const isOfThis = (of: SentNotes) => of.version < version && versions.some((v) => v.version === of.version && v.name === of.name);
  return sent.filter(isOfThis).sort((a, b) => b.version - a.version);
}
