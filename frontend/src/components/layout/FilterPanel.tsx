/**
 * Choose what the board and the list show. Each choice applies at once. What is used most is in sight,
 * and the rest, under «More filters», which opens by itself while one of them is on.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { IssueFilters } from '@/types';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useDebounce } from '@/hooks/useDebounce';
import type { FilterChoices } from '@/hooks/useFilterChoices';
import { useVisibleArea } from '@/hooks/useVisibleArea';
import { assigneeLabel } from '@/utils/agents';
import { PRIORITIES, TYPES } from '@/utils/issues';
import { DUE_OPTIONS, IDLE_DAYS_OPTIONS, idleDaysLabel } from '@/utils/filterTokens';
import { isTouch } from '@/utils/platform';
import { HARNESS_NAMES } from '@/utils/workers';
import { useSpaceStatuses } from '@/components/artifacts/ArtifactProgress';
import { BAR_PANEL } from '@/components/shared/barButton';
import { FIELD } from '@/components/shared/fieldClasses';
import { SavedFilters } from './SavedFilters';

/** Those under «More filters». */
const MORE_FIELDS: Array<keyof IssueFilters> = ['label', 'epic', 'due', 'type', 'workingFor', 'idleDays', 'claimable'];

interface Option {
  id: string;
  label: string;
}

interface ChoicesProps {
  title: string;
  options: Option[];
  chosen: string[] | undefined;
  onChange: (values: string[]) => void;
}

const toggled = (chosen: string[] = [], id: string) => (chosen.includes(id) ? chosen.filter((v) => v !== id) : [...chosen, id]);

const CHIP = 'inline-flex items-center gap-1.5 h-8 max-sm:touch-hit pointer-coarse:touch-hit rounded-full text-[13px] font-semibold press focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary';

/** On or off. */
function Chip({ on, label, icon, onClick }: { on: boolean; label: string; icon?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`${CHIP} max-w-full px-3 ${on ? 'bg-primary-container text-on-primary-container' : 'bg-surface-variant text-text-primary hover:bg-border'}`}
    >
      {icon && <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">{icon}</span>}
      <span className="truncate">{label}</span>
    </button>
  );
}

/** A field with several values to choose from, all in sight. */
function Chips({ title, options, chosen, onChange }: ChoicesProps) {
  if (options.length === 0) return null;
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-xs font-medium text-text-secondary">{title}</legend>
      <div className="flex flex-wrap gap-1.5 pointer-coarse:gap-y-3">
        {options.map(({ id, label }) => (
          <Chip key={id || '-none'} on={chosen?.includes(id) ?? false} label={label} onClick={() => onChange(toggled(chosen, id))} />
        ))}
      </div>
    </fieldset>
  );
}

/** The same, as a list of checkboxes: for those that can have many. */
function Choices({ title, options, chosen, onChange }: ChoicesProps) {
  if (options.length === 0) return null;
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-[11px] font-medium text-text-secondary">{title}</legend>
      <div className="flex flex-col max-h-filter-list overflow-y-auto">
        {options.map(({ id, label }) => (
          <label key={id || '-none'} className="flex items-center gap-2 min-h-filter-row px-1 rounded text-xs text-text-primary cursor-pointer hover:bg-surface-variant">
            <input type="checkbox" checked={chosen?.includes(id) ?? false} onChange={() => onChange(toggled(chosen, id))} className="accent-primary flex-shrink-0" />
            <span className="truncate">{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A field with one value, or none: a heading and a list of radio buttons. */
function Choice<T extends string | number>({ title, name, options, chosen, onChange }: { title: string; name: string; options: { id: T; label: string }[]; chosen: T | undefined; onChange: (value: T | undefined) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-[11px] font-medium text-text-secondary">{title}</legend>
      <div className="flex flex-col">
        {[{ id: undefined, label: 'Any' }, ...options].map(({ id, label }) => (
          <label key={label} className="flex items-center gap-2 min-h-filter-row px-1 rounded text-xs text-text-primary cursor-pointer hover:bg-surface-variant">
            <input type="radio" name={name} checked={chosen === id} onChange={() => onChange(id)} className="accent-primary flex-shrink-0" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A value chosen before, or in a link, stays among the options until someone removes it. */
const withChosen = (options: Option[], chosen: string[] | undefined, gone?: string): Option[] => [
  ...options,
  ...(chosen ?? []).filter((id) => !options.some((o) => o.id === id)).map((id) => ({ id, label: gone ?? id })),
];

interface FilterPanelProps {
  choices: FilterChoices;
  reload: () => Promise<void>;
  onClose: () => void;
}

export function FilterPanel({ choices, reload, onClose }: FilterPanelProps) {
  const filters = useAppStore((s) => s.filters);
  const setFilters = useAppStore((s) => s.setFilters);
  const statuses = useSpaceStatuses();
  const epics = useAppStore((s) => s.epics);
  const me = useAuthStore((s) => s.status?.user?.name);
  const people = useAuthStore((s) => s.people);
  const loadPeople = useAuthStore((s) => s.loadPeople);
  const moreOn = MORE_FIELDS.filter((field) => filters[field] !== undefined).length;
  const [more, setMore] = useState(moreOn > 0);
  const moreId = useId();
  const [text, setText] = useState(filters.q ?? '');
  const debouncedText = useDebounce(text, 250);
  const panelRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  useVisibleArea(panelRef, true);

  useEffect(() => { void loadPeople(); }, [loadPeople]);
  // Under a finger, the keyboard of the text would cover the rest.
  useEffect(() => { (isTouch() ? panelRef : textRef).current?.focus(); }, []);

  useEffect(() => {
    const { filters: now, setFilters: apply } = useAppStore.getState();
    if ((now.q ?? '') !== debouncedText.trim()) apply({ ...now, q: debouncedText });
  }, [debouncedText]);

  // Its token removed while this is open: the box must not bring it back.
  useEffect(() => {
    if ((filters.q ?? '') !== debouncedText.trim()) setText(filters.q ?? '');
    // Only when the filter changes: what is being typed is ahead of it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.q]);

  // Closed right after typing: what was typed still counts.
  const typed = useRef(text);
  typed.current = text;
  useEffect(() => () => {
    const { filters: now, setFilters: apply } = useAppStore.getState();
    if ((now.q ?? '') !== typed.current.trim()) apply({ ...now, q: typed.current });
  }, []);

  const update = (change: Partial<IssueFilters>) => setFilters({ ...useAppStore.getState().filters, ...change });
  // All of them at once: with the text, which the box would otherwise put back.
  const replace = (all: IssueFilters) => { typed.current = all.q ?? ''; setText(typed.current); setFilters(all); };

  // You first, then the team, then agents.
  const place = (name: string) => (name === me ? 0 : people.some((p) => p.name === name) ? 1 : 2);
  const assignees = withChosen(choices.assignees.map((name) => ({ id: name, label: assigneeLabel(name) })), filters.assignee?.filter(Boolean))
    .sort((a, b) => place(a.id) - place(b.id) || a.label.localeCompare(b.label));
  const harnesses = [...new Set([...choices.harnesses, ...(filters.harness ?? [])])].map((id) => ({ id, label: HARNESS_NAMES[id] ?? id }));
  const idleDays = [...new Set([...IDLE_DAYS_OPTIONS, ...(filters.idleDays ? [filters.idleDays] : [])])].sort((a, b) => a - b);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Filter issues"
      tabIndex={-1}
      data-testid="filter-panel"
      className={`${BAR_PANEL} sm:w-[30rem] p-4 scroll-pb-16 has-[form]:scroll-pb-36 flex flex-col gap-4 outline-none`}
    >
      <label className="block max-sm:touch-hit pointer-coarse:touch-hit">
        <span className="sr-only">Title or key</span>
        <input
          ref={textRef}
          type="text"
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
          placeholder="Title or key"
          data-testid="filter-text"
          className={FIELD}
        />
      </label>
      <SavedFilters
        saved={choices.saved}
        failed={choices.savedFailed}
        reload={reload}
        onApply={(all) => { replace(all); onClose(); }}
        onClear={() => replace({})}
        onGone={() => panelRef.current?.focus({ preventScroll: true })}
      >
        <div><Chip on={filters.waiting === true} label="Waiting for an answer" icon="hourglass_empty" onClick={() => update({ waiting: filters.waiting ? undefined : true })} /></div>
        <Chips
          title="Status"
          options={withChosen(statuses.map((s) => ({ id: s.id, label: s.name })), filters.status, 'Deleted status')}
          chosen={filters.status}
          onChange={(status) => update({ status })}
        />
        <Chips title="Assignee" options={[...assignees, { id: '', label: 'Unassigned' }]} chosen={filters.assignee} onChange={(assignee) => update({ assignee })} />
        <Chips title="Agent" options={harnesses} chosen={filters.harness} onChange={(harness) => update({ harness: harness as IssueFilters['harness'] })} />
        <Chips title="Priority" options={PRIORITIES} chosen={filters.priority} onChange={(priority) => update({ priority: priority as IssueFilters['priority'] })} />
        <div>
          <button
            type="button"
            aria-expanded={more}
            aria-controls={moreId}
            onClick={() => {
              flushSync(() => setMore(!more));
              moreRef.current?.scrollIntoView({ block: 'nearest' });
            }}
            data-testid="more-filters"
            className={`${CHIP} -ml-2 px-2 text-text-secondary hover:text-text-primary`}
          >
            <span className={`material-symbols-outlined text-lg leading-none transition-transform duration-fast ease-out ${more ? 'rotate-90' : ''}`} aria-hidden="true">chevron_right</span>
            More filters{moreOn > 0 && ` · ${moreOn}`}
          </button>
          {more && (
            <div ref={moreRef} id={moreId} className="scroll-mt-12 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 mt-2">
              <Choices title="Label" options={withChosen(choices.labels.map((l) => ({ id: l, label: l })), filters.label)} chosen={filters.label} onChange={(label) => update({ label })} />
              <Choices
                title="Epic"
                options={withChosen([{ id: '', label: 'No epic' }, ...[...epics].sort((a, b) => a.title.localeCompare(b.title)).map((e) => ({ id: e.id, label: e.title }))], filters.epic, 'Deleted epic')}
                chosen={filters.epic}
                onChange={(epic) => update({ epic })}
              />
              <Choice title="Due" name="filter-due" options={DUE_OPTIONS} chosen={filters.due} onChange={(due) => update({ due })} />
              <Choices title="Type" options={TYPES} chosen={filters.type} onChange={(type) => update({ type: type as IssueFilters['type'] })} />
              <Choices
                title="Works for"
                options={withChosen(people.filter((p) => p.active).map((p) => ({ id: p.id, label: p.name })), filters.workingFor, 'Former member')}
                chosen={filters.workingFor}
                onChange={(workingFor) => update({ workingFor })}
              />
              <Choice title="No activity for" name="filter-idle" options={idleDays.map((days) => ({ id: days, label: idleDaysLabel(days) }))} chosen={filters.idleDays} onChange={(days) => update({ idleDays: days })} />
              <label className="col-span-full flex items-center gap-2 min-h-filter-row px-1 rounded text-xs text-text-primary cursor-pointer hover:bg-surface-variant">
                <input type="checkbox" checked={filters.claimable === true} onChange={(e) => update({ claimable: e.target.checked || undefined })} className="accent-primary flex-shrink-0" />
                Only what agents may take
              </label>
            </div>
          )}
        </div>
      </SavedFilters>
    </div>
  );
}
