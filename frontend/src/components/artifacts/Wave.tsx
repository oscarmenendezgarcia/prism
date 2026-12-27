/** The wave of a sound: large, to move along it, or small, to know it by. */

import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { NoteMarks } from '@/components/artifacts/NoteMarks';
import { SeekBar } from '@/components/artifacts/SeekBar';
import { useSize } from '@/hooks/useSize';
import type { VideoPlayer } from '@/hooks/useVideo';
import { clock } from '@/utils/clock';
import { isAt, type MarkedNote } from '@/utils/reviewNotes';
import { levelsOf, momentsOf, wavePath } from '@/utils/wave';

/** Until it is known, or with no sound at all: a row of dots, in the same room. */
const FLAT = [0];

interface WaveProps {
  /** Undefined while they are on their way. */
  levels: number[] | undefined;
  bar?: number;
  gap?: number;
  className?: string;
}

/** Fills its box, in the colour of the text around it. */
export function Wave({ levels = FLAT, bar = 2, gap = 2, className = '' }: WaveProps) {
  const [box, { width, height }] = useSize<HTMLSpanElement>();
  const path = useMemo(() => (width && height ? wavePath(levels, { width, height, bar, gap }) : ''), [levels, width, height, bar, gap]);
  return (
    <span ref={box} aria-hidden="true" className={`block ${className}`}>
      <svg width={width} height={height} className="block overflow-visible"><path d={path} fill="currentColor" /></svg>
    </span>
  );
}

/** What was heard, in ink, over all of it. Inside a SeekBar, which says how far it is. */
export function PlayedWave(props: Omit<WaveProps, 'className'>) {
  return (
    <>
      <span className={`absolute inset-0 text-wave-rest ${props.levels ? '' : 'motion-safe:animate-pulse'}`}><Wave {...props} className="h-full" /></span>
      <span className="absolute inset-0 text-text-primary wave-played"><Wave {...props} className="h-full" /></span>
    </>
  );
}

/** Something at a moment, from 0 to 1. */
function At({ part, className, children }: { part: number; className: string; children?: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      style={{ '--at': part } as CSSProperties} // lint-ok: where it is depends on the moment
      className={`at-moment pointer-events-none ${className}`}
    >
      {children}
    </span>
  );
}

interface WaveStripProps {
  /** As useWave gives them. */
  levels: number[] | null | undefined;
  player: VideoPlayer;
  notes?: MarkedNote[];
  onNote?: (note: MarkedNote) => void;
}

const NONE: MarkedNote[] = [];
const LABEL = 'text-[11.5px] leading-5 font-medium text-text-tertiary whitespace-nowrap';
/** Where the bars are: above, room for the notes; below, for the time. */
const BARS = 'top-9 bottom-7';

/**
 * All of a sound, from side to side: what was heard and what is left, the notes at their moment, and
 * the time under it. One whose wave cannot be taken has the line, in the same room.
 */
export function WaveStrip({ levels, player, notes = NONE, onNote = () => {} }: WaveStripProps) {
  const { duration, second } = player;
  const [box, { width }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const hoverAt = levels === null || duration === null ? null : hover;

  const picture = levels === null ? undefined : (
    <span aria-hidden="true" className="absolute inset-0">
      <span className={`absolute inset-x-0 ${BARS}`}><PlayedWave levels={levels} bar={4} gap={3} /></span>
      <span data-testid="wave-head" className="absolute top-7 bottom-5 left-[calc(var(--played)*100%)] w-[3px] -translate-x-1/2 rounded-full bg-text-primary ring-[1.5px] ring-background" />
      {duration !== null && momentsOf(duration, width).map((at) => (at === 0
        ? <span key={at} className={`absolute left-0 bottom-0 ${LABEL}`}>{clock(at)}</span>
        : <At key={at} part={at / duration} className={`bottom-0 ${LABEL} ${hoverAt !== null && Math.abs(hoverAt - at / duration) * width < 48 ? 'opacity-0' : ''}`}>{clock(at)}</At>))}
      {hoverAt !== null && duration !== null && (
        <>
          <At part={hoverAt} className={`${BARS} w-px bg-text-tertiary`} />
          <At part={hoverAt} className="bottom-0 h-5 px-1.5 rounded-md bg-text-primary text-background text-[11.5px] font-semibold leading-5">{clock(hoverAt * duration)}</At>
        </>
      )}
    </span>
  );

  return (
    <div
      ref={box}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return;
        const { left, width: whole } = e.currentTarget.getBoundingClientRect();
        setHover(Math.min(Math.max((e.clientX - left) / whole, 0), 1));
      }}
      onPointerLeave={() => setHover(null)}
      data-testid="wave-strip"
      className="h-full grid items-center"
    >
      <SeekBar player={player} picture={picture} className={picture ? 'h-full rounded-[10px]' : ''}>
        {picture && duration !== null && notes.map((note) => (
          <At key={note.id} part={note.second / duration} className={`top-6 bottom-7 w-[2px] rounded-full bg-primary ${isAt(note, second) ? 'opacity-0' : ''}`} />
        ))}
        <NoteMarks notes={notes} player={player} onNote={onNote} height={picture ? 'top-1.5' : '-top-2'} />
      </SeekBar>
    </div>
  );
}

/**
 * On top of a card, or in a list, of one that is known: with how long it lasts, for the eye.
 * @param levels - As the server sends them.
 */
export function WaveStill({ levels, seconds, className }: { levels: string; seconds?: number; className: string }) {
  const known = useMemo(() => levelsOf(levels), [levels]);
  return (
    <span data-testid="wave-still" className={`flex items-center gap-3 bg-surface-variant text-text-secondary ${className}`}>
      <Wave levels={known} className="flex-1 min-w-0 h-full" />
      {seconds !== undefined && <span aria-hidden="true" className="text-[11.5px] font-semibold">{clock(seconds)}</span>}
    </span>
  );
}
