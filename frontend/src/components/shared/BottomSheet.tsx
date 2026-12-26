/**
 * A sheet that rises from the bottom of a phone's screen, over whatever opened it: a dialog that
 * keeps the keyboard inside, closes on Escape or on the backdrop, and gives focus back on closing.
 *
 * A drawer: it rises from below its own height (translateY(100%), the drawer curve) and goes back
 * down the same way, a little quicker. Its handle can be dragged down to close it: past a quarter
 * of its height, or with a flick (faster than 0.11 px/ms) whatever the distance. Upwards it gives
 * with friction instead of stopping dead. With reduced motion it only fades.
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useClosesOnBack } from '@/hooks/useClosesOnBack';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { duration, ease, prefersReducedMotion } from '@/utils/motion';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  /** What a screen reader calls it. */
  label: string;
  /** Dark whatever the theme, over something that is. */
  dark?: boolean;
  /** Closed, what is in it stays as it was left, such as an answer half written. */
  keeps?: boolean;
  children: React.ReactNode;
}

const FLICK_PX_PER_MS = 0.11;

export function BottomSheet({ open, onClose, label, dark = false, keeps = false, children }: BottomSheetProps) {
  const sheet = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Still on screen while it goes down after `open` turned false.
  const [shown, setShown] = useState(open);
  // The exit under way, if any: opening again cancels it (it holds its end) and nothing else.
  const exiting = useRef<Animation[]>([]);
  const drag = useRef<{ id: number; y: number; dy: number; samples: { dy: number; at: number }[] } | null>(null);
  // In the DOM while open, and while it goes down after: open and its dialog arrive in the same
  // commit, so the focus trap and the rise find it.
  const mounted = open || shown;

  useFocusTrap(sheet, open);
  useClosesOnBack(open, onClose);

  // Leaving: down by its own height (or a fade), from wherever a finger left it.
  useEffect(() => {
    if (open) {
      if (!shown) setShown(true);
      return undefined;
    }
    if (!shown) return undefined;
    const el = sheet.current;
    const timing = { duration: duration('--duration-slow'), easing: ease('--ease-out'), fill: 'forwards' as const };
    const from = el?.style.transform || 'translateY(0)';
    const leaving = el?.animate?.(
      prefersReducedMotion() ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: from }, { transform: 'translateY(100%)' }],
      timing,
    );
    const backdropLeaving = backdrop.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], timing);
    exiting.current = [leaving, backdropLeaving].filter((a): a is Animation => Boolean(a));
    if (!leaving) {
      setShown(false);
      return undefined;
    }
    let cancelled = false;
    leaving.finished.catch(() => {}).finally(() => { if (!cancelled) setShown(false); });
    return () => { cancelled = true; };
  }, [open, shown]);

  useEffect(() => {
    if (!open) return undefined;
    opener.current = document.activeElement as HTMLElement | null;
    // Opened again while it was going down: that exit (which holds its end) is over.
    exiting.current.forEach((a) => a.cancel());
    exiting.current = [];
    if (sheet.current) sheet.current.style.transform = '';
    // Unless a field in it that is there to be written in has it already.
    requestAnimationFrame(() => { if (!sheet.current?.contains(document.activeElement)) sheet.current?.focus(); });
    // Rises from below its own height. WAAPI without fill: once up, no transform is left on it.
    if (!prefersReducedMotion()) {
      sheet.current?.animate?.(
        [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }],
        { duration: duration('--duration-sheet'), easing: ease('--ease-drawer') },
      );
    }
    const el = sheet.current;
    return () => {
      drag.current = null;
      // Back to what opened it, unless the focus went somewhere else on purpose (a dialog).
      const focused = document.activeElement;
      const lost = !focused || focused === document.body || Boolean(el?.contains(focused));
      if (lost && opener.current?.isConnected) opener.current.focus();
    };
  }, [open]);

  // Before anything else hears it: Escape closes the sheet, not the page under it. Also while it goes
  // down, so that a second press does not close what the first one was not for.
  useEffect(() => {
    if (!mounted) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      // A field with its own use for it hears it first.
      if (e.key !== 'Escape' || (e.target as HTMLElement).closest?.('[data-escape-local]')) return;
      e.stopPropagation();
      close.current();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [mounted]);

  if (!mounted && !keeps) return null;

  // ── Drag the handle down to close ──────────────────────────────────────────
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current || !open) return;   // one finger at a time: a second one is ignored
    drag.current = { id: e.pointerId, y: e.clientY, dy: 0, samples: [{ dy: 0, at: e.timeStamp }] };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !sheet.current) return;
    const raw = e.clientY - d.y;
    // Up, past where it rests, it gives less and less, as a real thing would.
    d.dy = raw >= 0 ? raw : -Math.sqrt(-raw) * 2;
    d.samples = [...d.samples.filter((s) => e.timeStamp - s.at < 100), { dy: d.dy, at: e.timeStamp }];
    sheet.current.style.transform = `translateY(${d.dy}px)`;
  };
  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const el = sheet.current;
    if (!el) return;
    // How fast it was going at the end (the last 100ms), not on average: a slow pull and a flick count.
    const first = d.samples.find((s) => e.timeStamp - s.at < 100) ?? d.samples[d.samples.length - 1];
    const velocity = (d.dy - first.dy) / Math.max(1, e.timeStamp - first.at);
    if (e.type === 'pointerup' && (d.dy > el.offsetHeight / 4 || (d.dy > 8 && velocity > FLICK_PX_PER_MS))) {
      close.current();   // the exit starts from where the finger left it
      return;
    }
    // Back to rest, and then nothing left on it.
    el.style.transform = '';
    if (d.dy !== 0) {
      el.animate?.(
        [{ transform: `translateY(${d.dy}px)` }, { transform: 'translateY(0)' }],
        { duration: duration('--duration-base'), easing: ease('--ease-out') },
      );
    }
  };

  return createPortal(
    <div hidden={!mounted} className={`fixed inset-0 z-[120] flex flex-col justify-end text-text-primary ${dark ? 'dark' : ''}`}>
      <div ref={backdrop} className="absolute inset-0 bg-scrim animate-backdrop-in" aria-hidden="true" onClick={onClose} data-testid="sheet-backdrop" />
      <div
        ref={sheet}
        role="dialog"
        aria-modal={open || undefined}
        aria-label={label}
        tabIndex={-1}
        className="relative max-h-[85dvh] flex flex-col bg-background rounded-t-sheet shadow-sheet outline-none"
      >
        <span className="mx-auto mt-2 mb-1 w-9 h-1 rounded-full bg-border flex-shrink-0" aria-hidden="true" />
        {/* What the finger holds: the whole width around the handle, 32px tall, from a little above
            the sheet to just below the handle. It draws nothing. */}
        <div
          className="absolute inset-x-0 -top-3 h-8 touch-none cursor-grab active:cursor-grabbing"
          aria-hidden="true"
          data-testid="sheet-handle"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onLostPointerCapture={onPointerEnd}
        />
        <div className="min-h-0 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
