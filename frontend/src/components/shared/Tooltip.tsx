/**
 * A tooltip for an icon button: the name of what it does, above it.
 *
 * The first one waits (500ms): a pointer passing over is not a question. Once one is open, or was
 * a moment ago, the next opens at once and without animation, so that running along a toolbar
 * reads every button without waiting at each. It leaves at once. It shows for the mouse and for
 * keyboard focus (and a pen), never for a finger (a tap would flash it). The trigger keeps its own accessible
 * name (aria-label): the bubble repeats it for the eyes only.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const DELAY_MS = 500;
/** How long after one closes the next still opens at once. */
const SKIP_MS = 400;

// The group: every tooltip of the page shares it.
let openCount = 0;
let lastClosedAt = -Infinity;

interface TooltipProps {
  label: string;
  children: React.ReactNode;
  /** Layout of the wrapper, when the trigger needs it (e.g. flex-shrink-0). */
  className?: string;
}

export function Tooltip({ label, children, className = '' }: TooltipProps) {
  const anchor = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [state, setState] = useState<null | { instant: boolean }>(null);
  const [place, setPlace] = useState<{ left: number; top: number; below: boolean } | null>(null);

  const show = () => {
    clearTimeout(timer.current);
    if (state) return;
    const warm = openCount > 0 || performance.now() - lastClosedAt < SKIP_MS;
    if (warm) setState({ instant: true });
    else timer.current = setTimeout(() => setState({ instant: false }), DELAY_MS);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setState(null);
  };

  useEffect(() => {
    if (!state) return undefined;
    openCount += 1;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    // The focus went elsewhere, or the page scrolled or resized under it.
    // A resize moves the control too: placed once, it would no longer point at it.
    const onAway = (e: Event) => { if (e.type !== 'focusin' || !anchor.current?.contains(e.target as Node)) hide(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onAway);
    window.addEventListener('scroll', onAway, true);
    window.addEventListener('resize', onAway);
    return () => {
      openCount -= 1;
      lastClosedAt = performance.now();
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onAway);
      window.removeEventListener('scroll', onAway, true);
      window.removeEventListener('resize', onAway);
    };
  }, [state]);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Placed by measuring, not by a translate: a transform kept on it would draw its text grey.
  useLayoutEffect(() => {
    if (!state || !anchor.current || !bubble.current) { setPlace(null); return; }
    const a = anchor.current.getBoundingClientRect();
    const b = bubble.current.getBoundingClientRect();
    const left = Math.min(Math.max(8, a.left + a.width / 2 - b.width / 2), window.innerWidth - b.width - 8);
    const above = a.top - b.height - 6;
    const below = above < 8;
    setPlace({ left: Math.round(left), top: Math.round(below ? a.bottom + 6 : above), below });
  }, [state, label]);

  return (
    <span
      ref={anchor}
      className={`inline-flex ${className}`}
      onPointerEnter={(e) => { if (e.pointerType !== 'touch') show(); }}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => { if ((e.target as HTMLElement).matches?.(':focus-visible')) show(); }}
      onBlur={hide}
    >
      {children}
      {state && createPortal(
        <span
          ref={bubble}
          aria-hidden="true"
          data-testid="tooltip"
          data-instant={state.instant || undefined}
          style={{ position: 'fixed', left: place?.left ?? -9999, top: place?.top ?? -9999 }} // lint-ok: runtime-computed position from getBoundingClientRect()
          className={`z-[300] pointer-events-none whitespace-nowrap px-2 py-1 rounded-md bg-text-primary text-background text-xs font-semibold shadow-md ${place?.below ? 'origin-top' : 'origin-bottom'} ${
            state.instant || !place ? '' : 'animate-tooltip-in'
          }`}
        >
          {label}
        </span>,
        document.body,
      )}
    </span>
  );
}
