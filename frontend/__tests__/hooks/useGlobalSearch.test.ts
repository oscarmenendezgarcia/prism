/**
 * Tests for the useGlobalSearch hook.
 *
 * Verifies: debounce, AbortController cancellation, idle/loading/error status,
 * and empty-query reset behaviour.
 *
 * Pattern notes:
 *   - vi.useFakeTimers() is used to control the 250 ms debounce.
 *   - After advancing timers, `await act(() => vi.runAllTimersAsync())` flushes
 *     both remaining timers AND pending microtasks (Promise resolutions) so
 *     state updates are committed before we assert.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { MOST_SHOWN, useGlobalSearch } from '../../src/hooks/useGlobalSearch';

// ---------------------------------------------------------------------------
// Mock api/client so no real fetch is issued
// ---------------------------------------------------------------------------

vi.mock('../../src/api/client', () => ({
  searchTasks: vi.fn(),
  searchArtifacts: vi.fn(),
}));

import * as api from '../../src/api/client';
import type { ArtifactFound, SearchResponse } from '../../src/types';

const mockSearchTasks = vi.mocked(api.searchTasks as (
  q: string,
  limit?: number,
  signal?: AbortSignal
) => Promise<SearchResponse>);

function makeSearchResponse(titles: string[]): SearchResponse {
  return {
    query:   'test',
    count:   titles.length,
    results: titles.map((title, i) => ({
      task:      { id: `t-${i}`, title, type: 'feature' as const, createdAt: '', updatedAt: '' },
      spaceId:   'space-1',
      spaceName: 'Alpha',
      column:    'todo' as const,
    })),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.mocked(api.searchArtifacts).mockResolvedValue({ results: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

// Flush debounce timers AND pending Promise microtasks in one shot.
async function flushAll() {
  await act(() => vi.runAllTimersAsync());
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useGlobalSearch — initial state', () => {
  it('starts with idle status and empty results', () => {
    const { result } = renderHook(() => useGlobalSearch());
    expect(result.current.query).toBe('');
    expect(result.current.results).toEqual([]);
    expect(result.current.status).toBe('idle');
    expect(result.current.error).toBeNull();
  });
});

describe('useGlobalSearch — empty / whitespace query', () => {
  it('stays idle when query is empty string', async () => {
    const { result } = renderHook(() => useGlobalSearch());

    act(() => { result.current.setQuery(''); });
    await flushAll();

    expect(mockSearchTasks).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });

  it('resets results and stays idle when query is cleared', async () => {
    mockSearchTasks.mockResolvedValue(makeSearchResponse(['Deploy app']));

    const { result } = renderHook(() => useGlobalSearch());

    // Set a query and wait for it to resolve
    act(() => { result.current.setQuery('deploy'); });
    await flushAll();

    expect(result.current.results).toHaveLength(1);

    // Clear the query
    act(() => { result.current.setQuery(''); });
    await flushAll();

    expect(result.current.results).toEqual([]);
    expect(result.current.status).toBe('idle');
  });
});

describe('useGlobalSearch — debounce', () => {
  it('does not fire request before debounce window elapses', async () => {
    const { result } = renderHook(() => useGlobalSearch());

    act(() => { result.current.setQuery('de'); });
    // Advance only 100ms — debounce hasn't fired yet
    act(() => { vi.advanceTimersByTime(100); });

    expect(mockSearchTasks).not.toHaveBeenCalled();
  });

  it('fires a request after 250ms debounce', async () => {
    mockSearchTasks.mockResolvedValue(makeSearchResponse(['Deploy app']));

    const { result } = renderHook(() => useGlobalSearch());
    act(() => { result.current.setQuery('deploy'); });
    await flushAll();

    expect(mockSearchTasks).toHaveBeenCalledTimes(1);
    expect(mockSearchTasks).toHaveBeenCalledWith('deploy', MOST_SHOWN + 1, expect.any(AbortSignal));
    expect(api.searchArtifacts).toHaveBeenCalledWith('deploy', MOST_SHOWN + 1, expect.any(AbortSignal));
  });
});

describe('useGlobalSearch — loading status', () => {
  it('sets status to loading while request is in flight', async () => {
    let resolvePromise!: (value: SearchResponse) => void;
    mockSearchTasks.mockReturnValue(
      new Promise<SearchResponse>((r) => { resolvePromise = r; })
    );

    const { result } = renderHook(() => useGlobalSearch());
    act(() => { result.current.setQuery('deploy'); });

    // Advance timers to fire the debounce but don't flush microtasks yet
    act(() => { vi.advanceTimersByTime(300); });

    // At this point the request was issued but not yet resolved
    expect(result.current.status).toBe('loading');

    // Resolve it
    await act(async () => {
      resolvePromise(makeSearchResponse([]));
      await vi.runAllTimersAsync();
    });

    expect(result.current.status).toBe('idle');
  });
});

describe('useGlobalSearch — error handling', () => {
  it('sets status to error when request fails', async () => {
    mockSearchTasks.mockRejectedValue(new Error('Network error'));

    const { result } = renderHook(() => useGlobalSearch());
    act(() => { result.current.setQuery('deploy'); });
    await flushAll();

    expect(result.current.status).toBe('error');
    expect(result.current.error?.message).toBe('Network error');
    expect(result.current.results).toEqual([]);
  });

  it('does not set error status for AbortError (stale request)', async () => {
    const abortErr = new Error('AbortError');
    abortErr.name = 'AbortError';
    mockSearchTasks.mockRejectedValue(abortErr);

    const { result } = renderHook(() => useGlobalSearch());
    act(() => { result.current.setQuery('d'); });
    await flushAll();

    expect(result.current.status).not.toBe('error');
    expect(result.current.error).toBeNull();
  });
});

describe('useGlobalSearch — AbortController cancellation', () => {
  it('passes an AbortSignal to searchTasks', async () => {
    mockSearchTasks.mockResolvedValue(makeSearchResponse([]));

    const { result } = renderHook(() => useGlobalSearch());
    act(() => { result.current.setQuery('deploy'); });
    await flushAll();

    expect(mockSearchTasks).toHaveBeenCalled();
    const [,, signal] = mockSearchTasks.mock.calls[0];
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it('populates results on successful response', async () => {
    mockSearchTasks.mockResolvedValue(makeSearchResponse(['Deploy app', 'Deploy docs']));

    const { result } = renderHook(() => useGlobalSearch());
    act(() => { result.current.setQuery('deploy'); });
    await flushAll();

    expect(result.current.results).toHaveLength(2);
    expect(result.current.results[0].task.title).toBe('Deploy app');
    expect(result.current.status).toBe('idle');
  });
});

describe('useGlobalSearch — documents', () => {
  const FOUND = { artifact: { id: 'a1', name: 'deploy.md', createdBy: 'Iris', createdAt: '', producer: null }, spaceId: 's2', spaceName: 'Beta' };

  it('brings them with the issues, both at once', async () => {
    let answer!: (found: { results: ArtifactFound[] }) => void;
    mockSearchTasks.mockResolvedValue(makeSearchResponse(['Deploy app']));
    vi.mocked(api.searchArtifacts).mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const { result } = renderHook(() => useGlobalSearch());
    act(() => { result.current.setQuery('deploy'); });
    await flushAll();
    expect([result.current.results, result.current.status]).toEqual([[], 'loading']);
    await act(async () => answer({ results: [FOUND] }));
    expect([result.current.results.length, result.current.artifacts]).toEqual([1, [FOUND]]);
  });

  it('with an error, and with nothing to look for, leaves none', async () => {
    mockSearchTasks.mockResolvedValue(makeSearchResponse([]));
    vi.mocked(api.searchArtifacts).mockResolvedValue({ results: [FOUND] });
    const { result } = renderHook(() => useGlobalSearch());
    const look = async (query: string) => { act(() => { result.current.setQuery(query); }); await flushAll(); };
    await look('deploy');
    vi.mocked(api.searchArtifacts).mockRejectedValueOnce(new Error('down'));
    await look('deploy docs');
    expect([result.current.artifacts, result.current.status]).toEqual([[], 'error']);
    await look('deploy');
    expect(result.current.artifacts).toEqual([FOUND]);
    await look('');
    expect(result.current.artifacts).toEqual([]);
  });
});

describe('useGlobalSearch — settled', () => {
  it('is false from the first key until what is shown is of the current query', async () => {
    mockSearchTasks.mockResolvedValue(makeSearchResponse(['Deploy app']));
    const { result } = renderHook(() => useGlobalSearch());
    expect(result.current.settled).toBe(true);
    act(() => { result.current.setQuery('deploy'); });
    expect(result.current.settled).toBe(false);
    await flushAll();
    expect(result.current.settled).toBe(true);

    mockSearchTasks.mockRejectedValue(new Error('down'));
    act(() => { result.current.setQuery('deploy docs'); });
    expect(result.current.settled).toBe(false);
    await flushAll();
    expect(result.current.settled).toBe(true);
    // Those on screen were of the other query.
    expect(result.current.results).toEqual([]);
  });
});
