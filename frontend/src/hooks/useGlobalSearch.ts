/**
 * useGlobalSearch — cross-space search hook, of issues and documents.
 *
 * Owns query state, applies 250 ms debounce, aborts stale in-flight requests
 * via AbortController, and exposes typed results + status.
 *
 * ADR-1 (global-search): reuses useDebounce (already in codebase at 200 ms
 * default, overridden here to 250 ms per spec).
 */

import { useState, useEffect, useRef } from 'react';
import { useDebounce } from '@/hooks/useDebounce';
import { searchArtifacts, searchTasks } from '@/api/client';
import type { ArtifactFound, SearchResult } from '@/types';

export type SearchStatus = 'idle' | 'loading' | 'error';

export interface GlobalSearchState {
  /** Current (live) query string. */
  query:    string;
  /** Update the search query. */
  setQuery: (q: string) => void;
  /** Ranked issues from the latest completed search: one over MOST_SHOWN when there are more. */
  results:  SearchResult[];
  /** The documents of that same search, as many at most. */
  artifacts: ArtifactFound[];
  /** Current request lifecycle status. */
  status:   SearchStatus;
  /** Non-null when status === 'error'. */
  error:    Error | null;
  /** The query the results, or the error, are of. Empty: none yet. */
  searched: string;
  /** They are of the current query: nothing is on its way. */
  settled:  boolean;
}

const DEBOUNCE_MS = 250;

/** How many of each kind are shown. One more is asked for, to know whether there are. */
export const MOST_SHOWN = 20;

/**
 * Global search hook with debouncing and in-flight cancellation.
 *
 * @returns {GlobalSearchState}
 */
export function useGlobalSearch(): GlobalSearchState {
  const [query,   setQuery]   = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactFound[]>([]);
  const [status,  setStatus]  = useState<SearchStatus>('idle');
  const [error,   setError]   = useState<Error | null>(null);
  const [searched, setSearched] = useState('');

  const debouncedQuery = useDebounce(query, DEBOUNCE_MS);

  // Ref to the current AbortController so we can cancel stale requests.
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const trimmed = debouncedQuery.trim();

    // Empty query → reset to idle without firing a request.
    if (!trimmed) {
      abortRef.current?.abort();
      abortRef.current = null;
      setResults([]);
      setArtifacts([]);
      setSearched('');
      setStatus('idle');
      setError(null);
      return;
    }

    // Cancel any previously in-flight request before issuing a new one.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus('loading');
    setError(null);

    // Both at once on the screen: what is under a finger or the arrows does not move a moment later.
    Promise.all([
      searchTasks(trimmed, MOST_SHOWN + 1, controller.signal),
      searchArtifacts(trimmed, MOST_SHOWN + 1, controller.signal),
    ])
      .then(([issues, documents]) => {
        setResults(issues.results);
        setArtifacts(documents.results);
        setSearched(trimmed);
        setStatus('idle');
      })
      .catch((err: unknown) => {
        // AbortError is expected when a newer query supersedes this one — ignore it.
        if (err instanceof Error && err.name === 'AbortError') return;
        const wrapped = err instanceof Error ? err : new Error(String(err));
        console.error('[useGlobalSearch] fetch error:', wrapped.message);
        // The ones on screen were of another query.
        setResults([]);
        setArtifacts([]);
        setError(wrapped);
        setSearched(trimmed);
        setStatus('error');
      });

    return () => {
      controller.abort();
    };
  }, [debouncedQuery]);

  // Abort any in-flight request when the hook unmounts.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return { query, setQuery, results, artifacts, status, error, searched, settled: searched === query.trim() };
}
