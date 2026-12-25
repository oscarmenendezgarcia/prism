/**
 * What usePolled does with answers that come late, out of order, or say that nothing changed.
 * What it shows with them: ArtifactsLive.test.tsx.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { usePolled } from '../../src/hooks/usePolled';
import type { Fresh } from '../../src/api/client';

const polls = new Set<() => void>();
vi.mock('../../src/hooks/usePolling', () => ({
  onPoll: (ask: () => void) => { polls.add(ask); return () => { polls.delete(ask); }; },
}));

const poll = () => act(async () => { polls.forEach((ask) => ask()); });

/** Each time it is asked, the answer waits for the test to give it. */
function asked() {
  const calls: Array<{ etag: string | null; answer: (fresh: Fresh<string>) => Promise<void> }> = [];
  const read = vi.fn((etag: string | null) => new Promise<Fresh<string>>((resolve) => {
    calls.push({ etag, answer: (fresh) => act(async () => resolve(fresh)) });
  }));
  return { calls, read };
}

beforeEach(() => polls.clear());

describe('usePolled', () => {
  it('an answer that nothing changed renders nothing', async () => {
    const { calls, read } = asked();
    let renders = 0;
    const { result } = renderHook(() => { renders += 1; return usePolled('a', read); });
    await calls[0].answer({ data: 'uno', etag: '"1"' });
    const before = renders;
    await poll();
    expect(calls[1].etag).toBe('"1"');
    await calls[1].answer(null);
    expect(renders).toBe(before);
    expect(result.current.data).toBe('uno');
  });

  it('an earlier answer that comes after a later one is dropped', async () => {
    const { calls, read } = asked();
    const { result } = renderHook(() => usePolled('a', read));
    await poll();
    await calls[1].answer({ data: 'dos', etag: '"2"' });
    await calls[0].answer({ data: 'uno', etag: '"1"' });
    expect(result.current.data).toBe('dos');
  });

  it('after a write, what was asked before it is dropped', async () => {
    const { calls, read } = asked();
    const { result } = renderHook(() => usePolled('a', read));
    act(() => result.current.refresh());
    await calls[0].answer({ data: 'before', etag: null });
    expect(result.current.data).toBeNull();
    await calls[1].answer({ data: 'after', etag: null });
    expect(result.current.data).toBe('after');
  });

  it('something else starts over, without the version of what there was', async () => {
    const { calls, read } = asked();
    const { result, rerender } = renderHook(({ id }) => usePolled(id, read), { initialProps: { id: 'a' as string | null } });
    await calls[0].answer({ data: 'uno', etag: '"1"' });
    rerender({ id: 'b' });
    expect(result.current.data).toBeNull();
    expect(calls[1].etag).toBeNull();
    rerender({ id: null });
    expect(polls.size).toBe(0);
  });

  it('a hint asks at once', async () => {
    const { calls, read } = asked();
    const { rerender } = renderHook(({ hint }) => usePolled('a', read, { hint }), { initialProps: { hint: 'x' } });
    await calls[0].answer({ data: 'uno', etag: '"1"' });
    rerender({ hint: 'y' });
    expect(calls[1].etag).toBe('"1"');
  });
});
