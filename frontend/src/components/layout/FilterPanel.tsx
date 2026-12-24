/**
 * Choose what the board and the list show. Each choice applies at once.
 */

import React, { useEffect, useRef, useState } from 'react';
import type { IssueFilters, Status } from '@/types';
import * as api from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useDebounce } from '@/hooks/useDebounce';
import { AGENT_IDS, AGENT_NAMES } from '@/utils/agents';
import { PRIORITIES, TYPES } from '@/utils/issues';
import { hasFilters } from '@/utils/issueFilters';
import { DUE_OPTIONS, IDLE_DAYS_OPTIONS, idleDaysLabel } from '@/utils/filterTokens';

const NO_STATUSES: Status[] = [];

/** Whatever the server cannot be asked for, so that the facet still shows what is chosen. */
const NO_HARNESSES: Option[] = [];

interface Option {
  id: string;
  label: string;
}

/** A field with several values to choose from: a heading and a list of checkboxes. */
function Choices({ title, options, chosen, onChange }: { title: string; options: Option[]; chosen: string[] | undefined; onChange: (values: string[]) => void }) {
  if (options.length === 0) return null;
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-[11px] font-medium text-text-secondary">{title}</legend>
      <div className="flex flex-col max-h-filter-list overflow-y-auto">
        {options.map(({ id, label }) => {
          const on = chosen?.includes(id) ?? false;
          return (
            <label key={id || '-none'} className="flex items-center gap-2 min-h-filter-row px-1 rounded text-xs text-text-primary cursor-pointer hover:bg-surface-variant">
              <input
                type="checkbox"
                checked={on}
                onChange={() => onChange(on ? (chosen ?? []).filter((v) => v !== id) : [...(chosen ?? []), id])}
                className="accent-primary flex-shrink-0"
              />
              <span className="truncate">{label}</span>
            </label>
          );
        })}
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

interface FilterPanelProps {
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
}

export function FilterPanel({ onClose, anchorRef }: FilterPanelProps) {
  const filters = useAppStore((s) => s.filters);
  const setFilters = useAppStore((s) => s.setFilters);
  const statuses = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId)?.statuses) ?? NO_STATUSES;
  const epics = useAppStore((s) => s.epics);
  const activeSpaceId = useAppStore((s) => s.activeSpaceId);
  const people = useAuthStore((s) => s.people);
  const loadPeople = useAuthStore((s) => s.loadPeople);
  const [labels, setLabels] = useState<string[]>([]);
  const [harnesses, setHarnesses] = useState<Option[]>(NO_HARNESSES);
  const [executor, setExecutor] = useState(false);
  const [text, setText] = useState(filters.q ?? '');
  const debouncedText = useDebounce(text, 250);
  const panelRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLInputElement>(null);

  useEffect(() => { void loadPeople(); }, [loadPeople]);
  useEffect(() => { textRef.current?.focus(); }, []);

  useEffect(() => {
    let current = true;
    api.getLabels(activeSpaceId).then((found) => { if (current) setLabels(found); }).catch(() => {});
    return () => { current = false; };
  }, [activeSpaceId]);

  useEffect(() => {
    let current = true;
    api.getWorkerHarnesses().then((found) => {
      if (!current) return;
      setHarnesses(found.harnesses.map((h) => ({ id: h.id, label: h.label })));
      setExecutor(found.executor === true);
    }).catch(() => {});
    return () => { current = false; };
  }, []);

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

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panelRef.current?.contains(target) && !anchorRef.current?.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      onClose();
      anchorRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, anchorRef]);

  const assignees: Option[] = [
    { id: '', label: 'Unassigned' },
    ...people.filter((p) => p.active).map((p) => ({ id: p.name, label: p.name })),
    // An issue can be for any agent of a harness; «Other» names none.
    ...harnesses.filter((h) => h.id !== 'other').map((h) => ({ id: h.label, label: h.label })),
    // Agents Prism runs, where this server runs them.
    ...(executor ? AGENT_IDS.map((agent) => ({ id: agent, label: AGENT_NAMES[agent] })) : []),
  ];
  // A value chosen before, or in a link, stays visible until someone removes it.
  const withChosen = (options: Option[], chosen: string[] | undefined, gone?: string): Option[] => [
    ...options,
    ...(chosen ?? []).filter((id) => !options.some((o) => o.id === id)).map((id) => ({ id, label: gone ?? id })),
  ];
  const update = (change: Partial<IssueFilters>) => setFilters({ ...useAppStore.getState().filters, ...change });

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Filter issues"
      data-testid="filter-panel"
      className="fixed sm:absolute inset-x-2 sm:inset-x-auto top-[9.875rem] sm:top-10 sm:left-0 z-40 sm:w-[36rem] max-h-[calc(100vh-10rem)] sm:max-h-[70vh] overflow-y-auto p-4 rounded-2xl bg-surface-elevated shadow-lg animate-pop-in origin-top sm:origin-[1.125rem_top]"
    >
      {/* On a phone there are no tokens to remove. */}
      {hasFilters(filters) && (
        <button
          type="button"
          onClick={() => { setText(''); setFilters({}); }}
          data-testid="filter-clear-panel"
          className="sm:hidden float-right text-xs text-primary"
        >
          Clear all
        </button>
      )}
      <label className="block mb-3">
        <span className="block mb-1 text-[11px] font-medium text-text-secondary">Text</span>
        <input
          ref={textRef}
          type="text"
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
          placeholder="Title or key"
          data-testid="filter-text"
          className="w-full h-8 px-2 rounded-md border border-border bg-surface text-sm text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:ring-primary/50"
        />
      </label>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3">
        <Choices
          title="Status"
          options={withChosen(statuses.map((s) => ({ id: s.id, label: s.name })), filters.status, 'Deleted status')}
          chosen={filters.status}
          onChange={(status) => update({ status })}
        />
        <Choices title="Assignee" options={withChosen(assignees, filters.assignee)} chosen={filters.assignee} onChange={(assignee) => update({ assignee })} />
        <Choices
          title="Type"
          options={TYPES.map((t) => ({ id: t.id, label: t.label }))}
          chosen={filters.type}
          onChange={(type) => update({ type: type as IssueFilters['type'] })}
        />
        <Choices
          title="Priority"
          options={PRIORITIES.map((p) => ({ id: p.id, label: p.label }))}
          chosen={filters.priority}
          onChange={(priority) => update({ priority: priority as IssueFilters['priority'] })}
        />
        <Choices
          title="Epic"
          options={withChosen([{ id: '', label: 'No epic' }, ...[...epics].sort((a, b) => a.title.localeCompare(b.title)).map((e) => ({ id: e.id, label: e.title }))], filters.epic, 'Deleted epic')}
          chosen={filters.epic}
          onChange={(epic) => update({ epic })}
        />
        <Choices title="Label" options={withChosen(labels.map((l) => ({ id: l, label: l })), filters.label)} chosen={filters.label} onChange={(label) => update({ label })} />
        <Choices
          title="Agent"
          options={withChosen(harnesses, filters.harness)}
          chosen={filters.harness}
          onChange={(harness) => update({ harness: harness as IssueFilters['harness'] })}
        />
        <Choices
          title="On behalf of"
          options={withChosen(people.filter((p) => p.active).map((p) => ({ id: p.id, label: p.name })), filters.workingFor, 'Former member')}
          chosen={filters.workingFor}
          onChange={(workingFor) => update({ workingFor })}
        />
        <fieldset className="min-w-0">
          <legend className="mb-1 text-[11px] font-medium text-text-secondary">Agents</legend>
          {([['waiting', 'Waiting for you'], ['claimable', 'Open to agents']] as const).map(([field, label]) => (
            <label key={field} className="flex items-center gap-2 min-h-filter-row px-1 rounded text-xs text-text-primary cursor-pointer hover:bg-surface-variant">
              <input type="checkbox" checked={filters[field] === true} onChange={(e) => update({ [field]: e.target.checked || undefined })} className="accent-primary flex-shrink-0" />
              {label}
            </label>
          ))}
        </fieldset>
        <Choice title="Due" name="filter-due" options={DUE_OPTIONS} chosen={filters.due} onChange={(due) => update({ due })} />
        <Choice
          title="Idle for"
          name="filter-idle"
          // What a link or a saved filter asks for stays among them while it is chosen.
          options={[...new Set([...IDLE_DAYS_OPTIONS, ...(filters.idleDays ? [filters.idleDays] : [])])].sort((a, b) => a - b).map((days) => ({ id: days, label: idleDaysLabel(days) }))}
          chosen={filters.idleDays}
          onChange={(idleDays) => update({ idleDays })}
        />
      </div>
    </div>
  );
}
