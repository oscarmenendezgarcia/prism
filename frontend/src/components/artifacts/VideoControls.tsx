/** The controls of a video: on it, where it has the room to itself, or below it. */

import type { ReactNode } from 'react';
import { SeekBar } from '@/components/artifacts/SeekBar';
import { BAR_BUTTON, BAR_BUTTON_IDLE, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';
import type { Fullscreen } from '@/hooks/useFullscreen';
import type { VideoPlayer } from '@/hooks/useVideo';
import { clock } from '@/utils/clock';

interface VideoControlsProps {
  player: VideoPlayer;
  screen: Fullscreen;
  /** Out of sight, a finger on the bar would move the video: it goes through, to what brings them back. */
  idle: boolean;
}

const TIME = 'text-[13px] font-semibold tabular-nums';

function Control({ icon, label, onClick, disabled }: { icon: string; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={`${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_IDLE} disabled:opacity-40`}>
      <span className={BAR_ICON} aria-hidden="true">{icon}</span>
    </button>
  );
}

const playControl = ({ playing }: VideoPlayer) => (playing ? { icon: 'pause', label: 'Pause' } : { icon: 'play_arrow', label: 'Play' });

function Sound({ player: { video, muted } }: { player: VideoPlayer }) {
  const toggle = () => { if (video.current) video.current.muted = !muted; };
  return <Control icon={muted ? 'volume_off' : 'volume_up'} label={muted ? 'Unmute' : 'Mute'} onClick={toggle} />;
}

function Screen({ player: { width }, screen: { fullscreen, toggleFullscreen } }: Omit<VideoControlsProps, 'idle'>) {
  return <Control icon={fullscreen ? 'fullscreen_exit' : 'fullscreen'} label={fullscreen ? 'Exit full screen' : 'Full screen'} onClick={toggleFullscreen} disabled={!width} />;
}

const Bar = ({ player, idle }: Omit<VideoControlsProps, 'screen'>) => <SeekBar player={player} className={idle ? 'pointer-events-none' : ''} />;

export function ControlsOnVideo({ player, screen, idle }: VideoControlsProps) {
  return (
    <>
      <Bar player={player} idle={idle} />
      <div className="flex items-center gap-2">
        <Control {...playControl(player)} onClick={player.toggle} />
        <span className={TIME}>{clock(player.second)}{player.duration !== null && ` / ${clock(player.duration)}`}</span>
        <span className="flex-1" />
        <Sound player={player} />
        <Screen player={player} screen={screen} />
      </div>
    </>
  );
}

export function ControlsBelow({ player, screen, idle }: VideoControlsProps) {
  const { icon, label } = playControl(player);
  return (
    <>
      <div>
        <Bar player={player} idle={idle} />
        <div className={`flex justify-between ${TIME}`}><span>{clock(player.second)}</span><span>{player.duration !== null && clock(player.duration)}</span></div>
      </div>
      <div className="flex items-center justify-between">
        <Sound player={player} />
        <button type="button" onClick={player.toggle} aria-label={label} className="grid place-items-center size-16 rounded-full bg-text-primary text-background press focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background">
          <span className="material-symbols-outlined icon-filled text-[34px] leading-none" aria-hidden="true">{icon}</span>
        </button>
        <Screen player={player} screen={screen} />
      </div>
    </>
  );
}

/** What gets out of the way while the video plays and nobody touches anything. */
export function Hides({ idle, as: Tag = 'div', className = '', ...rest }: { idle: boolean; as?: 'div' | 'header'; className?: string; children?: ReactNode; role?: string }) {
  return <Tag data-hides className={`${className} transition-opacity duration-slow ease-default ${idle ? 'opacity-0' : ''}`} {...rest} />;
}
