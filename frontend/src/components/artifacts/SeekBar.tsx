/**
 * How far a video has got, and the way to move along it. It moves with every frame, straight on
 * the element: as state, it would draw the whole room sixty times a second.
 */

import { useEffect, useRef } from 'react';
import { clock } from '@/utils/clock';
import type { VideoPlayer } from '@/hooks/useVideo';

export function SeekBar({ player: { video, duration, playing, second, seek }, className = '' }: { player: VideoPlayer; className?: string }) {
  const bar = useRef<HTMLInputElement>(null);

  // `second` is here for what moves it while it is paused.
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      const [el, at] = [bar.current, video.current?.currentTime ?? 0];
      if (!el) return;
      el.value = String(at);
      el.style.setProperty('--played', duration ? `${(at / duration) * 100}%` : '0%');
      if (playing) frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [video, duration, playing, second]);

  return (
    <input
      ref={bar}
      type="range"
      min={0}
      max={duration ?? 0}
      step="any"
      defaultValue={0}
      disabled={duration === null}
      onChange={(e) => {
        seek(Number(e.target.value));
        e.target.style.setProperty('--played', `${(Number(e.target.value) / Number(e.target.max)) * 100}%`);
      }}
      aria-label="Position"
      aria-valuetext={duration === null ? undefined : `${clock(second)} of ${clock(duration)}`}
      data-testid="video-seek"
      className={`seek-bar block w-full h-7 pointer-coarse:h-touch pointer-coarse:-my-2 rounded-full cursor-pointer disabled:cursor-default focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${className}`}
    />
  );
}
