/**
 * A video over the whole screen. Under a finger it is the one of the system where there is one: on
 * an iPhone Safari's own, the only one it has, with AirPlay and the controls people know. With a
 * mouse, `stage`: the video with our controls.
 */

import { useEffect, useState, type RefObject } from 'react';
import { isTouch } from '@/utils/platform';
import { useClosesOnBack } from './useClosesOnBack';

type SafariVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

export interface Fullscreen {
  fullscreen: boolean;
  toggleFullscreen: () => void;
}

export function useFullscreen(video: RefObject<HTMLVideoElement | null>, stage: RefObject<HTMLElement | null>): Fullscreen {
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement !== null && document.fullscreenElement === stage.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [stage]);

  const leave = () => { document.exitFullscreen().catch(() => {}); };
  useClosesOnBack(fullscreen, leave);

  const toggleFullscreen = () => {
    const el = video.current as SafariVideo | null;
    // Refused, it stays as it is.
    if (fullscreen) leave();
    else if (el?.webkitEnterFullscreen && (isTouch() || !stage.current?.requestFullscreen)) el.webkitEnterFullscreen();
    else stage.current?.requestFullscreen?.().catch(() => {});
  };

  return { fullscreen, toggleFullscreen };
}
