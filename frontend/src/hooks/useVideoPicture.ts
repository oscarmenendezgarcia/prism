/**
 * A video that has no picture yet, as those an agent uploads, gets one from whoever watches it: the
 * first good frame that goes by, without asking for more of the video than they do.
 */

import { useEffect, type RefObject } from 'react';
import { keepArtifactPicture } from '@/api/client';
import { useCanEdit } from '@/stores/useAuthStore';
import { frameOf } from '@/utils/videoFrame';
import type { Artifact } from '@/types';

/** When there is another frame to look at. */
const NEW_FRAME = ['loadeddata', 'seeked', 'timeupdate'];

/** @param watchable - Whether the <video> is there. */
export function useVideoPicture(spaceId: string, { id, picture }: Artifact, video: RefObject<HTMLVideoElement | null>, watchable: boolean) {
  const canEdit = useCanEdit();
  const wanted = canEdit && !picture && watchable;

  useEffect(() => {
    const el = video.current;
    if (!wanted || !el) return undefined;
    let looking = false;
    const stop = () => NEW_FRAME.forEach((event) => el.removeEventListener(event, look));
    async function look() {
      if (looking || !el) return;
      looking = true;
      const frame = await frameOf(el).catch(() => null);
      looking = false;
      if (!frame) return;
      // Tried once: if it is refused, the icon stays, and whoever opens it next tries again.
      stop();
      await keepArtifactPicture(spaceId, id, frame).catch(() => {});
    }
    NEW_FRAME.forEach((event) => el.addEventListener(event, look));
    return stop;
  }, [spaceId, id, video, wanted]);
}
