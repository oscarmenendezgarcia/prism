/**
 * useGlobalSearch — cross-space search hook, of issues and documents.
 *
 * Owns query state, applies 250 ms debounce, aborts stale in-flight requests
 * via AbortController, and exposes typed results + status.
 *
 * ADR-1 (global-search): reuses useDebounce (already in codebase at 200 ms
 * default, overridden here to 250 ms per spec).
 */

import { useState, useEffect } from 'react';
import { useDebounce } from '@/hooks/useDebounce';
import { searchArtifacts, searchTasks } from '@/api/client';
import type { ArtifactFound, SearchResult } from '@/types';

export type SearchStatus = 'idle' | 'loading' | 'error';

/** What the last search to answer found. It stays until the next one does, so that the screen does not blink. */
interface Answer {
  /** Its query. Empty: none yet. */
  searched:  string;
  /** Ranked issues: one over MOST_SHOWN when there are more. */
  results:   SearchResult[];
  /** The documents, as many at most. */
  artifacts: ArtifactFound[];
  /** Why it failed, if it did. */
  error:     Error | null;
}

const NO_ANSWER: Answer = { searched: '', results: [], artifacts: [], error: null };

export interface GlobalSearchState extends Answer {
  /** Current (live) query string. */
  query:    string;
  /** Update the search query. */
  setQuery: (q: string) => void;
  /** Current request lifecycle status. */
  status:   SearchStatus;
  /** The answer is of the current query: nothing is on its way. */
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
  const [query,     setQuery]   = useState('');
  const [answer,    setAnswer]  = useState<Answer>(NO_ANSWER);
  const [isLoading, setLoading] = useState(false);

  const debouncedQuery = useDebounce(query, DEBOUNCE_MS);

  useEffect(() => {
    const trimmed = debouncedQuery.trim();

    // Empty query → reset to idle without firing a request.
    if (!trimmed) {
      setAnswer(NO_ANSWER);
      setLoading(false);
      return;
    }

    setLoading(true);
    const controller = new AbortController();
    const settle = (next: Answer) => { setAnswer(next); setLoading(false); };

    // Both at once on the screen: what is under a finger or the arrows does not move a moment later.
    Promise.all([
      searchTasks(trimmed, MOST_SHOWN + 1, controller.signal),
      searchArtifacts(trimmed, MOST_SHOWN + 1, controller.signal),
    ])
      .then(([issues, documents]) => settle({ searched: trimmed, results: issues.results, artifacts: documents.results, error: null }))
      .catch((err: unknown) => {
        // AbortError is expected when a newer query supersedes this one — ignore it.
        if (err instanceof Error && err.name === 'AbortError') return;
        const error = err instanceof Error ? err : new Error(String(err));
        console.error('[useGlobalSearch] fetch error:', error.message);
        // The ones on screen were of another query.
        settle({ ...NO_ANSWER, searched: trimmed, error });
      });

    // Cancels the request when a newer query comes, or the hook unmounts.
    return () => controller.abort();
  }, [debouncedQuery]);

  const { searched, error } = answer;
  return { query, setQuery, ...answer, status: isLoading ? 'loading' : error ? 'error' : 'idle', settled: searched === query.trim() };
}
