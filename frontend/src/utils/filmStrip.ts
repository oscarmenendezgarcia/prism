/**
 * Frames from all along a video that is on the server, small, to move along it by what it shows.
 */

import { openUnseen, draw, next } from '@/utils/videoFrame';
import { FRAME_SECONDS, keyFrames, type ReadBytes } from '@/utils/keyframes';

export interface StripFrame {
  /** In seconds, in its video. */
  time: number;
  picture: HTMLCanvasElement;
}

/** Of a frame: twice the strip, for a dense screen. */
const HEIGHT = 112;
/** A slow phone still has the rest of the page meanwhile. */
const PATIENCE_MS = 20_000;

/** Some bytes of a file on the server; all of it is not what was asked for. */
const readerOf = (url: string, signal: AbortSignal): ReadBytes => async (from, to) => {
  const res = await fetch(url, { headers: { Range: `bytes=${from}-${to - 1}` }, signal });
  if (res.status !== 206) {
    await res.body?.cancel();
    throw new Error(`Asked for a part of a video, and got ${res.status}`);
  }
  return res.arrayBuffer();
};

/**
 * @param most - How many, at most.
 * @returns In order; null for a video that they cannot be read from.
 */
export async function filmStrip(url: string, size: number, most: number, signal: AbortSignal): Promise<StripFrame[] | null> {
  try {
    const found = await keyFrames(readerOf(url, signal), size, most);
    if (!found) return null;
    return await openUnseen(found.clip, async (video) => {
      await next(video, 'loadedmetadata');
      const width = Math.max(1, Math.round((HEIGHT * video.videoWidth) / video.videoHeight));
      const frames: StripFrame[] = [];
      for (const [i, time] of found.times.entries()) {
        const there = next(video, 'seeked');
        video.currentTime = (i + 0.5) * FRAME_SECONDS;
        await there;
        frames.push({ time, picture: draw(video, width, HEIGHT).canvas });
      }
      return frames;
    }, PATIENCE_MS);
  } catch {
    return null;
  }
}
