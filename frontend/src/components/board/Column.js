import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Single kanban column — header (title + count) and card list.
 * ADR-002: replaces #col-todo/in-progress/done static HTML sections.
 * ADR-003 §8.3: bg-transparent, rounded-lg, col.* tokens replace hardcoded hex.
 */
import { memo, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/shared/Button';
import { MAX_COLUMN_LIMIT, useAppStore } from '@/stores/useAppStore';
import { useDragStore } from '@/stores/useDragStore';
import { TaskCard } from './TaskCard';
import { EmptyState } from './EmptyState';
import { own, statusDotClass } from '@/utils/issues';
export const Column = memo(function Column({ column, status, statuses = [], tasks, onDragStart, onDragOver, onDragLeave, onDragEnd, onDrop, onDragOverTask, onKeyboardReorder }) {
    const label = status?.name ?? column;
    // Subscribe to column-level drag-over — re-renders only when this column's
    // active state changes (2 re-renders max per drag move: prev col + next col).
    const isDragOver = useDragStore((s) => s.dragOverColumn === column && s.draggedTaskId !== null);
    // What the column really has: not all of it is loaded, and the server applies the epic filter.
    const total = useAppStore((s) => own(s.columnTotals, column)) ?? tasks.length;
    const fromEnd = status?.category === 'done';
    const limit = useAppStore((s) => own(s.columnLimits, column)) ?? 0;
    const showMoreCards = useAppStore((s) => s.showMoreCards);
    const [loadingMore, setLoadingMore] = useState(false);
    // A done column reveals the cards before those it shows, above them: what is on screen stays
    // where it is, counted from the bottom. The browser only does that once scrolled down.
    const listRef = useRef(null);
    const keepFromBottom = useRef(null);
    useLayoutEffect(() => {
        const kept = keepFromBottom.current;
        const list = listRef.current;
        if (!kept || !list)
            return;
        if (kept.tasks !== tasks) {
            list.scrollTop = list.scrollHeight - kept.distance;
            keepFromBottom.current = null;
        }
        else if (!loadingMore) {
            keepFromBottom.current = null;
        }
    }, [tasks, loadingMore]);
    const handleShowMore = async () => {
        const list = listRef.current;
        if (fromEnd && list)
            keepFromBottom.current = { distance: list.scrollHeight - list.scrollTop, tasks };
        setLoadingMore(true);
        try {
            await showMoreCards(column);
        }
        finally {
            setLoadingMore(false);
        }
    };
    const handleDragOver = (e) => {
        e.preventDefault();
        onDragOver?.(e, column);
        // BUG-003 fix: TaskCard.handleDragOver calls stopPropagation, so this
        // column-level handler only fires when the cursor is in empty column space
        // (below the last card, or briefly in the gap between cards). Clear
        // dragOverTaskId so the drop indicator does not stay pinned to the last
        // card the cursor passed over; a subsequent card-level dragover will
        // re-set it. Prevents mispositioned drops in the empty area below all cards.
        onDragOverTask?.(null, true);
    };
    const handleDragLeave = (e) => {
        onDragLeave?.(e, column);
    };
    const handleDrop = (e) => {
        e.preventDefault();
        onDrop?.(e, column);
    };
    const showMore = tasks.length < total && limit < MAX_COLUMN_LIMIT && (_jsx("div", { role: "listitem", className: "shrink-0 flex justify-center", children: _jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: loadingMore, onClick: () => { void handleShowMore(); }, "data-testid": "show-more-cards", children: "Show more" }) }));
    return (_jsxs("section", { className: `flex flex-col sm:bg-surface sm:rounded-xl border-0 sm:border overflow-hidden min-h-[200px] h-full transition-ui duration-fast ${isDragOver
            ? 'border-primary/60 ring-2 ring-primary/20 bg-primary/[0.03]'
            : 'border-border'}`, "aria-label": `${label} column`, onDragOver: handleDragOver, onDragLeave: handleDragLeave, onDrop: handleDrop, "data-column": column, children: [_jsxs("div", { className: "hidden sm:flex px-4 py-3 border-b border-border items-center justify-between flex-shrink-0", children: [_jsxs("h2", { className: "flex items-center gap-2 text-xs font-semibold text-text-secondary uppercase tracking-widest", children: [status && _jsx("span", { className: `w-2 h-2 rounded-full flex-shrink-0 ${statusDotClass(status, statuses)}`, "aria-hidden": "true" }), label] }), _jsx("span", { className: "ml-2 px-2 py-0.5 text-xs font-mono bg-surface-elevated rounded-full text-text-secondary tabular-nums", "aria-live": "polite", children: total })] }), _jsxs("div", { ref: listRef, role: "list", className: "flex-1 p-3 flex flex-col gap-2 overflow-y-auto", children: [fromEnd && showMore, tasks.length === 0 ? (_jsx(EmptyState, { column: status?.category ?? 'todo' })) : (tasks.map((task, cardIndex) => (_jsx(TaskCard, { task: task, column: column, onDragStart: onDragStart, onDragEnd: onDragEnd, onDragOverTask: onDragOverTask, onKeyboardReorder: onKeyboardReorder, isFirstInList: cardIndex === 0, isLastInList: cardIndex === tasks.length - 1 }, task.id)))), !fromEnd && showMore] })] }));
});
