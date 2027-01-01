/**
 * What a <video>, or an <audio>, is doing, for controls of our own: read again from the element on each of its
 * events, so that what moves it from outside (a headset, the full screen of an iPhone) shows too.
 */

import { useEffect, useRef, useState, type RefObject } from 'react';
import { useDebounce } from '@/hooks/useDebounce';
import { useLocalStorage } from '@/hooks/useLocalStorage';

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
  /** From 0 to 1; 0 while it is muted. */
  volume: number;
}

const EVENTS = [
  'onLoadedMetadata', 'onDurationChange', 'onTimeUpdate', 'onSeeked', 'onVolumeChange', 'onPlay', 'onPlaying', 'onWaiting', 'onPause', 'onEnded',
] as const;

const START: Omit<VideoState, 'volume'> = { width: 0, height: 0, duration: null, second: 0, playing: false, stalled: false };

/** Still for this long, a volume is the one chosen, and not one on the way to another. */
const SETTLED_MS = 500;

/** What it was last left at, here or on another one: never 0, which is to mute it. */
function useKeptVolume(): [number, (volume: number) => void] {
  const [kept, keep] = useLocalStorage('prism-volume', 1);
  return [kept > 0 && kept <= 1 ? kept : 1, keep];
}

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
    volume: video.muted ? 0 : video.volume,
  };
}

export interface VideoPlayer extends VideoState {
  video: RefObject<HTMLVideoElement | null>;
  /** For the <video>. */
  events: Record<(typeof EVENTS)[number] | 'onLoadStart', () => void>;
  toggle: () => void;
  /** For when it cannot go on: it is known at once, and not from an event of a <video> that is about to go. */
  stop: () => void;
  seek: (to: number) => void;
  toggleSound: () => void;
  setVolume: (to: number) => void;
}

export function useVideo(): VideoPlayer {
  const video = useRef<HTMLVideoElement>(null);
  const [keptVolume, keepVolume] = useKeptVolume();
  const [state, setState] = useState<VideoState>({ ...START, volume: keptVolume });
  const { volume } = state;
  const settled = useDebounce(volume, SETTLED_MS);
  useEffect(() => { if (settled > 0) keepVolume(settled); }, [settled, keepVolume]);

  const read = () => {
    if (!video.current) return;
    const next = stateOf(video.current);
    setState((now) => ((Object.keys(next) as Array<keyof VideoState>).every((key) => next[key] === now[key]) ? now : next));
  };

  return {
    ...state,
    video,
    events: {
      ...(Object.fromEntries(EVENTS.map((name) => [name, read])) as VideoPlayer['events']),
      // Before anything is heard or read of it.
      onLoadStart: () => {
        if (video.current) video.current.volume = keptVolume;
      },
    },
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
    toggleSound: () => {
      const el = video.current;
      if (!el) return;
      el.muted = volume > 0;
      // Something else may have left it at 0.
      if (el.volume === 0) el.volume = keptVolume;
    },
    setVolume: (to) => {
      const el = video.current;
      if (!el) return;
      // At 0 it is muted, and its volume is the one to come back to.
      el.muted = to === 0;
      el.volume = to || keptVolume;
      // At once: the event comes later, and until then the slider would go back.
      read();
    },
  };
}
