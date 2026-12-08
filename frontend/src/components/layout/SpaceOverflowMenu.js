import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * SpaceOverflowMenu — "+N" overflow trigger + portal dropdown for hidden spaces.
 *
 * Behaviour:
 *   - Ghost "+N" button that opens a portal dropdown listing overflow spaces.
 *   - Filter input appears when overflow count > filterThreshold (default 6).
 *   - Keyboard navigation: arrows move through items, Enter selects, Escape closes.
 *   - Closes on outside click or Escape.
 *   - data-testid="space-overflow-btn" + data-overflow-count for E2E tests.
 *
 * Reuses the ContextMenu portal/positioning pattern.
 */
import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocalStorage } from '@/hooks/useLocalStorage';
export function SpaceOverflowMenu({ spaces, activeSpaceId, onSelect, onUnpin, filterThreshold = 6, }) {
    // persist dropdown open state across page reloads.
    const [open, setOpen] = useLocalStorage('prism:space-overflow-open', false);
    const [filter, setFilter] = useState('');
    const [focusedIdx, setFocusedIdx] = useState(-1);
    const triggerRef = useRef(null);
    const dropdownRef = useRef(null);
    const filterInputRef = useRef(null);
    const itemRefs = useRef([]);
    const showFilter = spaces.length > filterThreshold;
    const filteredSpaces = filter
        ? spaces.filter((s) => s.name.toLowerCase().includes(filter.toLowerCase()))
        : spaces;
    // ---------------------------------------------------------------------------
    // Open / close helpers
    // ---------------------------------------------------------------------------
    function openDropdown() {
        setOpen(true);
        setFilter('');
        setFocusedIdx(showFilter ? -1 : 0);
    }
    function closeDropdown() {
        setOpen(false);
        setFilter('');
        setFocusedIdx(-1);
        triggerRef.current?.focus();
    }
    function selectSpace(spaceId) {
        onSelect(spaceId);
        closeDropdown();
    }
    // ---------------------------------------------------------------------------
    // Auto-focus filter input or first item when dropdown opens
    // ---------------------------------------------------------------------------
    useEffect(() => {
        if (!open)
            return;
        const timer = setTimeout(() => {
            if (showFilter && filterInputRef.current) {
                filterInputRef.current.focus();
            }
            else if (itemRefs.current[0]) {
                itemRefs.current[0]?.focus();
                setFocusedIdx(0);
            }
        }, 0);
        return () => clearTimeout(timer);
    }, [open, showFilter]);
    // Move DOM focus to match focusedIdx
    useEffect(() => {
        if (!open || focusedIdx < 0)
            return;
        itemRefs.current[focusedIdx]?.focus();
    }, [focusedIdx, open]);
    // ---------------------------------------------------------------------------
    // Close on outside click
    // ---------------------------------------------------------------------------
    useEffect(() => {
        if (!open)
            return;
        const handler = (e) => {
            const target = e.target;
            if (dropdownRef.current && !dropdownRef.current.contains(target) &&
                triggerRef.current && !triggerRef.current.contains(target)) {
                closeDropdown();
            }
        };
        const id = setTimeout(() => document.addEventListener('mousedown', handler), 0);
        return () => {
            clearTimeout(id);
            document.removeEventListener('mousedown', handler);
        };
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    // ---------------------------------------------------------------------------
    // Global Escape listener
    // ---------------------------------------------------------------------------
    useEffect(() => {
        if (!open)
            return;
        const handler = (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                closeDropdown();
            }
        };
        document.addEventListener('keydown', handler, true);
        return () => document.removeEventListener('keydown', handler, true);
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    // ---------------------------------------------------------------------------
    // Reset filtered item refs when filteredSpaces changes
    // ---------------------------------------------------------------------------
    itemRefs.current = filteredSpaces.map((_, i) => itemRefs.current[i] ?? null);
    // ---------------------------------------------------------------------------
    // Keyboard navigation within the dropdown list
    // ---------------------------------------------------------------------------
    const handleListKeyDown = useCallback((e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setFocusedIdx((prev) => Math.min(prev + 1, filteredSpaces.length - 1));
        }
        else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (focusedIdx <= 0) {
                // Wrap back to filter input (if present) or stay at 0
                if (showFilter && filterInputRef.current) {
                    filterInputRef.current.focus();
                    setFocusedIdx(-1);
                }
            }
            else {
                setFocusedIdx((prev) => prev - 1);
            }
        }
    }, [filteredSpaces.length, focusedIdx, showFilter]);
    // Arrow-down on the filter input moves to the first list item.
    // Enter selects the focused item, or — when nothing is focused yet (the user
    // just typed) — the first match, so "filter then Enter" works as expected.
    const handleFilterKeyDown = useCallback((e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (filteredSpaces.length > 0)
                setFocusedIdx(0);
        }
        else if (e.key === 'Enter') {
            const target = focusedIdx >= 0 ? filteredSpaces[focusedIdx] : filteredSpaces[0];
            if (target) {
                e.preventDefault();
                selectSpace(target.id);
            }
        }
    }, [filteredSpaces, focusedIdx]);
    // ---------------------------------------------------------------------------
    // Keep the portal anchored to the trigger while open: a scroll or resize moves
    // the trigger, so force a re-render (position is read from triggerRef below).
    // ---------------------------------------------------------------------------
    const [, forceReposition] = useState(0);
    useEffect(() => {
        if (!open)
            return;
        // Scroll: re-anchor to the sticky tab bar (the trigger only shifts, stays valid).
        const onScroll = () => forceReposition((n) => n + 1);
        // Resize: the whole bar reflows (e.g. crossing into mobile, where panels go
        // full-screen) and the trigger can move or disappear — close instead of
        // re-anchoring, or the portal floats orphaned over other panels.
        const onResize = () => setOpen(false);
        window.addEventListener('scroll', onScroll, true); // capture: catch nested scrollers
        window.addEventListener('resize', onResize);
        return () => {
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', onResize);
        };
    }, [open]);
    // ---------------------------------------------------------------------------
    // Portal position — anchored below the trigger button
    // ---------------------------------------------------------------------------
    const triggerRect = triggerRef.current?.getBoundingClientRect() ?? null;
    const dropdownStyle = triggerRect
        ? {
            position: 'fixed',
            top: triggerRect.bottom + 4,
            left: Math.min(triggerRect.left, window.innerWidth - 296),
            zIndex: 200,
        }
        : { position: 'fixed', top: 0, left: 0, zIndex: 200 };
    return (_jsxs(_Fragment, { children: [_jsxs("button", { ref: triggerRef, type: "button", "aria-label": `Show ${spaces.length} more spaces`, "aria-haspopup": "menu", "aria-expanded": open, "data-testid": "space-overflow-btn", "data-overflow-count": spaces.length, onClick: () => (open ? closeDropdown() : openDropdown()), className: [
                    'flex items-center gap-0.5 pl-3 pr-2 py-1.5 rounded-md text-sm font-medium',
                    'flex-shrink-0 transition-[color,background-color,transform] duration-fast active:scale-95 select-none whitespace-nowrap',
                    'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
                    open
                        ? 'bg-surface-variant text-text-primary'
                        : 'text-text-secondary hover:text-text-primary hover:bg-surface-variant',
                ].join(' '), children: [_jsx("span", { className: "tabular-nums", children: spaces.length }), _jsx("span", { className: [
                            'material-symbols-outlined text-base leading-none transition-transform duration-fast',
                            open ? 'rotate-180' : '',
                        ].join(' '), "aria-hidden": "true", children: "expand_more" })] }), open &&
                createPortal(_jsxs("div", { ref: dropdownRef, style: dropdownStyle, className: "w-[280px] max-w-[90vw] bg-surface-elevated border border-border rounded-md shadow-md overflow-hidden animate-scale-in origin-top-left", children: [showFilter && (_jsx("div", { className: "p-2.5 mb-0.5 border-b border-border", children: _jsxs("div", { className: "relative flex items-center", children: [_jsx("span", { className: "material-symbols-outlined absolute left-3 text-base leading-none text-text-secondary pointer-events-none", "aria-hidden": "true", children: "search" }), _jsx("input", { ref: filterInputRef, type: "text", placeholder: "Search spaces...", value: filter, onChange: (e) => {
                                            setFilter(e.target.value);
                                            setFocusedIdx(-1);
                                        }, onKeyDown: handleFilterKeyDown, className: [
                                            'w-full pl-10 pr-9 py-2 text-sm bg-surface rounded-md',
                                            'text-text-primary placeholder:text-text-tertiary',
                                            'border border-border hover:border-text-tertiary',
                                            'focus:border-primary focus:ring-2 focus:ring-primary/20',
                                            'focus:outline-none transition-[color,border-color,box-shadow] duration-fast',
                                        ].join(' '), "aria-label": "Filter spaces" }), filter && (_jsx("button", { type: "button", "aria-label": "Clear filter", onClick: () => {
                                            setFilter('');
                                            filterInputRef.current?.focus();
                                            setFocusedIdx(-1);
                                        }, className: [
                                            'absolute right-2 flex items-center justify-center w-6 h-6 rounded-sm',
                                            'text-text-secondary hover:text-text-primary hover:bg-surface-variant',
                                            'active:scale-90 transition-[color,background-color,transform] duration-fast',
                                        ].join(' '), children: _jsx("span", { className: "material-symbols-outlined text-base leading-none", children: "close" }) }))] }) })), _jsx("ul", { role: "menu", "aria-label": "Available spaces", onKeyDown: handleListKeyDown, className: "overflow-y-auto max-h-[352px] p-1", children: filteredSpaces.length > 0 ? (filteredSpaces.map((space, idx) => (_jsxs("li", { role: "none", className: "relative group/ovitem", children: [_jsxs("button", { ref: (el) => {
                                            itemRefs.current[idx] = el;
                                        }, type: "button", role: "menuitemradio", "aria-checked": space.id === activeSpaceId, onClick: () => selectSpace(space.id), onKeyDown: (e) => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                selectSpace(space.id);
                                            }
                                        }, className: [
                                            'w-full text-left flex items-center gap-2 py-2.5 rounded-sm text-sm',
                                            space.pinned ? 'pl-3 pr-9' : 'px-3',
                                            'transition-colors duration-fast cursor-pointer',
                                            'focus:outline-none focus-visible:outline-2 focus-visible:outline-primary',
                                            space.id === activeSpaceId
                                                ? 'bg-primary/8 text-primary font-medium'
                                                : 'text-text-primary hover:bg-surface-variant',
                                        ].join(' '), children: [space.id === activeSpaceId && (_jsx("span", { className: "material-symbols-outlined text-base leading-none flex-shrink-0", "aria-hidden": "true", children: "check" })), space.pinned && (_jsx("span", { className: "material-symbols-outlined text-sm leading-none flex-shrink-0 opacity-50", "aria-hidden": "true", children: "push_pin" })), _jsx("span", { className: "truncate", children: space.name })] }), space.pinned && onUnpin && (_jsx("button", { type: "button", "aria-label": `Unpin ${space.name}`, title: "Unpin", onClick: (e) => {
                                            e.stopPropagation();
                                            onUnpin(space.id);
                                        }, className: [
                                            'absolute right-1.5 top-1/2 -translate-y-1/2',
                                            'flex items-center justify-center w-7 h-7 rounded-sm',
                                            'text-text-secondary hover:text-text-primary hover:bg-surface-variant',
                                            // Touch devices have no hover → always visible. On hover-capable
                                            // devices, stay calm and reveal on row hover / keyboard focus.
                                            'opacity-100 [@media(hover:hover)]:opacity-0',
                                            '[@media(hover:hover)]:group-hover/ovitem:opacity-100 focus-visible:opacity-100',
                                            'active:scale-90 transition-[color,background-color,transform,opacity] duration-fast',
                                        ].join(' '), children: _jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "keep_off" }) }))] }, space.id)))) : (_jsx("li", { className: "px-3 py-4 text-center text-sm text-text-secondary", children: "No spaces found" })) })] }), document.body)] }));
}
