/**
 * What the board needs to know about issues beyond each one's own fields: who holds whom,
 * and how a status or a date reads.
 */

import { isOpen } from './waits';
import type { BoardTasks, Priority, Status, Task, TaskType } from '@/types';

/** The longest title the server takes. */
export const TITLE_MAX = 200;

/** Where an issue opens by itself, to copy and send. */
export const issueLink = (key: string) => `${window.location.origin}${window.location.pathname}?issue=${key}`;

export const PRIORITIES: { id: Priority; label: string; icon: string; className: string }[] = [
  { id: 'urgent', label: 'Urgent', icon: 'keyboard_double_arrow_up', className: 'text-error' },
  { id: 'high',   label: 'High',   icon: 'keyboard_arrow_up',        className: 'text-badge-tech-debt-text' },
  { id: 'medium', label: 'Medium', icon: 'drag_handle',              className: 'text-text-secondary' },
  { id: 'low',    label: 'Low',    icon: 'keyboard_arrow_down',      className: 'text-info' },
];

export const priorityOf = (id: Priority | undefined) =>
  PRIORITIES.find((p) => p.id === id) ?? PRIORITIES[2];

export const TYPES: { id: TaskType; label: string }[] = [
  { id: 'feature',   label: 'Feature' },
  { id: 'bug',       label: 'Bug' },
  { id: 'chore',     label: 'Chore' },
  { id: 'tech-debt', label: 'Tech debt' },
  { id: 'epic',      label: 'Epic' },
];

export const typeOf = (id: TaskType) => TYPES.find((t) => t.id === id) ?? TYPES[2];

/**
 * What a map keyed by status holds for a status. Users name statuses, and one called
 * "constructor" must not find what every object inherits.
 */
export function own<T>(map: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

export function allTasks(board: BoardTasks): Task[] {
  return Object.values(board).flat();
}

/** Apply a function to every task, keeping the statuses they are in. */
export function mapBoard(board: BoardTasks, fn: (task: Task) => Task): BoardTasks {
  return Object.fromEntries(Object.entries(board).map(([status, tasks]) => [status, tasks.map(fn)]));
}

export interface BoardIndex {
  byId: Map<string, Task>;
}

const indexes = new WeakMap<BoardTasks, BoardIndex>();

/** Look-ups over the cards loaded, computed once per version of them. Not the whole space. */
export function boardIndex(board: BoardTasks): BoardIndex {
  const cached = indexes.get(board);
  if (cached) return cached;
  const byId = new Map<string, Task>();
  for (const task of allTasks(board)) byId.set(task.id, task);
  const index = { byId };
  indexes.set(board, index);
  return index;
}

/** Today's date in the local time zone, as YYYY-MM-DD. */
export function localToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * The new board, reusing the objects of the old one wherever nothing changed. Polling brings
 * a fresh copy every few seconds, and a new object would re-render a card that looks the same.
 */
export function keepUnchanged(old: BoardTasks, fresh: BoardTasks): BoardTasks {
  const oldById = boardIndex(old).byId;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const columns = Object.entries(fresh).map(([statusId, tasks]): [string, Task[]] => {
    const list = tasks.map((task) => {
      const seen = oldById.get(task.id);
      return seen && same(seen, task) ? seen : task;
    });
    const before = own(old, statusId);
    return [statusId, before?.length === list.length && list.every((t, i) => t === before[i]) ? before : list];
  });
  const oldKeys = Object.keys(old);
  const unchanged = columns.length === oldKeys.length && columns.every(([k, list], i) => oldKeys[i] === k && list === old[k]);
  return unchanged ? old : Object.fromEntries(columns);
}

/**
 * Where an issue open in the panel hangs from. Undefined while that is not known yet: an issue
 * opened from a list has a parent, and nothing that says what it is.
 */
export function parentIssueOf(task: Task): { id: string; key?: string; title: string } | null | undefined {
  if (task.parent) return task.parent.type === 'epic' ? null : task.parent;
  if (!task.parentId) return null;
  if (task.parentKey) return { id: task.parentId, key: task.parentKey, title: '' };
  return task.parentKey === null ? null : undefined;
}

/**
 * The dot of a status: the only colour a column has («B · Papel»). An in-progress status after
 * the first is one step further along, such as In review.
 */
export function statusDotClass(status: Status, statuses: Status[]): string {
  if (status.category === 'done') return 'bg-col-done';
  if (status.category === 'todo') return 'bg-col-todo';
  const first = statuses.find((s) => s.category === 'in-progress');
  return first?.id === status.id ? 'bg-col-in-progress' : 'bg-col-review';
}

/** A due date as "Nov 3", with the year if it is not this one. */
export function formatDueDate(dueDate: string): string {
  const [year, month, day] = dueDate.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(year !== new Date().getFullYear() && { year: 'numeric' }),
  });
}

/** From how many days without activity a card says so, when no filter asks for fewer. */
export const IDLE_SIGNAL_DAYS = 7;

/**
 * How many whole days an open issue has gone without activity, by the same rule as the filter of
 * the server (idleDays). None for an epic: what moves is what it holds; nor for what waits for the
 * review or the answer of someone by name, which says so.
 */
export function daysIdle(task: Task): number {
  if (!task.lastActivityAt || task.category === 'done' || task.type === 'epic') return 0;
  if (task.waitingFor?.member && isOpen(task.waitingFor)) return 0;
  return Math.floor((Date.now() - Date.parse(task.lastActivityAt)) / 86_400_000);
}

export function isOverdue(task: Task): boolean {
  if (!task.dueDate || task.category === 'done') return false;
  return task.dueDate < localToday();
}
