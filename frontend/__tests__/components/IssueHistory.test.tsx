import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { IssueHistory } from '../../src/components/board/IssueHistory';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { getTaskHistory } from '../../src/api/client';
import type { HistoryEntry } from '../../src/types';

vi.mock('../../src/api/client', () => ({ getTaskHistory: vi.fn() }));

useAuthStore.setState({ status: { needsSetup: false, user: { id: 'u', name: 'user', email: '', role: 'admin', active: true } } });

const entry = (field: string, oldValue: string | null, newValue: string | null, actor = 'user', id = 1): HistoryEntry => (
  { id, actor, field, oldValue, newValue, createdAt: '2026-01-01T00:00:00.000Z' }
);

async function lineFor(e: HistoryEntry): Promise<string> {
  vi.mocked(getTaskHistory).mockResolvedValue({ history: [e] });
  render(<IssueHistory spaceId="s1" taskId="t1" />);
  const line = await screen.findByTestId('history-entry');
  // Without the time at the end of the line.
  return line.querySelector('span')!.textContent!;
}

beforeEach(() => {
  vi.mocked(getTaskHistory).mockReset();
});

describe('IssueHistory — lines', () => {
  it.each([
    ['created', null, null, 'You created it'],
    ['description', 'old', 'new', 'You changed the description'],
    ['assigned', null, 'Ana', 'You assigned it to Ana'],
    ['assigned', 'Ana', 'Bea', 'You assigned it to Bea'],
    ['assigned', 'Ana', null, 'You unassigned it'],
    ['status', 'Todo', 'In review', 'You changed status Todo → In review'],
    ['priority', 'low', 'urgent', 'You changed priority Low → Urgent'],
    ['type', 'bug', 'chore', 'You changed type bug → chore'],
    ['title', 'Old', 'New', 'You changed title Old → New'],
    ['labels', 'a, b', 'a', 'You changed labels a, b → a'],
    ['labels', 'a', null, 'You changed labels a to none'],
    ['dueDate', '2020-03-04', '2021-05-06', 'You changed due date Mar 4, 2020 → May 6, 2021'],
    ['dueDate', '2020-03-04', null, 'You changed due date Mar 4, 2020 to none'],
    ['parentId', 'WEB-1', 'WEB-2', 'You changed parent WEB-1 → WEB-2'],
    ['parentId', 'WEB-1', null, 'You changed parent WEB-1 to none'],
    ['dependsOn', null, 'WEB-3, WEB-4', 'You changed dependencies WEB-3, WEB-4'],
    ['artifact', null, 'plan.md', 'You added the result plan.md'],
    ['artifact', 'plan.md', null, 'You deleted the result plan.md'],
    ['somethingNew', 'x', 'y', 'You changed somethingNew x → y'],
  ])('%s from %s to %s', async (field, oldValue, newValue, expected) => {
    expect(await lineFor(entry(field, oldValue, newValue))).toBe(expected);
  });
});

describe('IssueHistory — estimate', () => {
  it('is not said: nothing on screen has it', async () => {
    vi.mocked(getTaskHistory).mockResolvedValue({ history: [entry('estimate', null, '3'), entry('priority', null, 'low')] } as never);
    render(<IssueHistory spaceId="s" taskId="t" />);
    expect(await screen.findAllByTestId('history-entry')).toHaveLength(1);
  });
});

describe('IssueHistory — actor', () => {
  it('says You for whoever is signed in', async () => {
    expect(await lineFor(entry('created', null, null, 'user'))).toMatch(/^You /);
  });

  it('says when a person did it through the ⌘K bar', async () => {
    expect(await lineFor({ ...entry('status', 'Todo', 'Done'), actorKind: 'command_bar' })).toBe('You, with ⌘K, changed status Todo → Done');
  });

  it.each([
    ['user', 'user', 'You approved your own work'],
    ['Ana', 'Ana', 'Ana approved their own work'],
    ['user', 'Hermes · user', 'You approved the work of Hermes · user'],
  ])('%s approves what %s did', async (actor, whose, expected) => {
    expect(await lineFor(entry('approved', whose, null, actor))).toBe(expected);
  });

  it('names anyone else', async () => {
    expect(await lineFor(entry('created', null, null, 'Claude'))).toBe('Claude created it');
  });
});

describe('IssueHistory — list', () => {
  it('keeps the order the server gives, one line each, with the time', async () => {
    vi.mocked(getTaskHistory).mockResolvedValue({
      history: [entry('title', 'a', 'b', 'user', 2), entry('created', null, null, 'Claude', 1)],
    });
    render(<IssueHistory spaceId="s1" taskId="t1" />);
    const lines = await screen.findAllByTestId('history-entry');
    expect(lines.map((l) => l.querySelector('span')!.textContent)).toEqual(['You changed title a → b', 'Claude created it']);
    expect(lines[0].querySelector('time')).toHaveAttribute('datetime', '2026-01-01T00:00:00.000Z');
    expect(getTaskHistory).toHaveBeenCalledWith('s1', 't1');
  });

  it('says it is loading until the answer comes', () => {
    vi.mocked(getTaskHistory).mockReturnValue(new Promise(() => {}));
    render(<IssueHistory spaceId="s1" taskId="t1" />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  it('says so when there is nothing recorded', async () => {
    vi.mocked(getTaskHistory).mockResolvedValue({ history: [] });
    render(<IssueHistory spaceId="s1" taskId="t1" />);
    expect(await screen.findByText(/Nothing recorded yet/)).toBeInTheDocument();
  });

  it('says so when it cannot load', async () => {
    vi.mocked(getTaskHistory).mockRejectedValue(new Error('down'));
    render(<IssueHistory spaceId="s1" taskId="t1" />);
    expect(await screen.findByText('Could not load the history.')).toBeInTheDocument();
    expect(screen.queryByTestId('issue-history')).not.toBeInTheDocument();
  });

  it('loads again when the issue changes, and recovers from a failure', async () => {
    vi.mocked(getTaskHistory).mockRejectedValueOnce(new Error('down'));
    const { rerender } = render(<IssueHistory spaceId="s1" taskId="t1" version="v1" />);
    await screen.findByText('Could not load the history.');
    vi.mocked(getTaskHistory).mockResolvedValue({ history: [entry('created', null, null)] });
    rerender(<IssueHistory spaceId="s1" taskId="t1" version="v2" />);
    expect(await screen.findByTestId('history-entry')).toBeInTheDocument();
    expect(screen.queryByText('Could not load the history.')).not.toBeInTheDocument();
    expect(getTaskHistory).toHaveBeenCalledTimes(2);
  });

  it('does not load again when nothing changed', async () => {
    vi.mocked(getTaskHistory).mockResolvedValue({ history: [] });
    const { rerender } = render(<IssueHistory spaceId="s1" taskId="t1" version="v1" />);
    await waitFor(() => expect(getTaskHistory).toHaveBeenCalledTimes(1));
    rerender(<IssueHistory spaceId="s1" taskId="t1" version="v1" />);
    expect(getTaskHistory).toHaveBeenCalledTimes(1);
  });

  it('ignores a failure for an issue no longer shown', async () => {
    let rejectFirst!: (e: Error) => void;
    vi.mocked(getTaskHistory).mockReturnValueOnce(new Promise((_, reject) => { rejectFirst = reject; }));
    const { rerender } = render(<IssueHistory spaceId="s1" taskId="t1" />);
    vi.mocked(getTaskHistory).mockResolvedValueOnce({ history: [entry('title', 'x', 'second')] });
    rerender(<IssueHistory spaceId="s1" taskId="t2" />);
    await screen.findByText(/second/);
    rejectFirst(new Error('down'));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Could not load the history.')).not.toBeInTheDocument();
    expect(screen.getByTestId('history-entry')).toHaveTextContent('second');
  });

  it('ignores the answer for an issue no longer shown', async () => {
    let resolveFirst!: (v: { history: HistoryEntry[] }) => void;
    vi.mocked(getTaskHistory).mockReturnValueOnce(new Promise((r) => { resolveFirst = r; }));
    const { rerender } = render(<IssueHistory spaceId="s1" taskId="t1" />);
    vi.mocked(getTaskHistory).mockResolvedValueOnce({ history: [entry('title', 'x', 'second')] });
    rerender(<IssueHistory spaceId="s1" taskId="t2" />);
    await screen.findByText(/second/);
    resolveFirst({ history: [entry('title', 'x', 'first')] });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId('history-entry')).toHaveTextContent('second');
    expect(screen.queryByText(/first/)).not.toBeInTheDocument();
  });
});

describe('IssueHistory — agents', () => {
  const meta = { harness: 'codex' as const, harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: 'gpt-5.3-codex', label: null };
  const byAgent = (field: string, oldValue: string | null, newValue: string | null): HistoryEntry => ({ ...entry(field, oldValue, newValue, 'Pam'), actorMeta: meta });

  it.each([
    ['claimed', null, 'Codex · Pam', 'took it with gpt-5.3-codex'],
    ['claimed', 'Hermes · Nina', 'Codex · Pam', 'took it with gpt-5.3-codex from Hermes · Nina, not seen for too long'],
    ['progress', null, 'Tests green', 'reported Tests green'],
    ['blocked', null, 'No SMTP key', 'is blocked: No SMTP key'],
    ['blocked', 'process', 'The build', 'is blocked, waiting for something to finish: The build'],
    ['released', 'Codex · Pam', 'changed plans', 'released it changed plans'],
    ['released', 'Codex · Pam', 'no-token', 'lost the issue: its token was deleted'],
    ['expired', 'Codex · Pam', null, 'lost the issue: not seen for too long (Codex · Pam)'],
    ['submitted', null, 'https://github.com/o/r/pull/9', 'delivered it pull request'],
    ['submitted', null, null, 'delivered it'],
  ])('%s reads as an agent event with its chip', async (field, oldValue, newValue, expected) => {
    const text = await lineFor(byAgent(field, oldValue, newValue));
    expect(text).toContain(expected);
    expect(screen.getByTestId('worker-chip')).toBeInTheDocument();
  });

  it('links the pull request of a delivery', async () => {
    await lineFor(byAgent('submitted', null, 'https://github.com/o/r/pull/9'));
    expect(screen.getByRole('link', { name: 'pull request' })).toHaveAttribute('href', 'https://github.com/o/r/pull/9');
  });

  it.each([
    ['moved', 'Oscar ended the claim of Codex · Pam by moving it', false],
    ['nobody answered', 'Oscar ended the claim of Codex · Pam nobody answered', true],
    [null, 'Oscar ended the claim of Codex · Pam', false],
  ])('a person who ends a claim with %s names whose it was', async (newValue, expected, quoted) => {
    expect(await lineFor(entry('released', 'Codex · Pam', newValue, 'Oscar'))).toBe(expected);
    expect(document.querySelector('q') !== null).toBe(quoted);
    expect(screen.queryByTestId('worker-chip')).toBeNull();
  });

  it('an agent let go by a move reads without quotes', async () => {
    expect(await lineFor(byAgent('released', 'Codex · Pam', 'moved'))).toContain('released it by moving it');
    expect(document.querySelector('q')).toBeNull();
  });

  it('does not put a chip on what a person did', async () => {
    await lineFor(entry('created', null, null));
    expect(screen.queryByTestId('worker-chip')).toBeNull();
  });
});
