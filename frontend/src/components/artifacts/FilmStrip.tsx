/**
 * The way to move along a video by what it shows: its frames, one after another, what has been watched
 * in full light and a mark at each note. A video whose frames cannot be read has the line instead.
 */

import { useEffect, useRef, type RefObject } from 'react';
import { NoteMarks } from '@/components/artifacts/NoteMarks';
import { SeekBar } from '@/components/artifacts/SeekBar';
import { PlayedWave } from '@/components/artifacts/Wave';
import type { VideoPlayer } from '@/hooks/useVideo';
import type { StripFrame } from '@/utils/filmStrip';
import type { MarkedNote } from '@/utils/reviewNotes';

/** Fills a canvas, as wide as it is on screen, with as many frames as fit, each the last one before its moment. */
function drawStrip(canvas: HTMLCanvasElement, frames: StripFrame[], duration: number) {
  const { clientWidth, clientHeight } = canvas;
  const pen = canvas.getContext('2d');
  if (!pen || !clientWidth || !clientHeight) return;
  canvas.width = Math.round(clientWidth * window.devicePixelRatio);
  canvas.height = Math.round(clientHeight * window.devicePixelRatio);
  const { width, height } = frames[0].picture;
  const cells = Math.max(1, Math.round(canvas.width / (canvas.height * (width / height))));
  const cell = canvas.width / cells;
  // All of its height and the middle of its width, or the other way round.
  const scale = Math.max(cell / width, canvas.height / height);
  const [w, h] = [cell / scale, canvas.height / scale];
  for (let i = 0; i < cells; i += 1) {
    const moment = ((i + 0.5) / cells) * duration;
    const { picture } = frames.filter(({ time }) => time <= moment).at(-1) ?? frames[0];
    pen.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h, i * cell, 0, cell, canvas.height);
  }
}

function useDrawn(frames: StripFrame[] | null | undefined, duration: number | null): RefObject<HTMLCanvasElement | null> {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el || !frames?.length || !duration) return undefined;
    const drawn = new ResizeObserver(() => drawStrip(el, frames, duration));
    drawn.observe(el);
    return () => drawn.disconnect();
  }, [frames, duration]);
  return canvas;
}

interface FilmStripProps {
  /** As useFilmStrip gives them. */
  frames: StripFrame[] | null | undefined;
  player: VideoPlayer;
  notes: MarkedNote[];
  onNote: (note: MarkedNote) => void;
  /** Of its sound, as useWave gives them: a thin wave under the frames. */
  levels?: number[] | null;
  /** Whether there is, or may be, such a wave: its room is there before it. */
  hasWaveRoom?: boolean;
  className?: string;
}

export function FilmStrip({ frames, player, notes, onNote, levels, hasWaveRoom = false, className = '' }: FilmStripProps) {
  const canvas = useDrawn(frames, player.duration);
  const hasPicture = frames !== null;

  const picture = hasPicture ? (
    <span aria-hidden="true" className="absolute inset-0">
      {hasWaveRoom && levels !== null && <span data-testid="film-wave" className="absolute inset-x-0 bottom-0 h-6"><PlayedWave levels={levels} gap={1.5} /></span>}
      <span className={`absolute inset-x-0 top-0 ${hasWaveRoom ? 'bottom-[30px]' : 'bottom-0'} rounded-[10px] overflow-hidden bg-surface-variant`}>
        <canvas ref={canvas} data-testid="film-strip" className={`absolute inset-0 w-full h-full transition-opacity duration-slow ease-default ${frames ? '' : 'opacity-0'}`} />
        <span className="absolute inset-y-0 right-0 left-[calc(var(--played)*100%)] bg-background/50" />
      </span>
      <span className="absolute -inset-y-1 left-[calc(var(--played)*100%)] w-[3px] -translate-x-1/2 rounded-full bg-text-primary ring-[1.5px] ring-background" />
    </span>
  ) : undefined;

  return (
    <SeekBar player={player} picture={picture} className={`${hasPicture ? `${hasWaveRoom ? 'h-[74px] lg:h-[86px]' : 'h-11 lg:h-14'} rounded-[10px]` : ''} ${className}`}>
      <NoteMarks notes={notes} player={player} onNote={onNote} height={hasPicture ? '-top-[11px]' : '-top-2'} />
    </SeekBar>
  );
}
