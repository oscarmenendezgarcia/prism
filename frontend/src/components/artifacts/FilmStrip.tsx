/**
 * The way to move along a video by what it shows: its frames, one after another, what has been watched
 * in full light and a mark at each note. A video whose frames cannot be read has the line instead.
 */

import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { SeekBar } from '@/components/artifacts/SeekBar';
import type { VideoPlayer } from '@/hooks/useVideo';
import { clock } from '@/utils/clock';
import type { StripFrame } from '@/utils/filmStrip';
import { isAt, type VideoNote } from '@/utils/reviewNotes';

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
  notes: VideoNote[];
  onNote: (note: VideoNote) => void;
  className?: string;
}

/** For the eye and the finger. The list of the notes has the same, with its words. */
function Mark({ note, duration, lit, onPress, height }: { note: VideoNote; duration: number; lit: boolean; onPress: () => void; height: string }) {
  return (
    <span
      style={{ '--at': note.second / duration } as CSSProperties} // lint-ok: where it is depends on the note
      className={`at-moment grid ${height}`}
    >
      <button type="button" tabIndex={-1} aria-hidden="true" title={`${clock(note.second)} ${note.text}`} onClick={onPress} data-testid="note-mark" className="pointer-coarse:touch-hit press">
        <span className={`block size-4 -rotate-45 rounded-full rounded-bl-[3px] bg-primary ring-2 ring-background transition-[scale] duration-base ease-out ${lit ? 'scale-[1.35]' : ''}`} />
      </button>
    </span>
  );
}

export function FilmStrip({ frames, player, notes, onNote, className = '' }: FilmStripProps) {
  const { duration, second } = player;
  const canvas = useDrawn(frames, duration);
  const hasPicture = frames !== null;

  const picture = hasPicture ? (
    <span aria-hidden="true" className="absolute inset-0">
      <span className="absolute inset-0 rounded-[10px] overflow-hidden bg-surface-variant">
        <canvas ref={canvas} data-testid="film-strip" className={`absolute inset-0 w-full h-full transition-opacity duration-slow ease-default ${frames ? '' : 'opacity-0'}`} />
        <span className="absolute inset-y-0 right-0 left-[calc(var(--played)*100%)] bg-background/50" />
      </span>
      <span className="absolute -inset-y-1 left-[calc(var(--played)*100%)] w-[3px] -translate-x-1/2 rounded-full bg-text-primary ring-[1.5px] ring-background" />
    </span>
  ) : undefined;

  return (
    <SeekBar player={player} picture={picture} className={`${hasPicture ? 'h-11 lg:h-14 rounded-[10px]' : ''} ${className}`}>
      {duration !== null && notes.map((note) => (
        <Mark key={note.id} note={note} duration={duration} lit={isAt(note, second)} onPress={() => onNote(note)} height={hasPicture ? '-top-[11px]' : '-top-2'} />
      ))}
    </SeekBar>
  );
}
