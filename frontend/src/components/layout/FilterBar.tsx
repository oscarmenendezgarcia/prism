/**
 * The row above the board and the list: which of the two, what they are filtered by, and how
 * many issues that leaves.
 */

import { useRef, useState } from 'react';
import type { IssueFilters, Status, ViewName } from '@/types';
import { useAppStore } from '@/stores/useAppStore';
import { useListStore } from '@/stores/useListStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useDismiss } from '@/hooks/useDismiss';
import { useFilterChoices } from '@/hooks/useFilterChoices';
import { own } from '@/utils/issues';
import { filterCount, hasFilters } from '@/utils/issueFilters';
import { filterTokens, type FilterToken } from '@/utils/filterTokens';
import { SEGMENTS, segment } from '@/components/shared/segment';
import { FilterPanel } from './FilterPanel';
import { BAR_BUTTON, BAR_BUTTON_COUNT, BAR_BUTTON_ICON, BAR_BUTTON_IDLE, BAR_BUTTON_ON, BAR_BUTTON_QUIET, BAR_BUTTON_WORD, BAR_ICON } from '@/components/shared/barButton';

const VIEWS: { id: ViewName; label: string; icon: string }[] = [
  { id: 'board', label: 'Board', icon: 'view_kanban' },
  { id: 'list', label: 'List', icon: 'table_rows' },
  { id: 'artifacts', label: 'Artifacts', icon: 'folder_open' },
];

const NO_STATUSES: Status[] = [];

/** What each active filter reads as, in the order of the panel. */
function useTokens(filters: IssueFilters): FilterToken[] {
  const statuses = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId)?.statuses) ?? NO_STATUSES;
  const epics = useAppStore((s) => s.epics);
  const people = useAuthStore((s) => s.people);
  return filterTokens(filters, { statuses, epics, people });
}

/** Where there is little room, thousands are «1.2K». */
const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact' });

/** «3 of 10 done»: a bar and its count, where the board used to say how many issues it has. */
function BoardProgress({ done, total }: { done: number; total: number }) {
  const pct = Math.round((done / total) * 100);
  // At the end of the row; below lg, where the views and the filters need the room, only the count.
  return (
    <div data-testid="board-progress" className="ml-auto sm:ml-0 flex items-center gap-2.5 text-[13px] font-bold whitespace-nowrap flex-shrink-0">
      <progress
        max={total}
        value={done}
        aria-label="Issues done"
        className="hidden lg:block w-40 h-2 rounded-full overflow-hidden appearance-none bg-surface-variant [&::-webkit-progress-bar]:bg-surface-variant [&::-webkit-progress-value]:bg-col-done [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-col-done"
      />
      <span data-testid="filter-total" title={`${pct}% done`}>
        <span className="lg:hidden" aria-hidden="true">{COMPACT.format(done)}/{COMPACT.format(total)}</span>
        <span className="sr-only lg:not-sr-only">{done.toLocaleString('en-US')} of {total.toLocaleString('en-US')} done</span>
      </span>
    </div>
  );
}

/** The filter, and how many are on. What there is to filter by comes before it opens. */
function FilterButton({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const { choices, reload } = useFilterChoices(open);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useDismiss(open, () => setOpen(false), rootRef, buttonRef);

  return (
    <div ref={rootRef} className="relative flex-shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={count > 0 ? `Filter · ${count}` : 'Filter'}
        data-testid="filter-button"
        className={`${BAR_BUTTON} ${count > 0 ? `${BAR_BUTTON_ON} ${BAR_BUTTON_COUNT}` : `${BAR_BUTTON_IDLE} ${BAR_BUTTON_ICON}`}`}
      >
        <span className={`${BAR_ICON} ${count > 0 ? '' : 'text-text-secondary'}`} aria-hidden="true">filter_list</span>
        <span className="hidden sm:inline">Filter</span>{count > 0 && <span><span className="hidden sm:inline"> · </span>{count}</span>}
      </button>
      {open && <FilterPanel choices={choices} reload={reload} onClose={() => { setOpen(false); buttonRef.current?.focus(); }} />}
    </div>
  );
}

export function FilterBar() {
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const filters = useAppStore((s) => s.filters);
  const setFilters = useAppStore((s) => s.setFilters);
  const columnTotals = useAppStore((s) => s.columnTotals);
  const statuses = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId)?.statuses) ?? NO_STATUSES;
  const listTotal = useListStore((s) => s.total);

  const tokens = useTokens(filters);
  const count = filterCount(filters);
  const boardTotal = Object.values(columnTotals).reduce((sum, n) => sum + n, 0);
  const boardDone = statuses.filter((s) => s.category === 'done').reduce((sum, s) => sum + (own(columnTotals, s.id) ?? 0), 0);

  return (
    <div
      data-testid="filter-bar"
      className="relative z-20 flex items-center gap-2 h-11 mt-0.5 sm:mt-1 px-page flex-shrink-0"
    >
      {/* A segmented control: the view on screen is the white one. */}
      <div role="group" aria-label="View" className={`flex items-center flex-shrink-0 ${SEGMENTS}`}>
        {VIEWS.map(({ id, label, icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            aria-pressed={view === id}
            data-testid={`view-${id}`}
            className={`${segment(view === id)} px-2 sm:px-3.5`}
          >
            {/* The three alike, whatever fits: from 440px icon and word; from 375px the word; below, the icon. */}
            <span className={`${BAR_ICON} min-[375px]:max-[440px]:hidden`} aria-hidden="true">{icon}</span>
            <span className="sr-only min-[375px]:not-sr-only">{label}</span>
          </button>
        ))}
      </div>

      {/* The library has no issues to filter: it has its own chips. */}
      {view !== 'artifacts' && <>
      <FilterButton count={count} />

      <div className="hidden sm:flex self-stretch flex-1 min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
        {tokens.map(({ field, name, value }) => (
          <span
            key={field}
            data-testid={`filter-token-${field}`}
            className="flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-surface-variant text-xs text-text-primary whitespace-nowrap max-w-[16rem]"
          >
            <span className="text-text-secondary">{name}</span>
            <span className="truncate font-semibold">{value}</span>
            <button
              type="button"
              aria-label={`Remove filter ${name}: ${value}`}
              onClick={() => setFilters({ ...filters, [field]: undefined })}
              className="relative flex items-center justify-center w-5 h-5 rounded-full text-text-secondary hover:text-error after:absolute after:-inset-1.5 after:content-[''] press focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-sm leading-none" aria-hidden="true">close</span>
            </button>
          </span>
        ))}
        {hasFilters(filters) && (
          <button
            type="button"
            onClick={() => setFilters({})}
            data-testid="filter-clear"
            className={`${BAR_BUTTON} ${BAR_BUTTON_WORD} ${BAR_BUTTON_QUIET}`}
          >
            Clear
          </button>
        )}
      </div>

      {view === 'list' ? (
        listTotal !== null && (
          <span data-testid="filter-total" className="ml-auto sm:ml-0 text-[13px] font-semibold text-text-secondary whitespace-nowrap flex-shrink-0">
            {listTotal.toLocaleString('en-US')}<span className="sr-only sm:not-sr-only"> {listTotal === 1 ? 'issue' : 'issues'}</span>
          </span>
        )
      ) : boardTotal > 0 && (
        <BoardProgress done={boardDone} total={boardTotal} />
      )}
      </>}
    </div>
  );
}
