/**
 * What usePolled does with answers that come late, out of order, or say that nothing changed.
 * What it shows with them: ArtifactsLive.test.tsx.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { usePolled } from '../../src/hooks/usePolled';
import { ApiError, type Fresh } from '../../src/api/client';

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

  it('closed and opened again, shows nothing of the last time', async () => {
    const { calls, read } = asked();
    const { result, rerender } = renderHook(({ id }) => usePolled(id, read), { initialProps: { id: 'a' as string | null } });
    await calls[0].answer({ data: 'uno', etag: '"1"' });
    rerender({ id: null });
    rerender({ id: 'a' });
    expect(result.current.data).toBeNull();
    expect(calls[1].etag).toBeNull();
  });

  it('paused, asks for nothing and keeps what there was; back, asks at once', async () => {
    const { calls, read } = asked();
    const { result, rerender } = renderHook(({ paused }) => usePolled('a', read, { paused }), { initialProps: { paused: false } });
    await calls[0].answer({ data: 'uno', etag: '"1"' });
    rerender({ paused: true });
    await poll();
    expect(calls).toHaveLength(1);
    expect(result.current.data).toBe('uno');
    rerender({ paused: false });
    expect(calls).toHaveLength(2);
  });

  it('has failed only while there is nothing to show', async () => {
    const read = vi.fn<() => Promise<Fresh<string>>>().mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => usePolled('a', read));
    await poll();
    expect(result.current).toMatchObject({ data: null, failed: true });
    read.mockResolvedValue({ data: 'uno', etag: null });
    await poll();
    expect(result.current).toMatchObject({ data: 'uno', failed: false });
    read.mockRejectedValue(new Error('offline'));
    await poll();
    expect(result.current).toMatchObject({ data: 'uno', failed: false });
  });

  it('what the server no longer has does not stay, nor comes back with a late answer', async () => {
    const answers: Array<{ resolve: (fresh: Fresh<string>) => void; reject: (err: unknown) => void }> = [];
    const read = vi.fn(() => new Promise<Fresh<string>>((resolve, reject) => { answers.push({ resolve, reject }); }));
    const { result } = renderHook(() => usePolled('a', read));
    await act(async () => answers[0].resolve({ data: 'uno', etag: null }));
    await poll();
    await poll();
    await act(async () => answers[2].reject(new ApiError('Not found', 404)));
    await act(async () => answers[1].resolve({ data: 'uno', etag: null }));
    expect(result.current).toMatchObject({ data: null, failed: true, gone: true });
    // Without the network afterwards, it is no less gone.
    await poll();
    await act(async () => answers[3].reject(new Error('offline')));
    expect(result.current.gone).toBe(true);
  });

  it('asks at once when what it hangs from changes', async () => {
    const { calls, read } = asked();
    const { rerender } = renderHook(({ refreshOn }) => usePolled('a', read, { refreshOn }), { initialProps: { refreshOn: 'x' } });
    await calls[0].answer({ data: 'uno', etag: '"1"' });
    rerender({ refreshOn: 'y' });
    expect(calls[1].etag).toBe('"1"');
  });
});
