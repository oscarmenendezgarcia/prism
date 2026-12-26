/**
 * MB-1: Mobile-only tab bar for switching between kanban columns.
 * Visible only below 640px (sm:hidden on the Board wraps this).
 * Uses scroll-snap and overflow-x-auto for smooth swipe ergonomics.
 */

import React from 'react';
import type { Column, Status } from '@/types';
import { statusDotClass } from '@/utils/issues';

interface ColumnTabBarProps {
  statuses: Status[];
  activeColumn: Column | undefined;
  /** Undefined until the board arrives. */
  taskCounts: Record<Column, number | undefined>;
  onSelect: (col: Column) => void;
}

export function ColumnTabBar({ statuses, activeColumn, taskCounts, onSelect }: ColumnTabBarProps) {
  return (
    <div
      role="tablist"
      aria-label="Kanban columns"
      className="flex overflow-x-auto snap-x snap-mandatory scroll-px-page gap-0.5 px-page pt-2 pb-3 bg-background [scrollbar-width:none]"
    >
      {statuses.map((status) => {
        const { id: column, name: label } = status;
        const isActive = column === activeColumn;
        return (
          <button
            key={column}
            role="tab"
            aria-selected={isActive}
            aria-controls={`column-panel-${column}`}
            onClick={() => onSelect(column)}
            className={[
              'flex-shrink-0 snap-start flex items-center gap-1.5 h-col-tab px-2.5 rounded-full text-[13.5px] font-bold whitespace-nowrap press',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              isActive
                ? 'bg-surface-variant text-text-primary'
                : 'text-text-secondary hover:text-text-primary',
            ].join(' ')}
          >
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${statusDotClass(status, statuses)}`} aria-hidden="true" />
            {label}
            <span className="min-w-[1ch] text-xs font-bold tabular-nums text-text-tertiary">
              {taskCounts[column]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
