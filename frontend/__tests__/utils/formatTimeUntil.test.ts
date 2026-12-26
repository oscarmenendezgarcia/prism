import { describe, expect, it } from 'vitest';
import { formatTimeUntil } from '@/utils/formatRelativeTime';

const NOW = Date.parse('2026-12-08T12:00:00Z');
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();

describe('formatTimeUntil', () => {
  it('says how long until a moment in short units', () => {
    expect(formatTimeUntil(at(28), NOW)).toBe('in 28m');
    expect(formatTimeUntil(at(0.5), NOW)).toBe('in 1m');
    expect(formatTimeUntil(at(180), NOW)).toBe('in 3h');
    expect(formatTimeUntil(at(3 * 24 * 60), NOW)).toBe('in 3d');
  });

  it('a moment already past is any moment now, and nothing reads empty', () => {
    expect(formatTimeUntil(at(-5), NOW)).toBe('any moment now');
    expect(formatTimeUntil(null, NOW)).toBe('');
    expect(formatTimeUntil('nope', NOW)).toBe('');
  });
});
