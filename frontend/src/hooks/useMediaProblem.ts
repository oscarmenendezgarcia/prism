/**
 * What happens when a <video>, or an <audio>, does not go on: one that did not open is tried again by itself,
 * and what is left after that is said, with why, until whoever watches asks for it again.
 */

import { useRef, useState, type RefObject } from 'react';
import { hasArtifactContent } from '@/api/client';

/** This browser cannot play it, or it did not come. */
export type MediaProblem = 'unplayable' | 'failed';

/** A browser refuses a good file now and then, while it opens another one, and opens it at the next try. */
const RETRIES = 2;

/** Why it stopped. A browser says the same of what it cannot play and of what never came: the server knows. */
async function problemOf(spaceId: string, id: string, wasCut: boolean): Promise<MediaProblem> {
  return !wasCut && await hasArtifactContent(spaceId, id) ? 'unplayable' : 'failed';
}

/**
 * @param stop - Of its player: it is known at once that it does not play.
 * @param page - What takes the focus when it is asked for again: the button goes with what it said.
 */
export function useMediaProblem(spaceId: string, id: string, stop: () => void, page: RefObject<HTMLElement | null>) {
  const [problem, setProblem] = useState<MediaProblem | null>(null);
  /** Where it was cut: asked for again, it goes on from there. */
  const [from, setFrom] = useState(0);
  const retries = useRef(0);

  return {
    problem,
    from,
    /** For its error, and for a video that opens with no picture. */
    onFail: async (el: HTMLMediaElement) => {
      const { error, currentTime } = el;
      stop();
      // One that was being watched is not taken back to its start.
      const didNotOpen = !error || (error.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED && currentTime === 0);
      if (didNotOpen && retries.current < RETRIES) {
        retries.current += 1;
        el.load();
        return;
      }
      const found = await problemOf(spaceId, id, error?.code === MediaError.MEDIA_ERR_NETWORK);
      // One that did not open again is at 0, and not where it was.
      if (currentTime > 0) setFrom(currentTime);
      setProblem(found);
    },
    onRetry: () => {
      retries.current = 0;
      page.current?.focus();
      setProblem(null);
    },
  };
}

export type MediaOpening = ReturnType<typeof useMediaProblem>;
