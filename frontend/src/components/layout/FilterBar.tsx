/**
 * The row above the board and the list: which of the two, what they are filtered by, and how
 * many issues that leaves.
 */

import { useRef, useState } from 'react';
import type { IssueFilters, Status, ViewName } from '@/types';
import { useAppStore } from '@/stores/useAppStore';
import { useListStore } from '@/stores/useListStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { assigneeLabel } from '@/utils/agents';
import { PRIORITIES, TYPES, own } from '@/utils/issues';
import { HARNESS_NAMES } from '@/utils/workers';
import { filterCount, hasFilters } from '@/utils/issueFilters';
import { FilterPanel, DUE_OPTIONS } from './FilterPanel';
import { SavedFilters } from './SavedFilters';
import { BAR_BUTTON, BAR_BUTTON_IDLE, BAR_BUTTON_ON, BAR_BUTTON_WAITING, BAR_ICON } from './barButton';

const VIEWS: { id: ViewName; label: string; icon: string }[] = [
  { id: 'board', label: 'Board', icon: 'view_kanban' },
  { id: 'list', label: 'List', icon: 'table_rows' },
  { id: 'artifacts', label: 'Artifacts', icon: 'folder_open' },
];

const NO_STATUSES: Status[] = [];

type FieldName = keyof IssueFilters;

/** What each active filter reads as, in the order of the panel. */
function useTokens(filters: IssueFilters): { field: FieldName; name: string; value: string }[] {
  const statuses = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId)?.statuses) ?? NO_STATUSES;
  const epics = useAppStore((s) => s.epics);
  const people = useAuthStore((s) => s.people);
  const tokens: { field: FieldName; name: string; value: string }[] = [];
  const add = (field: FieldName, name: string, values: string[] | undefined) => {
    if (values && values.length > 0) tokens.push({ field, name, value: values.join(', ') });
  };
  if (filters.q) tokens.push({ field: 'q', name: 'Text', value: filters.q });
  add('status', 'Status', filters.status?.map((id) => statuses.find((s) => s.id === id)?.name ?? 'Deleted status'));
  add('assignee', 'Assignee', filters.assignee?.map((name) => (name === '' ? 'Unassigned' : assigneeLabel(name))));
  add('type', 'Type', filters.type?.map((id) => TYPES.find((t) => t.id === id)?.label ?? id));
  add('priority', 'Priority', filters.priority?.map((id) => PRIORITIES.find((p) => p.id === id)?.label ?? id));
  add('epic', 'Epic', filters.epic?.map((id) => (id === '' ? 'No epic' : epics.find((e) => e.id === id)?.title ?? 'Deleted epic')));
  add('label', 'Label', filters.label);
  add('harness', 'Agent', filters.harness?.map((id) => HARNESS_NAMES[id] ?? id));
  add('workingFor', 'On behalf of', filters.workingFor?.map((id) => people.find((p) => p.id === id)?.name ?? 'Former member'));
  if (filters.waiting) tokens.push({ field: 'waiting', name: 'Agents', value: 'Waiting for you' });
  if (filters.claimable) tokens.push({ field: 'claimable', name: 'Agents', value: 'Open to agents' });
  if (filters.due) tokens.push({ field: 'due', name: 'Due', value: DUE_OPTIONS.find((o) => o.id === filters.due)?.label ?? filters.due });
  return tokens;
}

/** «3 of 10 done»: a bar and its count, where the board used to say how many issues it has. */
function BoardProgress({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  // On a phone it goes to the end of the row; the bar only shows where the row has room for it.
  return (
    <div data-testid="board-progress" className="ml-auto sm:ml-0 flex items-center gap-1.5 sm:gap-2.5 text-[12.5px] sm:text-[13px] font-bold whitespace-nowrap flex-shrink-0">
      <progress
        max={total || 1}
        value={done}
        aria-label="Issues done"
        className="hidden min-[420px]:block w-[26px] sm:w-40 h-2 rounded-full overflow-hidden appearance-none bg-surface-variant [&::-webkit-progress-bar]:bg-surface-variant [&::-webkit-progress-value]:bg-col-done [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-col-done"
      />
      <span data-testid="filter-total" title={`${pct}% done`}>
        <span className="sm:hidden">{done}/{total}</span>
        <span className="hidden sm:inline">{done.toLocaleString('en-US')} of {total.toLocaleString('en-US')} done</span>
      </span>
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
  // One at a time, by mouse or by keyboard: they take the same place on a phone.
  const [open, setOpen] = useState<'filter' | 'saved' | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const tokens = useTokens(filters);
  const count = filterCount(filters);
  const boardTotal = Object.values(columnTotals).reduce((sum, n) => sum + n, 0);
  const boardDone = statuses.filter((s) => s.category === 'done').reduce((sum, s) => sum + (own(columnTotals, s.id) ?? 0), 0);

  return (
    <div
      data-testid="filter-bar"
      className="relative z-20 flex items-center gap-1.5 sm:gap-2 h-11 mt-1.5 sm:mt-2 px-page flex-shrink-0"
    >
      {/* A segmented control: the view on screen is the white one. */}
      <div role="group" aria-label="View" className="flex items-center p-[3px] rounded-full bg-surface-variant flex-shrink-0">
        {VIEWS.map(({ id, label, icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            aria-pressed={view === id}
            data-testid={`view-${id}`}
            className={`flex items-center gap-1.5 h-[30px] [@media(pointer:coarse)]:h-9 ${id === 'artifacts' ? 'px-2' : 'px-2.5'} sm:px-3.5 rounded-full text-[13.5px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary press ${
              view === id ? 'bg-surface-elevated text-text-primary shadow-segment' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <span className="material-symbols-outlined text-base leading-none" aria-hidden="true">{icon}</span>
            {/* On a phone the views the board leads to keep their word; the library, its icon. */}
            <span className={id === 'artifacts' ? 'sr-only lg:not-sr-only' : 'sr-only min-[360px]:not-sr-only'}>{label}</span>
          </button>
        ))}
      </div>

      {/* The library has no issues to filter: it has its own chips. */}
      {view !== 'artifacts' && <>
      <div className="relative flex-shrink-0">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setOpen((was) => (was === 'filter' ? null : 'filter'))}
          aria-expanded={open === 'filter'}
          aria-haspopup="dialog"
          aria-label={count > 0 ? `Filter · ${count}` : 'Filter'}
          data-testid="filter-button"
          className={`${BAR_BUTTON} ${count > 0 ? `${BAR_BUTTON_ON} w-auto! px-2.5!` : BAR_BUTTON_IDLE}`}
        >
          <span className={`${BAR_ICON} ${count > 0 ? '' : 'text-text-secondary'}`} aria-hidden="true">filter_list</span>
          <span className="hidden sm:inline">Filter</span>{count > 0 && <span><span className="hidden sm:inline"> · </span>{count}</span>}
        </button>
        {open === 'filter' && <FilterPanel onClose={() => setOpen(null)} anchorRef={buttonRef} />}
      </div>

      <SavedFilters open={open === 'saved'} onOpenChange={(now) => setOpen(now ? 'saved' : null)} />

      <button
        type="button"
        onClick={() => setFilters({ ...filters, waiting: filters.waiting ? undefined : true })}
        aria-pressed={filters.waiting === true}
        aria-label="Waiting for you"
        title="Issues where an agent waits for you"
        data-testid="filter-waiting"
        className={`${BAR_BUTTON} ${filters.waiting ? BAR_BUTTON_WAITING : BAR_BUTTON_IDLE}`}
      >
        <span className={`${BAR_ICON} ${filters.waiting ? '' : 'text-text-secondary'}`} aria-hidden="true">hourglass_top</span>
        <span className="hidden sm:inline">Waiting for you</span>
      </button>

      <div className="hidden sm:flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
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
              className="relative flex items-center justify-center w-5 h-5 rounded-full text-text-secondary hover:text-error after:absolute after:-inset-1.5 after:content-[''] press focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-fast"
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
            className="h-7 px-2 rounded-full text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap transition-colors duration-fast"
          >
            Clear
          </button>
        )}
      </div>

      {view === 'list' ? (
        listTotal !== null && (
          <span data-testid="filter-total" className="ml-auto sm:ml-0 text-[13px] font-semibold text-text-secondary whitespace-nowrap flex-shrink-0">
            {listTotal.toLocaleString('en-US')}<span className="hidden min-[400px]:inline"> {listTotal === 1 ? 'issue' : 'issues'}</span>
          </span>
        )
      ) : (
        <BoardProgress done={boardDone} total={boardTotal} />
      )}
      </>}
    </div>
  );
}
