/**
 * Returns a human-readable relative time string (e.g. "9 days ago").
 * Falls back to an empty string for invalid/missing input.
 *
 * Intended for Created/Updated metadata fields — pair with formatTimestamp()
 * as the tooltip title for the precise absolute value.
 */
export function formatRelativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (isNaN(then)) return '';

  const diff = now - then;
  const minutes = Math.floor(diff / 60_000);

  if (minutes < 1)   return 'just now';
  if (minutes < 60)  return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24)    return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7)      return `${days}d ago`;

  const weeks = Math.floor(days / 7);
  if (weeks < 5)     return `${weeks}w ago`;

  const months = Math.floor(days / 30);
  if (months < 12)   return `${months}mo ago`;

  return `${Math.floor(days / 365)}y ago`;
}

/** How long something has waited, in words: "5 min", "3 h", "1 day". Empty in its first minute. */
export function formatWaited(since: string, now: number): string {
  const minutes = Math.floor((now - new Date(since).getTime()) / 60_000);
  if (!(minutes >= 1)) return '';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day' : `${days} days`;
}

/**
 * How long until a moment, in the same short units: "in 28m", "in 3h". A moment already past
 * reads "any moment now". Pair it with formatTimestamp() as the title.
 */
export function formatTimeUntil(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (isNaN(then)) return '';
  const minutes = Math.ceil((then - now) / 60_000);
  if (minutes <= 0)  return 'any moment now';
  if (minutes < 60)  return `in ${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24)    return `in ${hours}h`;
  return `in ${Math.round(hours / 24)}d`;
}
