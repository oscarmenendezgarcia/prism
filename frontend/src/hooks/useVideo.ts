/**
 * What a <video>, or an <audio>, is doing, for controls of our own: read again from the element on each of its
 * events, so that what moves it from outside (a headset, the full screen of an iPhone) shows too.
 */

import { useRef, useState, type RefObject } from 'react';

interface VideoState {
  /** Of its picture; 0 until it is known. */
  width: number;
  height: number;
  /** In seconds; null until it is known, and for a recording that does not say it. */
  duration: number | null;
  /** The whole second it is at. */
  second: number;
  playing: boolean;
  /** Playing, but waiting for what comes next. */
  stalled: boolean;
  muted: boolean;
}

const EVENTS = [
  'onLoadedMetadata', 'onDurationChange', 'onTimeUpdate', 'onSeeked', 'onVolumeChange', 'onPlay', 'onPlaying', 'onWaiting', 'onPause', 'onEnded',
] as const;

const START: VideoState = { width: 0, height: 0, duration: null, second: 0, playing: false, stalled: false, muted: false };

function stateOf(video: HTMLVideoElement): VideoState {
  const playing = !video.paused && !video.ended;
  return {
    // A sound has none.
    width: video.videoWidth || 0,
    height: video.videoHeight || 0,
    duration: Number.isFinite(video.duration) ? video.duration : null,
    second: Math.floor(video.currentTime),
    playing,
    stalled: playing && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA,
    muted: video.muted,
  };
}

export interface VideoPlayer extends VideoState {
  video: RefObject<HTMLVideoElement | null>;
  /** For the <video>. */
  events: Record<(typeof EVENTS)[number], () => void>;
  toggle: () => void;
  /** For when it cannot go on: it is known at once, and not from an event of a <video> that is about to go. */
  stop: () => void;
  seek: (to: number) => void;
}

export function useVideo(): VideoPlayer {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState(START);

  const read = () => {
    if (!video.current) return;
    const next = stateOf(video.current);
    setState((now) => ((Object.keys(next) as Array<keyof VideoState>).every((key) => next[key] === now[key]) ? now : next));
  };

  return {
    ...state,
    video,
    events: Object.fromEntries(EVENTS.map((name) => [name, read])) as VideoPlayer['events'],
    toggle: () => {
      const el = video.current;
      if (!el) return;
      // Refused, or paused before it began: it stays paused, and the button goes on saying so.
      if (el.paused || el.ended) el.play().catch(() => {});
      else el.pause();
    },
    stop: () => {
      video.current?.pause();
      read();
    },
    seek: (to) => {
      const el = video.current;
      if (el && Number.isFinite(el.duration)) el.currentTime = Math.min(Math.max(to, 0), el.duration);
    },
  };
}
