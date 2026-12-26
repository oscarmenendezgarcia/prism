/**
 * Frames from all along a video that is on the server, small, to move along it by what it shows.
 */

import { openUnseen, draw, next } from '@/utils/videoFrame';
import { FRAME_SECONDS, keyFrames } from '@/utils/keyframes';
import { readerOf } from '@/utils/readBytes';

export interface StripFrame {
  /** In seconds, in its video. */
  time: number;
  picture: HTMLCanvasElement;
}

/** Of a frame: twice the strip, for a dense screen. */
const HEIGHT = 112;
/** A slow phone still has the rest of the page meanwhile. */
const PATIENCE_MS = 20_000;
/** WebKit, while it opens the video itself, fails now and then to open their clip, and opens the same one at the next try. */
const TRIES = 3;

/** Draws them from the clip that keyFrames gives, where each is a second. */
const framesAt = (times: number[]) => async (video: HTMLVideoElement): Promise<StripFrame[]> => {
  await next(video, 'loadedmetadata');
  const width = Math.max(1, Math.round((HEIGHT * video.videoWidth) / video.videoHeight));
  const frames: StripFrame[] = [];
  for (const [i, time] of times.entries()) {
    const there = next(video, 'seeked');
    video.currentTime = (i + 0.5) * FRAME_SECONDS;
    await there;
    frames.push({ time, picture: draw(video, width, HEIGHT).canvas });
  }
  return frames;
};

/**
 * @param most - How many, at most.
 * @returns In order; null for a video that they cannot be read from.
 */
export async function filmStrip(url: string, size: number, most: number, signal: AbortSignal): Promise<StripFrame[] | null> {
  try {
    const found = await keyFrames(readerOf(url, signal), size, most);
    if (!found) return null;
    const until = performance.now() + PATIENCE_MS;
    let frames: StripFrame[] | null = null;
    for (let tries = 0; !frames && tries < TRIES && performance.now() < until && !signal.aborted; tries += 1) {
      frames = await openUnseen(found.clip, framesAt(found.times), until - performance.now());
    }
    return frames;
  } catch {
    return null;
  }
}
