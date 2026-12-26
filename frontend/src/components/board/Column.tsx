/**
 * Single kanban column — header (title + count) and card list.
 * ADR-002: replaces #col-todo/in-progress/done static HTML sections.
 * ADR-003 §8.3: bg-transparent, rounded-lg, col.* tokens replace hardcoded hex.
 */

import React, { memo, useLayoutEffect, useRef, useState } from 'react';
import type { Task, Column as ColumnType, Status } from '@/types';
import { Button } from '@/components/shared/Button';
import { MAX_COLUMN_LIMIT, useAppStore } from '@/stores/useAppStore';
import { useDragStore } from '@/stores/useDragStore';
import { TaskCard } from './TaskCard';
import { EmptyState } from './EmptyState';
import { hasFilters } from '@/utils/issueFilters';
import { own, statusDotClass } from '@/utils/issues';
import { scrollerOf } from '@/utils/scroller';

interface ColumnProps {
  column: ColumnType;
  status?: Status;
  /** All the statuses of the space, in order. */
  statuses?: Status[];
  tasks: Task[];
  /** The board has not arrived: that there are no tasks says nothing yet. */
  isLoading?: boolean;
  onDragStart?: (e: React.DragEvent, taskId: string, sourceColumn: ColumnType) => void;
  onDragOver?: (e: React.DragEvent, targetColumn: ColumnType) => void;
  onDragLeave?: (e: React.DragEvent, targetColumn: ColumnType) => void;
  onDragEnd?: () => void;
  onDrop?: (e: React.DragEvent, targetColumn: ColumnType) => void;
  onDragOverTask?: (taskId: string | null, insertBefore: boolean) => void;
  /**
   * Keyboard/button reorder within a column (Alt+Arrow shortcut, and the
   * CardActionMenu move-up/move-down buttons — shared by the keyboard and
   * touch-reorder features; see ADR-1 keyboard-card-reorder + ADR-1 touch-reorder).
   */
  onKeyboardReorder?: (taskId: string, column: ColumnType, direction: 'up' | 'down') => void;
}

export const Column = memo(function Column({ column, status, statuses = [], tasks, isLoading = false, onDragStart, onDragOver, onDragLeave, onDragEnd, onDrop, onDragOverTask, onKeyboardReorder }: ColumnProps) {
  const label = status?.name ?? column;

  // Subscribe to column-level drag-over — re-renders only when this column's
  // active state changes (2 re-renders max per drag move: prev col + next col).
  const isDragOver    = useDragStore((s) => s.dragOverColumn === column && s.draggedTaskId !== null);
  // What the column really has: not all of it is loaded, and the server applies the epic filter.
  const total         = useAppStore((s) => own(s.columnTotals, column)) ?? tasks.length;
  const fromEnd       = status?.category === 'done';
  const limit         = useAppStore((s) => own(s.columnLimits, column)) ?? 0;
  const showMoreCards = useAppStore((s) => s.showMoreCards);
  const filtered      = useAppStore((s) => hasFilters(s.filters));
  const [loadingMore, setLoadingMore] = useState(false);

  // A done column reveals the cards before those it shows, above them: what is on screen stays
  // where it is. The browser only does that once scrolled down, and on the board, which scrolls
  // every column at once, it may hold another column still instead. So the first card shown stays
  // where it was, in whatever scrolls it: the list on the phone, the board from sm on.
  const listRef = useRef<HTMLDivElement>(null);
  const keepInPlace = useRef<{ anchor: Element; top: number; tasks: Task[] } | null>(null);
  useLayoutEffect(() => {
    const kept = keepInPlace.current;
    if (!kept) return;
    if (kept.tasks !== tasks) {
      const scroller = scrollerOf(listRef.current);
      if (scroller && kept.anchor.isConnected) {
        scroller.scrollTop += kept.anchor.getBoundingClientRect().top - kept.top;
      }
      keepInPlace.current = null;
    } else if (!loadingMore) {
      keepInPlace.current = null;
    }
  }, [tasks, loadingMore]);

  const handleShowMore = async () => {
    const anchor = fromEnd ? listRef.current?.querySelector('[data-testid="task-card"]') : null;
    if (anchor) keepInPlace.current = { anchor, top: anchor.getBoundingClientRect().top, tasks };
    setLoadingMore(true);
    try {
      await showMoreCards(column);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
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

  const handleDragLeave = (e: React.DragEvent) => {
    onDragLeave?.(e, column);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    onDrop?.(e, column);
  };

  const showMore = tasks.length < total && limit < MAX_COLUMN_LIMIT && (
    <div role="listitem" className="shrink-0 flex justify-center">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={loadingMore}
        onClick={() => { void handleShowMore(); }}
        data-testid="show-more-cards"
      >
        Show more
      </Button>
    </div>
  );

  return (
    <section
      // «B · Papel»: a column is no box, only its cards; a drag over it tints it.
      className={`flex flex-col min-h-[200px] h-full rounded-card transition-ui duration-fast ${
        isDragOver ? 'bg-primary-container/50 ring-2 ring-primary/25' : ''
      }`}
      aria-label={`${label} column`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-column={column}
    >
      {/* Column header — wireframe S-01/S-02. From sm on the board scrolls every column at once and
          the name stays at its top: opaque, with the page's background, so the cards pass under it
          and its text keeps its subpixel; a drag over the column tints it like the rest of it.
          It takes in the board's top padding (-mt-7, pt-8), so that no card shows above it once
          stuck: a shadow or a pseudo-element painting that band instead makes Chrome draw its text
          grey. 2px wider each side, as the list is, so no card's ring or shadow shows beside it.
          Above the cards (a hovered or focused card rises only to z-5): any higher and, over a card
          with a layer of its own, Chrome draws its text grey. Covering the column's
          top, it draws the column's tint and ring there itself, the ring open at the bottom.
          contain:paint: without it Chrome squashes the names of two columns into one layer, with
          the gutter between them transparent, and draws their text grey; isolating each column
          instead greys the cards of some. It clips to the name's box: a popover or a focus ring
          added inside it must fit there, or go through a portal. */}
      <div
        className={`hidden sm:flex sticky top-0 z-10 bg-background [contain:paint] items-center gap-2 -mx-0.5 -mt-7 px-1.5 pt-8 pb-3.5 min-w-0 flex-shrink-0 ${
          isDragOver ? 'before:absolute before:inset-x-0.5 before:top-7 before:bottom-0 before:-z-10 before:rounded-t-card before:bg-primary-container/50 before:ring-2 before:ring-primary/25 before:[clip-path:inset(-2px_-2px_0_-2px)]' : ''
        }`}
        data-testid="column-header"
      >
        <h2 className="flex items-center gap-2 min-w-0 text-[15px] leading-[1.45] font-bold tracking-[-0.01em] text-text-primary">
          {status && <span className={`w-[9px] h-[9px] rounded-full flex-shrink-0 ${statusDotClass(status, statuses)}`} aria-hidden="true" />}
          <span className="truncate">{label}</span>
        </h2>
        <span
          className="text-[13.5px] font-semibold text-text-tertiary"
          aria-live="polite"
        >
          {isLoading ? null : total}
        </span>
      </div>

      {/* Card area */}
      <div
        ref={listRef}
        role="list"
        aria-label={label}
        // Where the focus goes when the card that had it is deleted.
        tabIndex={-1}
        // 2px of room so that the line around a card an agent holds is not cut (the opaque header
        // leaves them out of its bottom padding). It scrolls on the phone only, where a column is
        // the whole screen; from sm on the board scrolls instead. The page's own background,
        // opaque: a scroller that overflows gets a layer of its own, and on
        // a transparent one Chrome draws the text grey instead of with subpixel. Not while a card
        // is dragged over, so the column's tint shows.
        className={`flex-1 flex flex-col gap-card-stack overflow-y-auto sm:overflow-y-visible px-page pt-2 pb-6 sm:p-0.5 sm:pb-6 sm:-mx-0.5 focus:outline-hidden ${isDragOver ? '' : 'bg-background'}`}
      >
        {fromEnd && showMore}
        {isLoading ? (
          <div className="h-24 shrink-0 rounded-card bg-surface-variant/60 animate-pulse" aria-hidden="true" data-testid="column-loading" />
        ) : tasks.length === 0 ? (
          // From sm on the column is as tall as the longest one: the note of an empty column sits in
          // the middle of what is seen of it at the top of the board, as when each column was as
          // tall as the board. 100cqh is the board's height (<main> is a size container); the
          // column gets 100cqh - 28 (the grid's pt-7 less the name's -mt-7), and 93.75 = the name
          // (pt-8 32 + 15px × 1.45 + pb-3.5 14 = 67.75) + the list's sm:p-0.5 (2) + sm:pb-6 (24):
          // change one of those and this. Not sticky: stuck, it would be a layer of its own, and
          // Chrome draws the names after it grey.
          <div className="flex flex-col flex-1 sm:flex-none sm:h-[calc(100cqh-93.75px)]">
            <EmptyState column={status?.category ?? 'todo'} filtered={filtered} />
          </div>
        ) : (
          tasks.map((task, cardIndex) => (
            <TaskCard
              key={task.id}
              task={task}
              column={column}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragOverTask={onDragOverTask}
              onKeyboardReorder={onKeyboardReorder}
              isFirstInList={cardIndex === 0}
              isLastInList={cardIndex === tasks.length - 1}
            />
          ))
        )}
        {!fromEnd && showMore}
      </div>
    </section>
  );
});
