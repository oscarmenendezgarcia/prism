/** The controls of a video: on it, where it has the room to itself, or below it, also with its frames to take notes on it. */

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { SeekBar } from '@/components/artifacts/SeekBar';
import { BAR_BUTTON, BAR_BUTTON_IDLE, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';
import { SteadyDigits, SteadyTime } from '@/components/shared/SteadyDigits';
import type { Fullscreen } from '@/hooks/useFullscreen';
import type { VideoPlayer } from '@/hooks/useVideo';
import { clock } from '@/utils/clock';

interface VideoControlsProps {
  player: VideoPlayer;
  screen: Fullscreen;
  /** Out of sight, a finger on the bar would move the video: it goes through, to what brings them back. */
  idle: boolean;
}

interface NoteControlsProps extends Omit<VideoControlsProps, 'idle'> {
  /** The way to move along it. */
  strip: ReactNode;
  /** The button to write a note. */
  note: ReactNode;
}

const TIME = 'text-[13px] font-semibold';

export function Control({ icon, label, onClick, disabled }: { icon: string; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={`${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_IDLE} disabled:opacity-40`}>
      <span className={BAR_ICON} aria-hidden="true">{icon}</span>
    </button>
  );
}

const playControl = ({ playing }: VideoPlayer) => (playing ? { icon: 'pause', label: 'Pause' } : { icon: 'play_arrow', label: 'Play' });

/**
 * Only with a mouse: a phone and a tablet have buttons for it, and on an iPhone a page cannot change it.
 * It takes what its row leaves, and goes when that is too little to hit.
 */
function Volume({ player: { volume, setVolume, keepVolume } }: { player: VideoPlayer }) {
  const range = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => range.current?.style.setProperty('--played', String(volume)), [volume]);
  return (
    <div className="hidden pointer-fine:block @container w-22 min-w-0">
      <div className="hidden @min-[56px]:block pl-2">
        <input
          ref={range}
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          onPointerUp={keepVolume}
          onKeyUp={keepVolume}
          aria-label="Volume"
          aria-valuetext={`${Math.round(volume * 100)}%`}
          className="seek-bar [--thumb:13px] block w-full h-control rounded-full cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
        />
      </div>
    </div>
  );
}

function soundIcon(volume: number) {
  if (volume === 0) return 'volume_off';
  return volume < 0.5 ? 'volume_down' : 'volume_up';
}

export function Sound({ player }: { player: VideoPlayer }) {
  const { volume, toggleSound } = player;
  return (
    <div className="flex items-center min-w-control">
      <Control icon={soundIcon(volume)} label={volume === 0 ? 'Unmute' : 'Mute'} onClick={toggleSound} />
      <Volume player={player} />
    </div>
  );
}

function Screen({ player: { width }, screen: { fullscreen, toggleFullscreen } }: Pick<VideoControlsProps, 'player' | 'screen'>) {
  return <Control icon={fullscreen ? 'fullscreen_exit' : 'fullscreen'} label={fullscreen ? 'Exit full screen' : 'Full screen'} onClick={toggleFullscreen} disabled={!width} />;
}

/** The large one, where there is no picture to press. */
export function PlayButton({ player, size, icon: iconSize }: { player: VideoPlayer; size: string; icon: string }) {
  const { icon, label } = playControl(player);
  return (
    <button type="button" onClick={player.toggle} aria-label={label} title={label} className={`grid place-items-center ${size} flex-shrink-0 rounded-full bg-text-primary text-background press focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background`}>
      <span className={`material-symbols-outlined icon-filled ${iconSize} leading-none`} aria-hidden="true">{icon}</span>
    </button>
  );
}

const Bar = ({ player, idle }: Omit<VideoControlsProps, 'screen'>) => <SeekBar player={player} className={idle ? 'pointer-events-none' : ''} />;

const Time = ({ player: { second, duration } }: { player: VideoPlayer }) => (
  <span className={`whitespace-nowrap ${TIME}`}>
    <SteadyTime second={second} duration={duration} />
    {/* Beside the button to write a note, the narrowest phone has no room for it. */}
    {duration !== null && <span className="max-[359px]:hidden"> / <SteadyDigits>{clock(duration)}</SteadyDigits></span>}
  </span>
);

interface ControlsOnVideoProps extends VideoControlsProps, Partial<Pick<NoteControlsProps, 'strip' | 'note'>> {
  /** The button that shows the notes, with no bar at the top to have it. */
  notes?: ReactNode;
  /** Where a note is written, when it is here. */
  field?: ReactNode;
}

export function ControlsOnVideo({ player, screen, idle, strip, note, notes, field }: ControlsOnVideoProps) {
  return (
    <>
      {field && <div className="self-center w-full max-w-[560px] mb-3">{field}</div>}
      {strip ?? <Bar player={player} idle={idle} />}
      <div className="flex items-center gap-2">
        <Control {...playControl(player)} onClick={player.toggle} />
        <Time player={player} />
        {notes}
        <span className="flex-1" />
        {note}
        <Sound player={player} />
        <Screen player={player} screen={screen} />
      </div>
    </>
  );
}

/** Under the video, on a computer: all in a row. */
export function NoteControlsWide({ player, screen, strip, note }: NoteControlsProps) {
  return (
    <div className="flex items-center gap-2 px-6 pt-5 pb-4 flex-shrink-0">
      <Control {...playControl(player)} onClick={player.toggle} />
      <div className="flex-1 min-w-0 mr-2">{strip}</div>
      <Time player={player} />
      <Sound player={player} />
      <Screen player={player} screen={screen} />
      {note}
    </div>
  );
}

/** Under the video, on a phone: its frames across it, and the buttons below, which leave their room to the keyboard. */
export function NoteControlsNarrow({ player, screen, strip, note, writing }: NoteControlsProps & { writing: boolean }) {
  return (
    <div className={`flex flex-col gap-1.5 px-4 pt-4 flex-shrink-0 ${writing ? 'pb-4' : ''}`}>
      {strip}
      <div className={`${writing ? 'hidden' : 'flex'} items-center gap-2 h-touch`}>
        <Control {...playControl(player)} onClick={player.toggle} />
        <Time player={player} />
        <span className="flex-1" />
        <Sound player={player} />
        <Screen player={player} screen={screen} />
        {note}
      </div>
    </div>
  );
}

export function ControlsBelow({ player, screen, idle }: VideoControlsProps) {
  return (
    <>
      <div>
        <Bar player={player} idle={idle} />
        <div className={`flex justify-between ${TIME}`}><span><SteadyDigits>{clock(player.second)}</SteadyDigits></span><span>{player.duration !== null && <SteadyDigits>{clock(player.duration)}</SteadyDigits>}</span></div>
      </div>
      <div className="flex items-center">
        <div className="flex-1 min-w-0"><Sound player={player} /></div>
        <PlayButton player={player} size="size-16" icon="text-[34px]" />
        <div className="flex-1 flex justify-end"><Screen player={player} screen={screen} /></div>
      </div>
    </>
  );
}

/** What gets out of the way while the video plays and nobody touches anything. */
export function Hides({ idle, as: Tag = 'div', className = '', ...rest }: { idle: boolean; as?: 'div' | 'header'; className?: string; children?: ReactNode; role?: string }) {
  return <Tag data-hides className={`${className} transition-opacity duration-slow ease-default ${idle ? 'opacity-0' : ''}`} {...rest} />;
}
