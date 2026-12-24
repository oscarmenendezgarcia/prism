/** A card says when nothing has happened to it for days, and only then. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TaskCard } from '../TaskCard';
import { useAppStore } from '@/stores/useAppStore';
import type { Task } from '@/types';

const NOW = new Date('2026-03-20T09:00:00Z');
const idleFor = (days: number, fields: Partial<Task> = {}): Task => ({
  id: 't1', title: 'Forgotten', type: 'chore', category: 'todo', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  lastActivityAt: new Date(NOW.getTime() - days * 86_400_000).toISOString(), ...fields,
});
const signal = (task: Task) => {
  const { unmount } = render(<TaskCard task={task} column="todo" />);
  const text = screen.queryByTestId('idle-days')?.querySelector('.sr-only')?.textContent ?? null;
  unmount();
  return text;
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  useAppStore.setState({ spaces: [], activeSpaceId: 's', filters: {}, detailTask: null });
});
afterEach(() => { vi.useRealTimers(); });

describe('TaskCard — days without activity', () => {
  it('says so from a week on', () => {
    expect(signal(idleFor(6.9))).toBeNull();
    expect(signal(idleFor(7))).toBe('Idle for 7 days');
  });

  it('says so sooner when the board is filtered by fewer days, and no later when by more', () => {
    useAppStore.setState({ filters: { idleDays: 1 } });
    expect(signal(idleFor(1))).toBe('Idle for 1 day');
    useAppStore.setState({ filters: { idleDays: 30 } });
    expect(signal(idleFor(8))).toBe('Idle for 8 days');
  });

  it('says so also while an agent holds it, as the filter finds it', () => {
    const worker = { harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, state: 'blocked', blockReason: 'Which key?', lastSeenAt: NOW.toISOString() } as never;
    expect(signal(idleFor(9, { worker }))).toBe('Idle for 9 days');
  });

  it('is not said of a done issue, of an epic, or without the date', () => {
    expect(signal(idleFor(9, { category: 'done' }))).toBeNull();
    expect(signal(idleFor(9, { type: 'epic' }))).toBeNull();
    expect(signal(idleFor(9, { lastActivityAt: undefined }))).toBeNull();
  });
});
