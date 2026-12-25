/** The light a video throws on the walls while it plays: a few pixels of it, which who draws them blurs. */

import { useEffect, useRef, type RefObject } from 'react';

/** How often it changes, which is slower than the video. */
const GLOW_MS = 160;

export function useGlow(video: RefObject<HTMLVideoElement | null>, on: boolean): RefObject<HTMLCanvasElement | null> {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!on) return undefined;
    const paint = () => {
      const [from, to] = [video.current, canvas.current];
      if (from && to) to.getContext('2d')?.drawImage(from, 0, 0, to.width, to.height);
    };
    paint();
    const timer = window.setInterval(paint, GLOW_MS);
    return () => window.clearInterval(timer);
  }, [on, video]);

  return canvas;
}
