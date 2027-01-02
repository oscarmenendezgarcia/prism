/** What filters read as: the chips over a list, and what the ⌘K bar says it found. */

import type { BoardEpic, IssueFilters, Status, User } from '@/types';
import { assigneeLabel } from '@/utils/agents';
import { PRIORITIES, TYPES } from '@/utils/issues';
import { HARNESS_NAMES } from '@/utils/workers';

export const DUE_OPTIONS: { id: NonNullable<IssueFilters['due']>; label: string }[] = [
  { id: 'overdue', label: 'Overdue' },
  { id: 'week', label: 'Next 7 days' },
  { id: 'none', label: 'No date' },
];

/** The days without activity to choose from. A link or a saved filter may ask for others. */
export const IDLE_DAYS_OPTIONS = [1, 3, 7, 30];

export const idleDaysLabel = (days: number) => `${days} ${days === 1 ? 'day' : 'days'} or more`;

export interface FilterToken {
  field: keyof IssueFilters;
  name: string;
  value: string;
}

/** Each active filter by name, in the order of the panel. */
export function filterTokens(
  filters: IssueFilters,
  { statuses, epics, people }: { statuses: Status[]; epics: BoardEpic[]; people: User[] },
): FilterToken[] {
  const tokens: FilterToken[] = [];
  const add = (field: FilterToken['field'], name: string, values: string[] | undefined) => {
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
  add('workingFor', 'Works for', filters.workingFor?.map((id) => people.find((p) => p.id === id)?.name ?? 'Former member'));
  if (filters.waiting) tokens.push({ field: 'waiting', name: 'Agents', value: 'Waiting for an answer' });
  if (filters.claimable) tokens.push({ field: 'claimable', name: 'Agents', value: 'Only what they may take' });
  if (filters.due) tokens.push({ field: 'due', name: 'Due', value: DUE_OPTIONS.find((o) => o.id === filters.due)?.label ?? filters.due });
  if (filters.idleDays) tokens.push({ field: 'idleDays', name: 'No activity for', value: idleDaysLabel(filters.idleDays) });
  return tokens;
}
