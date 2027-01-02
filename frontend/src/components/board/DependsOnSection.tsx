/**
 * DependsOnSection — "Depends on" field in TaskDetailPanel.
 *
 * Shows the list of dependency tasks with their column status. An issue with none has it once it is asked
 * for under its fields, with the search open.
 * [+] button opens an inline FTS search to add deps.
 * [×] button removes a dep.
 * Calls PUT /tasks/:id with merged/filtered dependsOn.
 *
 * Read-only when the issue is done, and for whoever can only read.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { apiFetch, getTasksByIds, updateTask } from '@/api/client';
import type { Status, StatusCategory, Task } from '@/types';
import { Button } from '@/components/shared/Button';
import { keepFieldFocus } from '@/utils/touch';

// Column pill styles
const COLUMN_PILL_CLASS: Record<StatusCategory, string> = {
  'todo':        'bg-info/[0.12] text-info',
  'in-progress': 'bg-warning/[0.12] text-warning',
  'done':        'bg-success/[0.12] text-success',
};

interface DepTask {
  id: string;
  key?: string;
  title: string;
  category: StatusCategory;
  statusName: string;
}

interface DependsOnSectionProps {
  spaceId: string;
  taskId: string;
  dependsOn: string[];
  disabled?: boolean;
  /** It appears to look for one. */
  startsSearching?: boolean;
  /** The search was left, and it depends on nothing. */
  onLeave?: () => void;
  /** Called after a successful update so the parent can refresh. */
  onUpdated: (newDependsOn: string[]) => void;
}

export function DependsOnSection({
  spaceId,
  taskId,
  dependsOn,
  disabled = false,
  startsSearching = false,
  onLeave,
  onUpdated,
}: DependsOnSectionProps) {
  const tasks = useAppStore((s) => s.tasks);
  const boardVersion = useAppStore((s) => s.boardVersion);
  const showToast = useAppStore((s) => s.showToast);
  const statuses: Status[] = useAppStore((s) => s.spaces.find((sp) => sp.id === spaceId)?.statuses) ?? [];

  const [searchOpen,   setSearchOpen]   = useState(startsSearching);
  const [query,        setQuery]        = useState('');
  const [results,      setResults]      = useState<Task[]>([]);
  /** What the results are of: until they are of what is written, nothing is said of how many there are. */
  const [answered,     setAnswered]     = useState('');
  const [searching,    setSearching]    = useState(false);
  const [mutating,     setMutating]     = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const abortRef  = useRef<AbortController | null>(null);
  const addRef    = useRef<HTMLButtonElement>(null);
  const searchBlock = useRef<HTMLDivElement>(null);
  /** What a screen reader says of the last one added or removed. */
  const [news, setNews] = useState('');
  const [notLoaded, setNotLoaded] = useState<Task[]>([]);

  // Build a task → { title, status } lookup straight from the board's columns —
  // the status is the loop key, so no per-task scan is needed.
  const depTaskMap = new Map<string, DepTask>();
  for (const [statusId, list] of Object.entries(tasks)) {
    for (const t of list) {
      depTaskMap.set(t.id, {
        id: t.id,
        key: t.key,
        title: t.title,
        category: t.category ?? 'todo',
        statusName: statuses.find((s) => s.id === statusId)?.name ?? statusId,
      });
    }
  }

  // A dependency may well not be among the cards loaded, and it still has a name and a status.
  const missing = dependsOn.filter((id) => !depTaskMap.has(id)).join(',');
  useEffect(() => {
    if (!missing) return undefined;
    let current = true;
    void (async () => {
      try {
        const { tasks: found } = await getTasksByIds(spaceId, missing.split(','));
        if (current) setNotLoaded(found);
      } catch {
        // It shows by its id until the next change of the board.
      }
    })();
    return () => { current = false; };
  }, [missing, spaceId, boardVersion]);
  for (const t of notLoaded) {
    if (depTaskMap.has(t.id)) continue;
    depTaskMap.set(t.id, {
      id: t.id,
      key: t.key,
      title: t.title,
      category: t.category ?? 'todo',
      statusName: statuses.find((s) => s.id === t.statusId)?.name ?? t.statusId ?? '',
    });
  }

  // Focus search input when opened
  useEffect(() => {
    if (searchOpen) {
      searchRef.current?.focus();
      setQuery('');
      setResults([]);
      setAnswered('');
    }
  }, [searchOpen]);

  // On a phone, what is found would be under the keyboard.
  useEffect(() => {
    if (results.length > 0) searchBlock.current?.scrollIntoView?.({ block: 'nearest' });
  }, [results]);

  // FTS search with debounce
  useEffect(() => {
    if (!searchOpen) return;
    // What was on its way was cancelled, and says nothing when it ends.
    if (!query.trim()) { setResults([]); setAnswered(''); setSearching(false); return; }

    abortRef.current?.abort();
    abortRef.current = new AbortController();
    const { signal } = abortRef.current;

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch<{ results: Task[]; total: number }>(
          `/spaces/${encodeURIComponent(spaceId)}/tasks/search?q=${encodeURIComponent(query.trim())}&limit=10`,
          { signal }
        );
        if (!signal.aborted) {
          // Exclude self and already-added deps
          setResults(res.results.filter(t => t.id !== taskId && !dependsOn.includes(t.id)));
          setAnswered(query.trim());
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          console.error('[DependsOnSection] search error:', err);
        }
      } finally {
        if (!signal.aborted) setSearching(false);
      }
    }, 200);

    return () => { clearTimeout(timer); abortRef.current?.abort(); };
  }, [query, searchOpen, spaceId, taskId, dependsOn]);

  // What was pressed goes: the keyboard stays here. Once the button is back, which is not by the next frame.
  const [finished, setFinished] = useState(0);
  const focusAdd = () => setFinished((n) => n + 1);
  useEffect(() => { if (finished > 0) addRef.current?.focus(); }, [finished]);

  const leaveSearch = () => {
    setSearchOpen(false);
    setQuery('');
    if (dependsOn.length > 0) focusAdd();
    else onLeave?.();
  };

  const handleAdd = useCallback(async (depId: string) => {
    if (mutating) return;
    setMutating(true);
    const newDeps = [...dependsOn, depId];
    try {
      await updateTask(spaceId, taskId, { dependsOn: newDeps });
      onUpdated(newDeps);
      setSearchOpen(false);
      setQuery('');
      setNews('Dependency added');
      focusAdd();
    } catch (err) {
      const apiErr = err as { code?: string; message?: string };
      if (apiErr.code === 'CYCLE_DETECTED') {
        showToast('Cannot add: this would create a circular dependency.', 'error');
      } else if (apiErr.code === 'DEPENDENCY_NOT_FOUND') {
        showToast('Issue not found in this space.', 'error');
      } else {
        showToast(`Failed to add dependency: ${apiErr.message || 'Unknown error'}`, 'error');
      }
    } finally {
      setMutating(false);
    }
  }, [dependsOn, spaceId, taskId, mutating, onUpdated, showToast]);

  const handleRemove = useCallback(async (depId: string) => {
    if (mutating) return;
    setMutating(true);
    const newDeps = dependsOn.filter(id => id !== depId);
    try {
      await updateTask(spaceId, taskId, { dependsOn: newDeps });
      onUpdated(newDeps);
      setNews('Dependency removed');
      focusAdd();
    } catch (err) {
      const apiErr = err as { code?: string; message?: string };
      showToast(`Failed to remove dependency: ${apiErr.message || 'Unknown error'}`, 'error');
    } finally {
      setMutating(false);
    }
  }, [dependsOn, spaceId, taskId, mutating, onUpdated, showToast]);

  const isAnswered = query.trim() !== '' && answered === query.trim();
  const found = !isAnswered ? '' : results.length === 1 ? '1 issue found' : `${results.length} issues found`;

  return (
    <div className="flex flex-col gap-2" data-testid="depends-on-section">
      <p role="status" className="sr-only">{searchOpen ? found : news}</p>
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="text-xs text-text-secondary">
          Depends on
        </span>
        {!disabled && !searchOpen && (
          <button
            ref={addRef}
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Add dependency"
            title="Add dependency"
            className="p-2.5 -m-1 max-sm:touch-hit max-sm:touch-hit-up flex items-center justify-center rounded text-text-secondary hover:text-text-primary hover:bg-surface-variant focus:outline-hidden focus:ring-2 focus:ring-primary disabled:opacity-40 disabled:cursor-not-allowed transition-ui duration-fast ease-default"
          >
            <span className="material-symbols-outlined text-[14px] leading-none" aria-hidden="true">add</span>
          </button>
        )}
      </div>

      {/* Dep list */}
      {dependsOn.length === 0 ? (
        !searchOpen && <p className="text-[12px] text-text-tertiary italic">No dependencies</p>
      ) : (
        <ul className="flex flex-col gap-1" aria-label="Dependencies">
          {dependsOn.map((depId) => {
            const dep = depTaskMap.get(depId);
            return (
              <li
                key={depId}
                className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-surface/50 border border-border/30"
                data-testid="dep-item"
              >
                {dep ? (
                  <>
                    <span
                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${COLUMN_PILL_CLASS[dep.category]}`}
                      aria-label={`Status: ${dep.statusName}`}
                    >
                      {dep.statusName}
                    </span>
                    <span className="flex-1 text-xs text-text-secondary truncate" title={dep.title}>
                      {dep.key && <span className="font-mono mr-1">{dep.key}</span>}
                      {dep.title}
                    </span>
                  </>
                ) : (
                  <span className="flex-1 text-xs text-text-tertiary font-mono truncate">{depId}</span>
                )}
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => handleRemove(depId)}
                    disabled={mutating}
                    aria-label={`Remove dependency ${dep?.title ?? depId}`}
                    className="shrink-0 max-sm:touch-hit-end max-sm:touch-hit-flat text-text-secondary hover:text-error transition-colors disabled:opacity-40"
                    data-testid="remove-dep-btn"
                  >
                    <span className="material-symbols-outlined text-[14px] leading-none" aria-hidden="true">close</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Search input */}
      {searchOpen && !disabled && (
        <div
          ref={searchBlock}
          data-escape-local
          onKeyDown={(e) => { if (e.key === 'Escape') leaveSearch(); }}
          className="flex flex-col gap-1 mt-1"
          data-testid="dep-search"
        >
          {/* A label, so that its thumb's zone on the phone focuses the field. */}
          <label className="relative block max-sm:touch-hit" onMouseDown={keepFieldFocus}>
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search issues to add…"
              className="w-full px-3 py-2 rounded-lg bg-surface/60 border border-border/40 text-sm text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/60 transition-ui duration-fast ease-default"
              aria-label="Search issues to add as dependency"
            />
            {searching && (
              <span className="material-symbols-outlined text-[14px] text-text-disabled absolute right-3 top-1/2 -translate-y-1/2 animate-spin pointer-events-none" aria-hidden="true">
                progress_activity
              </span>
            )}
          </label>

          {results.length > 0 && (
            <ul className="flex flex-col gap-0.5 max-h-[200px] overflow-y-auto border border-border/30 rounded-lg bg-surface-elevated shadow-md" aria-label="Search results">
              {results.map((t) => {
                const known = depTaskMap.get(t.id);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => handleAdd(t.id)}
                      disabled={mutating}
                      className="w-full flex items-center gap-2 max-sm:min-h-touch px-3 py-2 text-left hover:bg-surface-variant transition-colors disabled:opacity-50"
                      data-testid="search-result-item"
                    >
                      <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap shrink-0 ${COLUMN_PILL_CLASS[known?.category ?? t.category ?? 'todo']}`}>
                        {known?.statusName ?? statuses.find((s) => s.id === t.statusId)?.name ?? t.statusId}
                      </span>
                      <span className="text-xs text-text-primary truncate">
                        {t.key && <span className="font-mono mr-1">{t.key}</span>}
                        {t.title}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {isAnswered && results.length === 0 && (
            <p className="text-xs text-text-tertiary px-1">No issues found</p>
          )}

          <Button type="button" variant="ghost" size="sm" onClick={leaveSearch} className="self-start -ml-2 max-sm:touch-hit">Cancel</Button>
        </div>
      )}
    </div>
  );
}
