/**
 * The motion tokens of index.css (@theme), for animations started from JS (WAAPI): the same
 * curves and durations as the CSS, from one source. Read from the page when first asked; the
 * fallbacks are the same values, for a page without the stylesheet (tests).
 */

const FALLBACK = {
  '--duration-fast': 100,
  '--duration-base': 160,
  '--duration-slow': 220,
  '--duration-exit': 120,
  '--duration-sheet': 280,
  '--ease-out': 'cubic-bezier(0.23, 1, 0.32, 1)',
  '--ease-in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
  '--ease-drawer': 'cubic-bezier(0.32, 0.72, 0, 1)',
} as const;

type DurationToken = '--duration-fast' | '--duration-base' | '--duration-slow' | '--duration-exit' | '--duration-sheet';
type EaseToken = '--ease-out' | '--ease-in-out' | '--ease-drawer';

// The tokens do not change with the theme: read each once (a board moves many cards at a time).
const seen = new Map<string, string>();

function read(name: string): string {
  const known = seen.get(name);
  if (known) return known;
  if (typeof document === 'undefined') return '';
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (value) seen.set(name, value);
  return value;
}

/** A duration token in milliseconds. */
export function duration(name: DurationToken): number {
  const value = read(name);
  const ms = value.endsWith('ms') ? parseFloat(value) : value.endsWith('s') ? parseFloat(value) * 1000 : NaN;
  return Number.isFinite(ms) ? ms : FALLBACK[name];
}

/** A curve token, as CSS and WAAPI take it. */
export function ease(name: EaseToken): string {
  return read(name) || FALLBACK[name];
}

/** The user asked the system for less motion: travel and scale go, fades stay. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}
