import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * DependsOnSection — "Depends on" field in TaskDetailPanel.
 *
 * Shows the list of dependency tasks with their column status.
 * [+] button opens an inline FTS search to add deps.
 * [×] button removes a dep.
 * Calls PUT /tasks/:id with merged/filtered dependsOn.
 *
 * Read-only when the issue is done.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { apiFetch, getTasksByIds, updateTask } from '@/api/client';
// Column pill styles
const COLUMN_PILL_CLASS = {
    'todo': 'bg-info/[0.12] text-info',
    'in-progress': 'bg-warning/[0.12] text-warning',
    'done': 'bg-success/[0.12] text-success',
};
export function DependsOnSection({ spaceId, taskId, dependsOn, disabled = false, loading = false, onUpdated, }) {
    const tasks = useAppStore((s) => s.tasks);
    const boardVersion = useAppStore((s) => s.boardVersion);
    const showToast = useAppStore((s) => s.showToast);
    const statuses = useAppStore((s) => s.spaces.find((sp) => sp.id === spaceId)?.statuses) ?? [];
    const [searchOpen, setSearchOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [mutating, setMutating] = useState(false);
    const searchRef = useRef(null);
    const abortRef = useRef(null);
    const [notLoaded, setNotLoaded] = useState([]);
    // Build a task → { title, status } lookup straight from the board's columns —
    // the status is the loop key, so no per-task scan is needed.
    const depTaskMap = new Map();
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
        if (!missing)
            return undefined;
        let current = true;
        void (async () => {
            try {
                const { tasks: found } = await getTasksByIds(spaceId, missing.split(','));
                if (current)
                    setNotLoaded(found);
            }
            catch {
                // It shows by its id until the next change of the board.
            }
        })();
        return () => { current = false; };
    }, [missing, spaceId, boardVersion]);
    for (const t of notLoaded) {
        if (depTaskMap.has(t.id))
            continue;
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
        }
    }, [searchOpen]);
    // FTS search with debounce
    useEffect(() => {
        if (!searchOpen)
            return;
        if (!query.trim()) {
            setResults([]);
            return;
        }
        abortRef.current?.abort();
        abortRef.current = new AbortController();
        const { signal } = abortRef.current;
        const timer = setTimeout(async () => {
            setSearching(true);
            try {
                const res = await apiFetch(`/spaces/${encodeURIComponent(spaceId)}/tasks/search?q=${encodeURIComponent(query.trim())}&limit=10`, { signal });
                if (!signal.aborted) {
                    // Exclude self and already-added deps
                    setResults(res.results.filter(t => t.id !== taskId && !dependsOn.includes(t.id)));
                }
            }
            catch (err) {
                if (err.name !== 'AbortError') {
                    console.error('[DependsOnSection] search error:', err);
                }
            }
            finally {
                if (!signal.aborted)
                    setSearching(false);
            }
        }, 200);
        return () => { clearTimeout(timer); abortRef.current?.abort(); };
    }, [query, searchOpen, spaceId, taskId, dependsOn]);
    const handleAdd = useCallback(async (depId) => {
        if (mutating)
            return;
        setMutating(true);
        const newDeps = [...dependsOn, depId];
        try {
            await updateTask(spaceId, taskId, { dependsOn: newDeps });
            onUpdated(newDeps);
            setSearchOpen(false);
            setQuery('');
        }
        catch (err) {
            const apiErr = err;
            if (apiErr.code === 'CYCLE_DETECTED') {
                showToast('Cannot add: this would create a circular dependency.', 'error');
            }
            else if (apiErr.code === 'DEPENDENCY_NOT_FOUND') {
                showToast('Task not found in this space.', 'error');
            }
            else {
                showToast(`Failed to add dependency: ${apiErr.message || 'Unknown error'}`, 'error');
            }
        }
        finally {
            setMutating(false);
        }
    }, [dependsOn, spaceId, taskId, mutating, onUpdated, showToast]);
    const handleRemove = useCallback(async (depId) => {
        if (mutating)
            return;
        setMutating(true);
        const newDeps = dependsOn.filter(id => id !== depId);
        try {
            await updateTask(spaceId, taskId, { dependsOn: newDeps });
            onUpdated(newDeps);
        }
        catch (err) {
            const apiErr = err;
            showToast(`Failed to remove dependency: ${apiErr.message || 'Unknown error'}`, 'error');
        }
        finally {
            setMutating(false);
        }
    }, [dependsOn, spaceId, taskId, mutating, onUpdated, showToast]);
    return (_jsxs("div", { className: "flex flex-col gap-2", "data-testid": "depends-on-section", children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsx("span", { className: "text-xs text-text-secondary", children: "Depends on" }), !disabled && !searchOpen && (_jsx("button", { type: "button", onClick: () => setSearchOpen(true), "aria-label": "Add dependency", title: "Add dependency", className: "p-2.5 -m-1 flex items-center justify-center rounded text-text-disabled hover:text-text-secondary hover:bg-surface-variant focus:outline-hidden focus:ring-2 focus:ring-primary disabled:opacity-40 disabled:cursor-not-allowed transition-ui duration-fast ease-default", children: _jsx("span", { className: "material-symbols-outlined text-[14px] leading-none", "aria-hidden": "true", children: "add" }) }))] }), dependsOn.length === 0 ? (_jsx("p", { className: "text-[12px] text-text-disabled italic", children: loading ? 'Loading…' : 'No dependencies' })) : (_jsx("ul", { className: "flex flex-col gap-1", "aria-label": "Dependencies", children: dependsOn.map((depId) => {
                    const dep = depTaskMap.get(depId);
                    return (_jsxs("li", { className: "flex items-center gap-2 px-2 py-1.5 rounded-lg bg-surface/50 border border-border/30", "data-testid": "dep-item", children: [dep ? (_jsxs(_Fragment, { children: [_jsx("span", { className: `text-[9px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${COLUMN_PILL_CLASS[dep.category]}`, "aria-label": `Status: ${dep.statusName}`, children: dep.statusName }), _jsxs("span", { className: "flex-1 text-xs text-text-secondary truncate", title: dep.title, children: [dep.key && _jsx("span", { className: "font-mono mr-1", children: dep.key }), dep.title] })] })) : (_jsx("span", { className: "flex-1 text-xs text-text-disabled font-mono truncate", children: depId })), !disabled && (_jsx("button", { type: "button", onClick: () => handleRemove(depId), disabled: mutating, "aria-label": `Remove dependency ${dep?.title ?? depId}`, className: "shrink-0 text-text-disabled hover:text-error transition-colors disabled:opacity-40", "data-testid": "remove-dep-btn", children: _jsx("span", { className: "material-symbols-outlined text-[14px] leading-none", "aria-hidden": "true", children: "close" }) }))] }, depId));
                }) })), searchOpen && !disabled && (_jsxs("div", { className: "flex flex-col gap-1 mt-1", "data-testid": "dep-search", children: [_jsxs("div", { className: "relative", children: [_jsx("input", { ref: searchRef, "data-escape-local": true, type: "text", value: query, onChange: (e) => setQuery(e.target.value), onKeyDown: (e) => { if (e.key === 'Escape') {
                                    setSearchOpen(false);
                                    setQuery('');
                                } }, placeholder: "Search tasks to add\u2026", className: "w-full px-3 py-2 rounded-lg bg-surface/60 border border-border/40 text-sm text-text-primary placeholder:text-text-tertiary/50 focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/60 transition-ui duration-fast ease-default", "aria-label": "Search tasks to add as dependency" }), searching && (_jsx("span", { className: "material-symbols-outlined text-[14px] text-text-disabled absolute right-3 top-1/2 -translate-y-1/2 animate-spin", "aria-hidden": "true", children: "progress_activity" }))] }), results.length > 0 && (_jsx("ul", { className: "flex flex-col gap-0.5 max-h-[200px] overflow-y-auto border border-border/30 rounded-lg bg-surface-elevated shadow-md", role: "listbox", "aria-label": "Search results", children: results.map((t) => {
                            const known = depTaskMap.get(t.id);
                            return (_jsx("li", { role: "option", "aria-selected": false, children: _jsxs("button", { type: "button", onClick: () => handleAdd(t.id), disabled: mutating, className: "w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-surface-variant transition-colors disabled:opacity-50", "data-testid": "search-result-item", children: [_jsx("span", { className: `text-[9px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap shrink-0 ${COLUMN_PILL_CLASS[known?.category ?? t.category ?? 'todo']}`, children: known?.statusName ?? statuses.find((s) => s.id === t.statusId)?.name ?? t.statusId }), _jsxs("span", { className: "text-xs text-text-primary truncate", children: [t.key && _jsx("span", { className: "font-mono mr-1", children: t.key }), t.title] })] }) }, t.id));
                        }) })), !searching && query.trim() && results.length === 0 && (_jsx("p", { className: "text-xs text-text-disabled px-1", children: "No tasks found" })), _jsx("button", { type: "button", onClick: () => { setSearchOpen(false); setQuery(''); }, className: "text-[11px] text-text-secondary hover:text-text-primary self-start transition-colors", children: "Cancel" })] }))] }));
}
