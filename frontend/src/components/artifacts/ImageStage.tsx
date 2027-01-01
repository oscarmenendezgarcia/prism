/**
 * An image to look at closely and to leave notes on. Two fingers, or the wheel with Ctrl, make it larger; one
 * finger moves it once it does not fit; and a press that does not move is a note. So nothing has to be
 * turned on to do one or the other. The marks keep their size.
 */

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type Ref } from 'react';
import { LoadFailed } from '@/components/artifacts/ArtifactViewer';
import { PlaceMark } from '@/components/artifacts/PlaceMark';
import type { StageProps } from '@/components/artifacts/stage';
import { BAR_ICON } from '@/components/shared/barButton';
import type { Placed, Spot } from '@/utils/places';

const MOST = 6;
const STEP = 1.6;
/** Further than this, a finger is moving it. */
const SLOP = 8;
/** What an arrow moves a mark, and with Shift. */
const NUDGE = 8;
const LONG_NUDGE = 40;
/** What a mark takes over its point. */
const MARK = 36;
/** A press further than this from the image was not for it. */
const NEAR = 24;

interface Point { x: number; y: number }
/** How many times larger it is than what fits, and where its corner is. */
interface View extends Point { k: number }

interface ImageStageProps extends StageProps {
  src: string;
  name: string;
  /** It is there to point at. */
  onReady: (isReady: boolean) => void;
  /** A press was on a place. Null when no note can be left. */
  onPoint: ((at: Placed) => void) | null;
}

const NO_SIZE = { width: 0, height: 0 };
const clamp = (value: number, least: number, most: number) => Math.min(Math.max(value, least), most);
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

interface ToolProps {
  ref?: Ref<HTMLButtonElement>;
  icon: string;
  label: string;
  /** There is no more: it stays, with the keyboard if it had it. */
  isAtEnd?: boolean;
  onClick: () => void;
}

function Tool({ ref, icon, label, isAtEnd = false, onClick }: ToolProps) {
  return (
    <button ref={ref} type="button" aria-disabled={isAtEnd || undefined} onClick={() => { if (!isAtEnd) onClick(); }} aria-label={label} title={label} className="grid place-items-center size-9 pointer-coarse:size-11 rounded-full text-text-secondary hover:text-text-primary hover:bg-surface-variant aria-disabled:opacity-40 press focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary">
      <span className={BAR_ICON} aria-hidden="true">{icon}</span>
    </button>
  );
}

export function ImageStage({ ref, src, name, marks, selected, writing, onReady, onPoint, onMove, onSelect }: ImageStageProps) {
  const box = useRef<HTMLDivElement>(null);
  const zoomIn = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState(NO_SIZE);
  const [natural, setNatural] = useState(NO_SIZE);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  const [eases, setEases] = useState(false);

  useLayoutEffect(() => {
    const el = box.current!;
    const watch = new ResizeObserver(() => {
      // It changes at once, and its marks with it.
      setEases(false);
      setSize({ width: el.clientWidth, height: el.clientHeight });
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // ── Where it is ──
  // With the keyboard open there is less room: the image stays as large as it was, and moves.
  const room = useRef(size);
  if (!writing || room.current.width !== size.width) room.current = size;
  // Room at the sides for the mark of what is at the edge.
  const pad = size.width < 640 ? 14 : 24;
  const fit = natural.width === 0 ? 0 : clamp(Math.min((room.current.width - 2 * pad) / natural.width, (room.current.height - 2 * pad) / natural.height), 0, 1);
  const within = ({ k, x, y }: View): View => {
    const held = (at: number, whole: number, space: number) => (whole <= space ? (space - whole) / 2 : clamp(at, space - whole - pad, pad));
    return { k, x: held(x, natural.width * fit * k, size.width), y: held(y, natural.height * fit * k, size.height) };
  };
  const now = within(view);
  // Several fingers move before it is drawn again.
  const latest = useRef(now);
  latest.current = now;
  const [width, height] = [natural.width * fit * now.k, natural.height * fit * now.k];

  const go = (next: View, eased = false) => {
    latest.current = within(next);
    setEases(eased);
    setView(latest.current);
  };
  const zoomAt = (to: number, { x, y }: Point, eased = false) => {
    const { k, x: left, y: top } = latest.current;
    const next = clamp(to, 1, MOST);
    go({ k: next, x: x - ((x - left) * next) / k, y: y - ((y - top) * next) / k }, eased);
  };
  const center = { x: size.width / 2, y: size.height / 2 };
  const pointOf = (e: { clientX: number; clientY: number }): Point => {
    const { left, top } = box.current!.getBoundingClientRect();
    return { x: e.clientX - left, y: e.clientY - top };
  };
  const spotAt = ({ x, y }: Point): Spot => ({ kind: 'spot', x: clamp((x - latest.current.x) / width, 0, 1), y: clamp((y - latest.current.y) / height, 0, 1), size: natural });
  const pointAt = ({ x, y }: Spot): Point => ({ x: latest.current.x + x * width, y: latest.current.y + y * height });
  /** It only moves if that was out of sight, or nearly. */
  const show = (spot: Spot, eased = true) => {
    const { x, y } = pointAt(spot);
    if (x > 40 && x < size.width - 40 && y > 56 && y < size.height - 24) return;
    go({ k: latest.current.k, x: center.x - spot.x * width, y: center.y - spot.y * height }, eased);
  };
  /** With the finger, or the arrows: at once. */
  const moveTo = (place: Spot) => {
    setEases(false);
    onMove({ place });
  };

  const isReady = width > 0 && !failed;
  useEffect(() => onReady(isReady), [isReady, onReady]);

  // What is being written stays in sight when the keyboard opens.
  const about = marks.find(({ id }) => id === writing)?.place;
  useLayoutEffect(() => { if (about?.kind === 'spot' && size.height > 0) show(about); }, [size.height, writing]);

  useImperativeHandle(ref, () => ({
    here: () => (width > 0 ? { place: spotAt(center) } : null),
    nudge: (at, way, withShift) => {
      if (at.kind !== 'spot') return;
      const by = (withShift ? LONG_NUDGE : NUDGE) * (way === 'ArrowLeft' || way === 'ArrowUp' ? -1 : 1);
      const { x, y } = pointAt(at);
      const next = spotAt(way === 'ArrowLeft' || way === 'ArrowRight' ? { x: x + by, y } : { x, y: y + by });
      show(next, false);
      moveTo(next);
    },
    show: (at) => { if (at.kind === 'spot') show(at); },
  }));

  // ── What moves it ──
  // React listens to the wheel without a way to stop it.
  useLayoutEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomAt(latest.current.k * Math.exp(-e.deltaY / 120), pointOf(e));
      else go({ ...latest.current, x: latest.current.x - e.deltaX, y: latest.current.y - e.deltaY });
    };
    // Safari on the iPhone would make the page larger.
    const stop = (e: Event) => e.preventDefault();
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('gesturestart', stop);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('gesturestart', stop);
    };
  });

  const fingers = useRef(new Map<number, Point>());
  const from = useRef<Point>({ x: 0, y: 0 });
  const isMoving = useRef(false);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const at = pointOf(e);
    isMoving.current = fingers.current.size > 0;
    if (!isMoving.current) from.current = at;
    fingers.current.set(e.pointerId, at);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const is = pointOf(e);
    if (!isMoving.current) {
      if (distance(is, from.current) < SLOP) return;
      isMoving.current = true;
      box.current!.setPointerCapture(e.pointerId);
    }
    fingers.current.set(e.pointerId, is);
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    const { k, x, y } = latest.current;
    const [a, b] = other ? [middle(was, other), middle(is, other)] : [was, is];
    go({ k, x: x + b.x - a.x, y: y + b.y - a.y });
    if (other) zoomAt((k * distance(is, other)) / Math.max(distance(was, other), 1), b);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => { fingers.current.delete(e.pointerId); };

  /** From the finger to the point of the mark that it drags. */
  const grip = useRef<Point | null>(null);
  const dragMark = (spot: Spot) => (e: PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const at = pointOf(e);
    if (e.type === 'pointerdown') {
      const point = pointAt(spot);
      grip.current = { x: point.x - at.x, y: point.y - at.y };
      e.currentTarget.setPointerCapture(e.pointerId);
    } else if (e.type !== 'pointermove') grip.current = null;
    else if (grip.current) moveTo(spotAt({ x: at.x + grip.current.x, y: at.y + grip.current.y }));
  };

  const press = (at: Point) => {
    if (!onPoint || isMoving.current || width === 0) return;
    const isNear = at.x > now.x - NEAR && at.x < now.x + width + NEAR && at.y > now.y - NEAR && at.y < now.y + height + NEAR;
    // Anywhere, it leaves the one that is written.
    const isWritten = marks.some(({ id, text }) => id === writing && text.trim());
    if (!isNear && !isWritten) return;
    setEases(false);
    onPoint({ place: spotAt(at) });
  };

  const isLarger = now.k > 1.001;
  return (
    <div
      ref={box}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={(e) => press(pointOf(e))}
      data-testid="image-stage"
      className={`relative h-full overflow-clip touch-none select-none ${isLarger ? 'cursor-grab' : ''}`}
    >
      {failed ? <LoadFailed onRetry={() => setFailed(false)} /> : (
        <img
          src={src}
          alt={name}
          draggable={false}
          referrerPolicy="no-referrer"
          // A drawing may have no size of its own.
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setNatural(naturalWidth && naturalHeight ? { width: naturalWidth, height: naturalHeight } : size)}
          onError={() => setFailed(true)}
          style={{ '--w': `${natural.width * fit}px`, '--h': `${natural.height * fit}px`, '--move': `translate(${now.x}px, ${now.y}px) scale(${now.k})` } as CSSProperties} // lint-ok: where it is depends on who moves it
          className={`absolute left-0 top-0 w-(--w) h-(--h) max-w-none object-contain origin-top-left transform-(--move) ${eases ? 'transition-transform duration-slow ease-out' : ''} ${onPoint ? 'cursor-crosshair' : ''} ${fit > 0 ? '' : 'opacity-0'}`}
        />
      )}
      {fit > 0 && marks.map(({ id, n, place, text, isEarlier, isDrawn }) => {
        if (place.kind !== 'spot' || !isDrawn) return null;
        const { x, y } = pointAt(place);
        return (
          <PlaceMark
            key={id}
            n={n}
            left={x}
            top={y}
            pointsUp={y < MARK}
            isEarlier={isEarlier}
            eases={eases}
            isOn={id === selected || id === writing}
            title={text}
            onPress={() => { if (id !== writing) onSelect(id); }}
            onDrag={id === writing ? dragMark(place) : undefined}
          />
        );
      })}
      <div
        hidden={size.height < 240 || (writing !== null && size.width < 640)}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute right-3 bottom-3 md:right-5 md:bottom-5 z-[3] flex [&[hidden]]:hidden items-center rounded-full bg-surface-elevated shadow-md p-0.5 cursor-default touch-manipulation"
      >
        {isLarger && <Tool icon="fit_screen" label="Fit the image" onClick={() => { go({ k: 1, x: 0, y: 0 }, true); zoomIn.current?.focus(); }} />}
        <Tool icon="zoom_out" label="Zoom out" isAtEnd={!isLarger} onClick={() => zoomAt(now.k / STEP, center, true)} />
        <Tool ref={zoomIn} icon="zoom_in" label="Zoom in" isAtEnd={now.k >= MOST} onClick={() => zoomAt(now.k * STEP, center, true)} />
      </div>
    </div>
  );
}
