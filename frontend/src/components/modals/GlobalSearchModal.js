import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * GlobalSearchModal — cross-space task search (⌘K / Ctrl+K).
 *
 * Layout: text input at top (auto-focused), results list below with:
 *   - task title, truncated description preview
 *   - spaceName badge + column badge
 *
 * States: empty, loading, error, results, no-results.
 * Arrow Up/Down moves selection; Enter activates; Escape closes (shared Modal).
 *
 * ADR-1 (global-search): uses shared <Modal> for portal, backdrop, Escape, focus trap.
 */
import React, { useEffect, useRef, useCallback, useId } from 'react';
import { Modal } from '@/components/shared/Modal';
import { useGlobalSearch } from '@/hooks/useGlobalSearch';
import { useAppStore } from '@/stores/useAppStore';
// ---------------------------------------------------------------------------
// Column display helpers
// ---------------------------------------------------------------------------
const COLUMN_COLORS = {
    'todo': 'text-text-secondary bg-surface-variant',
    'in-progress': 'text-primary bg-primary/10',
    'done': 'text-success bg-success/10',
};
function ResultItem({ result, selected, onSelect, id }) {
    const { task, spaceId, spaceName, column } = result;
    const colLabel = useAppStore((s) => s.spaces.find((sp) => sp.id === spaceId)?.statuses?.find((st) => st.id === task.statusId)?.name) ?? column;
    const colColor = COLUMN_COLORS[task.category ?? column] ?? 'text-text-secondary bg-surface-variant';
    return (_jsxs("li", { id: id, role: "option", "aria-selected": selected, onClick: onSelect, className: `flex flex-col gap-1 px-4 py-3 cursor-pointer transition-ui duration-fast border-b border-border/50 last:border-b-0 ${selected ? 'bg-primary/10' : 'hover:bg-surface-variant'}`, children: [_jsxs("div", { className: "flex items-center justify-between gap-3", children: [_jsxs("span", { className: "text-sm font-medium text-text-primary truncate flex-1", children: [task.key && _jsx("span", { className: "font-mono text-xs text-text-secondary mr-2", children: task.key }), task.title] }), _jsxs("div", { className: "flex items-center gap-1.5 shrink-0", children: [_jsx("span", { className: "text-xs px-1.5 py-0.5 rounded-full bg-surface-elevated border border-border text-text-secondary font-medium", children: spaceName }), _jsx("span", { className: `text-xs px-1.5 py-0.5 rounded-full font-medium ${colColor}`, children: colLabel })] })] }), task.description && (_jsx("p", { className: "text-xs text-text-secondary line-clamp-1", children: task.description }))] }));
}
export function GlobalSearchModal({ open, onClose }) {
    const { query, setQuery, results, status, error } = useGlobalSearch();
    const [selectedIndex, setSelectedIndex] = React.useState(0);
    const setActiveSpace = useAppStore((s) => s.setActiveSpace);
    const openDetailPanel = useAppStore((s) => s.openDetailPanel);
    const loadBoard = useAppStore((s) => s.loadBoard);
    const inputRef = useRef(null);
    const listRef = useRef(null);
    const titleId = useId();
    // Auto-focus input and reset state when modal opens.
    useEffect(() => {
        if (open) {
            setQuery('');
            setSelectedIndex(0);
            // Slight delay to let the Modal animation settle before focusing.
            const timer = setTimeout(() => inputRef.current?.focus(), 50);
            return () => clearTimeout(timer);
        }
    }, [open, setQuery]);
    // Reset selection when results change.
    useEffect(() => {
        setSelectedIndex(0);
    }, [results]);
    // Scroll selected item into view.
    useEffect(() => {
        if (!listRef.current)
            return;
        const selected = listRef.current.querySelector('[aria-selected="true"]');
        selected?.scrollIntoView({ block: 'nearest' });
    }, [selectedIndex]);
    const activateResult = useCallback(async (result) => {
        onClose();
        // Switch to the result's space if needed, then load board + open detail.
        setActiveSpace(result.spaceId);
        await loadBoard();
        openDetailPanel(result.task);
    }, [onClose, setActiveSpace, loadBoard, openDetailPanel]);
    const handleKeyDown = useCallback((e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIndex((i) => Math.min(i + 1, results.length - 1));
        }
        else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIndex((i) => Math.max(i - 1, 0));
        }
        else if (e.key === 'Enter' && results.length > 0) {
            e.preventDefault();
            activateResult(results[selectedIndex]);
        }
    }, [results, selectedIndex, activateResult]);
    const listboxId = `${titleId}-listbox`;
    // Render
    const showResults = results.length > 0;
    const showNoMatch = status === 'idle' && query.trim().length > 0 && results.length === 0;
    const showLoading = status === 'loading';
    const showError = status === 'error';
    return (_jsxs(Modal, { open: open, onClose: onClose, labelId: titleId, className: "max-w-[560px]", children: [_jsxs("div", { className: "flex items-center gap-3 px-4 py-3 border-b border-border", children: [_jsx("span", { className: "material-symbols-outlined text-text-secondary text-[20px] leading-none shrink-0", "aria-hidden": "true", children: "search" }), _jsx("input", { ref: inputRef, id: titleId, type: "search", autoComplete: "off", spellCheck: false, placeholder: "Search tasks\u2026", value: query, onChange: (e) => setQuery(e.target.value), onKeyDown: handleKeyDown, "aria-label": "Search tasks across all spaces", "aria-controls": listboxId, "aria-activedescendant": showResults ? `${listboxId}-item-${selectedIndex}` : undefined, "aria-autocomplete": "list", role: "combobox", "aria-expanded": showResults, className: "flex-1 bg-transparent text-text-primary placeholder:text-text-tertiary text-sm focus:outline-none" }), showLoading && (_jsx("span", { className: "inline-block w-4 h-4 rounded-full border-2 border-text-disabled border-t-primary animate-spin shrink-0", "aria-label": "Loading results\u2026", role: "status" })), _jsx("kbd", { className: "hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-text-disabled border border-border rounded shrink-0", children: "ESC" })] }), _jsxs("ul", { ref: listRef, id: listboxId, role: "listbox", "aria-label": "Search results", className: "overflow-y-auto max-h-[360px]", children: [showResults && results.map((result, i) => (_jsx(ResultItem, { id: `${listboxId}-item-${i}`, result: result, selected: i === selectedIndex, onSelect: () => activateResult(result) }, result.task.id))), showNoMatch && (_jsxs("li", { className: "px-4 py-8 text-center text-sm text-text-secondary", "aria-live": "polite", children: ["No matches for", ' ', _jsxs("span", { className: "font-medium text-text-primary", children: ["\"", query.trim(), "\""] })] })), showError && (_jsx("li", { className: "px-4 py-8 text-center text-sm text-error", "aria-live": "assertive", children: error?.message ?? 'Search failed. Please try again.' })), !query.trim() && (_jsx("li", { className: "px-4 py-6 text-center text-xs text-text-disabled", children: "Type to search across all spaces" }))] }), showResults && (_jsxs("div", { className: "flex items-center gap-3 px-4 py-2 border-t border-border text-[11px] text-text-disabled", children: [_jsxs("span", { children: [_jsx("kbd", { className: "font-mono", children: "\u2191\u2193" }), " navigate"] }), _jsxs("span", { children: [_jsx("kbd", { className: "font-mono", children: "\u21B5" }), " open"] }), _jsxs("span", { children: [_jsx("kbd", { className: "font-mono", children: "esc" }), " close"] })] }))] }));
}
