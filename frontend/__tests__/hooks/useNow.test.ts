import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useNow } from '../../src/hooks/useNow';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useNow', () => {
  it('moves on every interval', () => {
    const start = Date.now();
    const { result } = renderHook(() => useNow(60_000));
    expect(result.current).toBe(start);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(result.current).toBe(start + 60_000);
  });

  it('stands still while it does not tick', () => {
    const start = Date.now();
    const { result } = renderHook(() => useNow(60_000, false));
    act(() => { vi.advanceTimersByTime(180_000); });
    expect(result.current).toBe(start);
    expect(vi.getTimerCount()).toBe(0);
  });
});
