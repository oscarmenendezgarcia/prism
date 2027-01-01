/** The mark of a note on an image, with its number: the drop of the notes on a video, larger. */

import type { CSSProperties, PointerEvent } from 'react';

interface NoteNumberProps {
  n: number;
  /** Of a version before this one: only its line. */
  isEarlier?: boolean;
  /** Beside the words themselves. */
  isSmall?: boolean;
}

/** The number of a note where it is named: the list, its field, and beside its words. */
export function NoteNumber({ n, isEarlier = false, isSmall = false }: NoteNumberProps) {
  const size = isSmall ? 'size-[15px] text-[9.5px]' : 'size-5 text-[11.5px]';
  const look = isEarlier ? 'ring-[1.5px] ring-inset ring-primary text-on-primary-container' : 'bg-primary text-on-primary';
  return <span aria-hidden="true" className={`grid place-items-center flex-shrink-0 rounded-full leading-none font-bold ${size} ${look}`}>{n}</span>;
}

interface PlaceMarkProps {
  n: number;
  /** Where its point is, in pixels. */
  left: number;
  top: number;
  /** What it points to is over it: there is no room for the mark there. */
  pointsUp: boolean;
  isEarlier: boolean;
  isOn: boolean;
  title: string;
  onPress: () => void;
  /** The one being written can be dragged. */
  onDrag?: (e: PointerEvent<HTMLButtonElement>) => void;
}

/** A square of 24px with a sharp corner, turned, whose point is 5px past its box. */
const DROP = {
  down: { box: '-left-3 -top-[29px]', corner: 'rounded-bl-[3px]' },
  up: { box: '-left-3 top-[5px]', corner: 'rounded-tr-[3px]' },
  /** On a new version what matters is what is there now: beside a ring around the place, that covers nothing. */
  ring: { box: '-left-7 -top-7', corner: '' },
};

/** For the eye and the finger, as those on a video. The list of the notes has the same, with its words. */
export function PlaceMark({ n, left, top, pointsUp, isEarlier, isOn, title, onPress, onDrag }: PlaceMarkProps) {
  const { box, corner } = DROP[isEarlier ? 'ring' : pointsUp ? 'up' : 'down'];
  const look = isEarlier ? 'bg-background text-on-primary-container ring-primary' : `bg-primary text-on-primary ring-background ${isOn ? 'scale-[1.15]' : ''}`;
  return (
    <span
      style={{ '--left': `${left}px`, '--top': `${top}px` } as CSSProperties} // lint-ok: where it is depends on the note
      className={`absolute left-(--left) top-(--top) size-0 ${isOn ? 'z-[2]' : 'z-[1]'}`}
    >
      {isEarlier && <span aria-hidden="true" className="absolute -left-5 -top-5 size-10 rounded-full border-2 border-primary shadow-[0_0_0_1.5px_var(--color-background)] pointer-events-none" />}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        title={title}
        onClick={(e) => { e.stopPropagation(); onPress(); }}
        // The field keeps the keyboard.
        onMouseDown={onDrag && ((e) => e.preventDefault())}
        onPointerDown={onDrag}
        onPointerMove={onDrag}
        onPointerUp={onDrag}
        onPointerCancel={onDrag}
        data-testid="place-mark"
        className={`absolute grid place-items-center size-6 pointer-coarse:touch-hit press ${box} ${onDrag ? 'cursor-grab active:cursor-grabbing touch-none' : ''}`}
      >
        <span className={`absolute inset-0 -rotate-45 rounded-full shadow-md ring-2 transition-[scale] duration-base ease-out ${corner} ${look}`} />
        <span className={`relative text-[12.5px] leading-none font-bold ${isEarlier ? 'text-on-primary-container' : 'text-on-primary'}`}>{n}</span>
      </button>
    </span>
  );
}
