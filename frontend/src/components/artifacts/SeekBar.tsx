/**
 * How far a video has got, and the way to move along it: a line, or what `picture` draws. It moves with
 * every frame, straight on the element: as state, it would draw the whole room sixty times a second.
 *
 * A finger or the mouse moves it from anywhere on it. The range is for the keyboard and for screen
 * readers: Safari on a phone only lets go of it by its thumb.
 */

import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { clock } from '@/utils/clock';
import type { VideoPlayer } from '@/hooks/useVideo';

interface SeekBarProps {
  player: VideoPlayer;
  className?: string;
  /** In place of the line. What it draws follows --played, from 0 to 1. */
  picture?: ReactNode;
  /** What goes on it, placed with `at-moment`. */
  children?: ReactNode;
}

/** The line has a thumb, whose middle never gets to the ends. Of a picture, all of it is a moment. */
const LINE = '[--thumb:15px] h-7 pointer-coarse:h-touch pointer-coarse:-my-2';
const PICTURE = '[--thumb:0px] has-focus-visible:ring-2 has-focus-visible:ring-primary has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background';

export function SeekBar({ player: { video, duration, playing, second, seek }, className = '', picture, children }: SeekBarProps) {
  const root = useRef<HTMLDivElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const dragging = useRef(false);

  const show = (at: number) => {
    if (range.current) range.current.value = String(at);
    root.current?.style.setProperty('--played', String(duration ? at / duration : 0));
  };

  // `second` is here for what moves it while it is paused.
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      show(video.current?.currentTime ?? 0);
      if (playing) frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [video, duration, playing, second]);

  const goTo = (at: number) => {
    seek(at);
    show(at);
  };
  const follow = ({ clientX, currentTarget }: PointerEvent<HTMLElement>) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    const thumb = parseFloat(getComputedStyle(currentTarget).getPropertyValue('--thumb')) || 0;
    const part = (clientX - left - thumb / 2) / (width - thumb);
    goTo(Math.min(Math.max(part, 0), 1) * duration!);
  };
  const letGo = () => { dragging.current = false; };

  return (
    <div
      ref={root}
      onPointerDown={(e) => {
        // What is on it has a use of its own.
        if (duration === null || !e.isPrimary || e.button !== 0 || (e.target as Element).closest('button')) return;
        dragging.current = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        follow(e);
      }}
      onPointerMove={(e) => { if (dragging.current && e.isPrimary) follow(e); }}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      data-testid="video-timeline"
      className={`relative touch-none select-none ${duration === null ? '' : 'cursor-pointer'} ${picture ? PICTURE : LINE} ${className}`}
    >
      {picture}
      <input
        ref={range}
        type="range"
        min={0}
        max={duration ?? 0}
        step="any"
        defaultValue={0}
        disabled={duration === null}
        onChange={(e) => goTo(Number(e.target.value))}
        aria-label="Position"
        aria-valuetext={duration === null ? undefined : `${clock(second)} of ${clock(duration)}`}
        data-testid="video-seek"
        className={`block w-full pointer-events-none focus:outline-hidden ${picture ? 'absolute inset-0 h-full opacity-0' : 'seek-bar h-full rounded-full focus-visible:ring-2 focus-visible:ring-primary'}`}
      />
      {children}
    </div>
  );
}
