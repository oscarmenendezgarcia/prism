import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as api from '@/api/client';
import { FilterBar } from '@/components/layout/FilterBar';
import { IssueList } from '@/components/list/IssueList';
import { SavedFilters } from '@/components/layout/SavedFilters';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useListStore } from '@/stores/useListStore';
import { DEFAULT_SORT } from '@/utils/issueFilters';
import type { SavedFilter, Task } from '@/types';

vi.mock('@/api/client', async (original) => ({
  ...(await original<typeof api>()),
  getIssues: vi.fn(),
  getIssueIds: vi.fn(),
  updateIssues: vi.fn(),
  getLabels: vi.fn(async () => ['web']),
  getSavedFilters: vi.fn(async () => []),
  createSavedFilter: vi.fn(),
  updateSavedFilter: vi.fn(),
  deleteSavedFilter: vi.fn(),
  getBoard: vi.fn(async () => null),
  getAssignees: vi.fn(async () => []),
  getWorkerHarnesses: vi.fn(async () => ({ harnesses: [], executor: false })),
}));

const statuses = [{ id: 'todo', name: 'To do', category: 'todo' }, { id: 'done', name: 'Done', category: 'done' }] as const;
const issue = (n: number, fields: Partial<Task> = {}): Task => ({
  id: `t${n}`, key: `WEB-${n}`, title: `Issue ${n}`, type: 'bug', statusId: 'todo', priority: 'high', createdAt: '', updatedAt: '', ...fields,
});
const answer = (tasks: Task[], total = tasks.length) => vi.mocked(api.getIssues).mockResolvedValue({ data: { tasks, total }, etag: 'v' });

beforeEach(() => {
  vi.clearAllMocks();
  useAppStore.setState({
    activeSpaceId: 's', filters: {}, listSort: DEFAULT_SORT, view: 'list', epics: [], columnTotals: {},
    spaces: [{ id: 's', name: 'S', statuses: [...statuses] }] as never, detailTask: null,
  });
  useListStore.setState({ rows: {}, total: null, failed: false, selected: new Set() });
  useAuthStore.setState({ status: { user: { role: 'member' } } } as never);
});

describe('IssueList', () => {
  it('shows what a row has', async () => {
    answer([issue(1, { assigned: 'Ana López', epic: { id: 'e', title: 'Checkout' }, estimate: 5, dueDate: '2020-02-03', category: 'todo' })]);
    render(<IssueList />);
    const row = await screen.findByTestId('issue-row');
    for (const text of ['WEB-1', 'Issue 1', 'To do', 'High', 'Ana López', 'Bug', 'Checkout', '5']) {
      expect(row.textContent).toContain(text);
    }
  });

  it('shows the agent of a row, and why it waits for you', async () => {
    const worker = {
      harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: null, label: null, state: 'blocked', blockReason: 'Which database?',
      branch: null, claimedAt: '', lastSeenAt: new Date(Date.now() - 12 * 60_000).toISOString(), expiresAt: '',
    } as never;
    const waitingFor = { kind: 'question', member: null, from: { id: 'm1', name: 'Pam', agent: null }, text: 'Which database?', since: new Date(Date.now() - 12 * 60_000).toISOString() } as const;
    const answered = { ...waitingFor, kind: 'answered', member: waitingFor.from, from: { id: 'm2', name: 'Bea', agent: null }, text: 'Postgres' } as const;
    answer([issue(1, { worker, waitingFor }), issue(2), issue(3, { worker, waitingFor: answered })]);
    render(<IssueList />);
    const rows = await screen.findAllByTestId('issue-row');
    expect(rows[0].querySelector('[data-testid="worker-chip"]')).toHaveAttribute('data-state', 'blocked');
    expect(rows[0].querySelector('[data-testid="signal-cell"]')!.textContent).toBe('Waiting for you: Which database? · 12 min ago');
    expect(rows[1].querySelector('[data-testid="worker-chip"]')).toBeNull();
    // Narrower screens hide that column: it goes under the title instead.
    expect(rows[0].querySelectorAll('[data-testid="row-wait"]')).toHaveLength(2);
    expect(rows[1].querySelector('[data-testid="row-agent"]')).toBeNull();
    expect(rows[0].querySelector('[data-testid="agent-cell"] [data-testid="worker-chip"]')!.getAttribute('title')).toContain('Waiting for an answer\nLast seen 12 min ago');
    expect(rows[2].querySelector('[data-testid="agent-cell"] [data-testid="worker-chip"]')!.getAttribute('title')).toContain('Answered, not resumed yet\nLast seen 12 min ago');
    fireEvent.click(screen.getByTestId('sort-agent'));
    expect(useAppStore.getState().listSort).toEqual({ field: 'agent', dir: 'asc' });
  });

  it('a working agent goes quiet in its row while no new data comes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const worker = {
        harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: null, label: null, state: 'working', blockReason: null,
        branch: null, claimedAt: '', lastSeenAt: new Date(Date.now() - 9 * 60_000).toISOString(), expiresAt: '', lastProgress: null,
      } as never;
      answer([issue(1, { worker })]);
      render(<IssueList />);
      const row = await screen.findByTestId('issue-row');
      expect(row.querySelector('[data-testid="signal-cell"]')!.textContent).toBe('Working · 9 min ago');
      expect(row.querySelector('[data-testid="agent-cell"] [data-testid="worker-chip"]')!.getAttribute('title')).toContain('Working\nLast seen 9 min ago');
      act(() => { vi.advanceTimersByTime(2 * 60_000); });
      expect(row.querySelector('[data-testid="worker-chip"]')).toHaveAttribute('data-state', 'stale');
      expect(row.querySelector('[data-testid="signal-cell"]')!.textContent).toBe('Last seen 11 min ago');
      expect(row.querySelector('[data-testid="agent-cell"] [data-testid="worker-chip"]')!.getAttribute('title')).toBe('Codex · Pam\nLast seen 11 min ago');
    } finally {
      vi.useRealTimers();
    }
  });

  it('only puts in the page the rows that show', async () => {
    answer(Array.from({ length: 100 }, (_, i) => issue(i)), 10000);
    render(<IssueList />);
    await screen.findAllByTestId('issue-row');
    expect(screen.getAllByTestId('issue-row').length).toBeLessThan(60);
  });

  it('orders by a heading, and the other way the second time', async () => {
    answer([issue(1)]);
    render(<IssueList />);
    await screen.findByTestId('issue-row');
    fireEvent.click(screen.getByTestId('sort-priority'));
    expect(useAppStore.getState().listSort).toEqual({ field: 'priority', dir: 'asc' });
    await waitFor(() => expect(vi.mocked(api.getIssues).mock.lastCall![1].sort.field).toBe('priority'));
    fireEvent.click(screen.getByTestId('sort-priority'));
    expect(useAppStore.getState().listSort).toEqual({ field: 'priority', dir: 'desc' });
    expect(screen.getByRole('columnheader', { name: /priority/i })).toHaveAttribute('aria-sort', 'descending');
  });

  it('opens the issue from its row, and selecting does not', async () => {
    const open = vi.fn();
    useAppStore.setState({ openDetailPanel: open });
    answer([issue(1)]);
    render(<IssueList />);
    await screen.findByTestId('issue-row');
    fireEvent.click(screen.getByLabelText('Select WEB-1'));
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Issue 1'));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('whoever can only read cannot select', async () => {
    useAuthStore.setState({ status: { user: { role: 'viewer' } } } as never);
    answer([issue(1)]);
    render(<IssueList />);
    await screen.findByTestId('issue-row');
    expect(screen.queryByTestId('select-all')).toBeNull();
    expect(screen.queryByLabelText('Select WEB-1')).toBeNull();
  });

  it('says when no issue matches, and clears from there', async () => {
    useAppStore.setState({ filters: { q: 'nothing' } });
    answer([]);
    render(<IssueList />);
    await screen.findByTestId('list-empty');
    fireEvent.click(screen.getByText('Clear filters'));
    expect(useAppStore.getState().filters).toEqual({});
  });

  it('asks before changing what is selected, and goes on only if told', async () => {
    answer([issue(1), issue(2)]);
    vi.mocked(api.updateIssues).mockResolvedValue({ updated: 1 });
    render(<IssueList />);
    await screen.findAllByTestId('issue-row');
    fireEvent.click(screen.getByLabelText('Select WEB-2'));
    expect(screen.getByTestId('bulk-count').textContent).toBe('1 selected');
    fireEvent.change(screen.getByTestId('bulk-priority'), { target: { value: 'urgent' } });
    expect(api.updateIssues).not.toHaveBeenCalled();
    expect(screen.getByTestId('bulk-confirm').textContent).toContain('set priority to Urgent');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.updateIssues).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('bulk-priority'), { target: { value: 'urgent' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change 1 issue' }));
    await waitFor(() => expect(api.updateIssues).toHaveBeenCalledWith('s', ['t2'], { priority: 'urgent' }));
    await waitFor(() => expect(screen.queryByTestId('bulk-bar')).toBeNull());
    expect(screen.getByTestId('select-all')).toHaveFocus();
  });

  it('an issue that shows in two pages for a moment leaves no row behind', async () => {
    answer([issue(1), issue(2)]);
    render(<IssueList />);
    await screen.findAllByTestId('issue-row');
    const a = issue(1); const b = issue(2);
    act(() => useListStore.setState({ rows: { 0: a, 1: b, 2: b }, total: 3 }));
    act(() => useListStore.setState({ rows: { 0: issue(9), 1: a, 2: b }, total: 3 }));
    expect(screen.getAllByTestId('issue-row').map((r) => r.textContent?.slice(0, 5))).toEqual(['WEB-9', 'WEB-1', 'WEB-2']);
  });

  it('says how long the list is to whoever cannot see it', async () => {
    answer([issue(1)], 10000);
    render(<IssueList />);
    await screen.findByTestId('issue-row');
    expect(screen.getByRole('table')).toHaveAttribute('aria-rowcount', '10001');
    expect(screen.getByTestId('issue-row')).toHaveAttribute('aria-rowindex', '2');
  });

  it('unassigning is a choice of its own', async () => {
    answer([issue(1)]);
    vi.mocked(api.updateIssues).mockResolvedValue({ updated: 1 });
    render(<IssueList />);
    await screen.findByTestId('issue-row');
    fireEvent.click(screen.getByLabelText('Select WEB-1'));
    fireEvent.change(screen.getByLabelText('Change assignee'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change 1 issue' }));
    await waitFor(() => expect(api.updateIssues).toHaveBeenCalledWith('s', ['t1'], { assigned: '' }));
  });
});

describe('FilterBar', () => {
  it('does not count the issues of a board that has not arrived', () => {
    useAppStore.setState({ view: 'board', columnTotals: {} });
    render(<FilterBar />);
    expect(screen.queryByTestId('filter-total')).not.toBeInTheDocument();
  });

  it('says in words how many are done, also where it shows only the figures', () => {
    useAppStore.setState({ view: 'board', columnTotals: { todo: 900, done: 1200 } });
    render(<FilterBar />);
    const [figures, words] = screen.getByTestId('filter-total').children;
    expect(figures).toHaveTextContent('1.2K/2.1K');
    expect(figures).toHaveAttribute('aria-hidden', 'true');
    expect(words).toHaveTextContent('1,200 of 2,100 done');
    expect(words).toHaveClass('sr-only');
  });

  it('the three views follow one rule: icon and word show or hide alike', () => {
    render(<FilterBar />);
    const looks = ['board', 'list', 'artifacts'].map((id) => [...screen.getByTestId(`view-${id}`).children].map((c) => c.className));
    expect(looks[1]).toEqual(looks[0]);
    expect(looks[2]).toEqual(looks[0]);
    expect(looks[0][1]).toContain('min-[375px]:not-sr-only');
  });

  it('switches the view', () => {
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('view-board'));
    expect(useAppStore.getState().view).toBe('board');
    expect(screen.getByTestId('view-board')).toHaveAttribute('aria-pressed', 'true');
  });

  it('a choice in the panel filters at once, and shows as a token to remove', async () => {
    useAppStore.setState({ loadBoard: vi.fn(async () => {}) });
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Done' }));
    expect(useAppStore.getState().filters).toEqual({ status: ['done'] });
    expect(screen.getByTestId('filter-token-status').textContent).toContain('Done');
    expect(screen.getByTestId('filter-button').textContent).toContain('1');
    fireEvent.click(screen.getByLabelText('Remove filter Status: Done'));
    expect(useAppStore.getState().filters).toEqual({});
  });

  it('none is a value like any other', async () => {
    useAppStore.setState({ loadBoard: vi.fn(async () => {}) });
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Unassigned' }));
    expect(useAppStore.getState().filters).toEqual({ assignee: [''] });
    expect(screen.getByTestId('filter-token-assignee').textContent).toContain('Unassigned');
  });

  it('text waits until you stop typing', async () => {
    const load = vi.fn(async () => {});
    useAppStore.setState({ loadBoard: load });
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    fireEvent.change(await screen.findByTestId('filter-text'), { target: { value: 'pay' } });
    expect(useAppStore.getState().filters).toEqual({});
    await waitFor(() => expect(useAppStore.getState().filters).toEqual({ q: 'pay' }));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('Escape closes the panel and goes back to its button', async () => {
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    await screen.findByTestId('filter-panel');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('filter-panel')).toBeNull();
    expect(screen.getByTestId('filter-button')).toHaveFocus();
  });

  it('the caption of the text is not a way to clear everything', async () => {
    useAppStore.setState({ filters: { q: 'x' }, loadBoard: vi.fn(async () => {}) });
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    fireEvent.click(await screen.findByText('Text', { selector: 'span.block' }));
    expect(useAppStore.getState().filters).toEqual({ q: 'x' });
    expect(screen.getByLabelText('Text')).toBe(screen.getByTestId('filter-text'));
  });

  it('removing the text while the panel is open does not bring it back on closing', async () => {
    useAppStore.setState({ filters: { q: 'x' }, loadBoard: vi.fn(async () => {}) });
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    await screen.findByTestId('filter-panel');
    fireEvent.click(screen.getByLabelText('Remove filter Text: x'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(useAppStore.getState().filters).toEqual({});
  });

  it('what was typed counts even if the panel closes at once', async () => {
    useAppStore.setState({ loadBoard: vi.fn(async () => {}) });
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    fireEvent.change(await screen.findByTestId('filter-text'), { target: { value: 'pay' } });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(useAppStore.getState().filters).toEqual({ q: 'pay' });
  });

  it('filters by days without activity, and keeps the days a link asked for among the options', async () => {
    useAppStore.setState({ filters: { idleDays: 5 }, loadBoard: vi.fn(async () => {}) });
    render(<FilterBar />);
    expect(screen.getByTestId('filter-token-idleDays').textContent).toContain('5 days or more');
    fireEvent.click(screen.getByTestId('filter-button'));
    const group = within(await screen.findByRole('group', { name: 'Idle for' }));
    expect(group.getAllByRole('radio').map((radio) => radio.closest('label')!.textContent)).toEqual(['Any', '1 day or more', '3 days or more', '5 days or more', '7 days or more', '30 days or more']);
    expect(group.getByRole('radio', { name: '5 days or more' })).toBeChecked();
    fireEvent.click(group.getByRole('radio', { name: '3 days or more' }));
    expect(useAppStore.getState().filters).toEqual({ idleDays: 3 });
    fireEvent.click(group.getByRole('radio', { name: 'Any' }));
    expect(useAppStore.getState().filters).toEqual({});
  });

  it('opens one panel at a time, also by keyboard', async () => {
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    await screen.findByTestId('filter-panel');
    fireEvent.click(screen.getByTestId('saved-filters-button'));
    await screen.findByTestId('saved-filters-panel');
    expect(screen.queryByTestId('filter-panel')).toBeNull();
    fireEvent.click(screen.getByTestId('filter-button'));
    await screen.findByTestId('filter-panel');
    expect(screen.queryByTestId('saved-filters-panel')).toBeNull();
  });

  it('a filter by what no longer exists says so, and can be removed', () => {
    useAppStore.setState({ filters: { epic: ['gone'], status: ['removed'] }, epics: [], loadBoard: vi.fn(async () => {}) });
    render(<FilterBar />);
    expect(screen.getByTestId('filter-token-epic').textContent).toContain('Deleted epic');
    expect(screen.getByTestId('filter-token-status').textContent).toContain('Deleted status');
    fireEvent.click(screen.getByLabelText('Remove filter Epic: Deleted epic'));
    expect(useAppStore.getState().filters).toEqual({ status: ['removed'] });
  });

  it('Clear removes them all', () => {
    useAppStore.setState({ filters: { q: 'x', status: ['todo'] }, loadBoard: vi.fn(async () => {}) });
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-clear'));
    expect(useAppStore.getState().filters).toEqual({});
  });

  it('says how many issues that leaves, by view', () => {
    const statuses = [{ id: 'todo', name: 'To do', category: 'todo' as const }, { id: 'done', name: 'Done', category: 'done' as const }];
    useAppStore.setState({ view: 'board', columnTotals: { todo: 3, done: 1 }, activeSpaceId: 'sp-progress', spaces: [{ id: 'sp-progress', name: 'S', statuses, createdAt: '', updatedAt: '' }] } as never);
    useListStore.setState({ total: 9 });
    const { rerender } = render(<FilterBar />);
    // The board says how far along it is: «1 of 4 done», and «1/4» on a phone.
    expect(screen.getByText('1 of 4 done')).toBeInTheDocument();
    expect(screen.getByText('1/4')).toBeInTheDocument();
    act(() => useAppStore.setState({ view: 'list' }));
    rerender(<FilterBar />);
    expect(screen.getByTestId('filter-total').textContent).toBe('9 issues');
  });
});

describe('the progress of an empty board', () => {
  it('is not there: «0 of 0 done» says nothing', () => {
    useAppStore.setState({ view: 'board', columnTotals: { todo: 0, done: 0 }, filters: {} } as never);
    render(<FilterBar />);
    expect(screen.queryByTestId('board-progress')).not.toBeInTheDocument();
  });
});

/** As the bar holds it. */
function Saved() {
  const [open, setOpen] = useState(false);
  return <SavedFilters open={open} onOpenChange={setOpen} />;
}

describe('SavedFilters', () => {
  const saved = (fields: Partial<SavedFilter>): SavedFilter => ({
    id: 'f1', name: 'Urgent', shared: false, filters: { priority: ['urgent'] }, mine: true, canChange: true, ...fields,
  });
  const openPanel = async () => {
    fireEvent.click(screen.getByTestId('saved-filters-button'));
    return screen.findByTestId('saved-filters-panel');
  };

  beforeEach(() => {
    useAppStore.setState({ loadBoard: vi.fn(async () => {}) });
    vi.mocked(api.getSavedFilters).mockResolvedValue([]);
  });

  it('applies one, and shows when it is what is on', async () => {
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({})]);
    render(<Saved />);
    await openPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Urgent' }));
    expect(useAppStore.getState().filters).toEqual({ priority: ['urgent'] });
    await waitFor(() => expect(screen.getByTestId('saved-filters-button').textContent).toContain('Urgent'));
    expect(screen.queryByTestId('saved-filters-panel')).toBeNull();
  });

  it('keeps the agent filters, and applies them', async () => {
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({ name: 'Pam agents', filters: { harness: ['codex'], workingFor: ['m1'], waiting: true } })]);
    render(<Saved />);
    await openPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Pam agents' }));
    expect(useAppStore.getState().filters).toEqual({ harness: ['codex'], workingFor: ['m1'], waiting: true });
    await waitFor(() => expect(screen.getByTestId('saved-filters-button').textContent).toContain('Pam agents'));
  });

  it('saves the agent filters with the rest', async () => {
    useAppStore.setState({ filters: { harness: ['codex'], workingFor: ['m1'], waiting: true } });
    vi.mocked(api.createSavedFilter).mockResolvedValue(saved({}));
    render(<Saved />);
    await openPanel();
    fireEvent.click(screen.getByTestId('save-filter'));
    fireEvent.change(await screen.findByTestId('saved-filter-name'), { target: { value: 'Agents' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.createSavedFilter).toHaveBeenCalledWith('s', { name: 'Agents', shared: false, filters: { harness: ['codex'], workingFor: ['m1'], waiting: true } }));
  });

  it('values in another order are the same filter', async () => {
    useAppStore.setState({ filters: { status: ['b', 'a'] } });
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({ name: 'AB', filters: { status: ['a', 'b'] } })]);
    render(<Saved />);
    await waitFor(() => expect(screen.getByTestId('saved-filters-button').textContent).toContain('AB'));
  });

  it('saves what is on, for the team if asked', async () => {
    useAppStore.setState({ filters: { q: 'pay' } });
    vi.mocked(api.createSavedFilter).mockResolvedValue(saved({}));
    render(<Saved />);
    await openPanel();
    fireEvent.click(screen.getByTestId('save-filter'));
    fireEvent.change(await screen.findByTestId('saved-filter-name'), { target: { value: ' Mine ' } });
    fireEvent.click(screen.getByTestId('saved-filter-team'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.createSavedFilter).toHaveBeenCalledWith('s', { name: 'Mine', shared: true, filters: { q: 'pay' } }));
    await waitFor(() => expect(screen.queryByTestId('saved-filter-name')).toBeNull());
  });

  it('with nothing on, there is nothing to save, and it says how', async () => {
    render(<Saved />);
    const panel = await openPanel();
    await waitFor(() => expect(panel.textContent).toContain('Choose some filters'));
    expect(screen.queryByTestId('save-filter')).toBeNull();
  });

  it('a refused name stays in the dialog, with the reason', async () => {
    useAppStore.setState({ filters: { q: 'pay' } });
    vi.mocked(api.createSavedFilter).mockRejectedValue(new Error('You already have a filter called "Mine"'));
    render(<Saved />);
    await openPanel();
    fireEvent.click(screen.getByTestId('save-filter'));
    fireEvent.change(await screen.findByTestId('saved-filter-name'), { target: { value: 'Mine' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toContain('already have');
    expect(screen.getByTestId('saved-filter-name')).toHaveValue('Mine');
  });

  it('whoever can only read saves only for themselves', async () => {
    useAuthStore.setState({ status: { user: { role: 'viewer' } } } as never);
    useAppStore.setState({ filters: { q: 'pay' } });
    render(<Saved />);
    await openPanel();
    fireEvent.click(screen.getByTestId('save-filter'));
    await screen.findByTestId('saved-filter-name');
    expect(screen.queryByTestId('saved-filter-team')).toBeNull();
  });

  it('renames', async () => {
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({})]);
    vi.mocked(api.updateSavedFilter).mockResolvedValue(saved({ name: 'New' }));
    render(<Saved />);
    await openPanel();
    fireEvent.click(await screen.findByLabelText('Rename Urgent'));
    const input = await screen.findByTestId('saved-filter-name');
    expect(input).toHaveValue('Urgent');
    fireEvent.change(input, { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSavedFilter).toHaveBeenCalledWith('s', 'f1', { name: 'New', shared: false }));
  });

  it('asks before deleting one, and says if it is the team\'s', async () => {
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({ shared: true })]);
    vi.mocked(api.deleteSavedFilter).mockResolvedValue({ deleted: true, id: 'f1' });
    render(<Saved />);
    await openPanel();
    fireEvent.click(await screen.findByLabelText('Delete Urgent'));
    expect(api.deleteSavedFilter).not.toHaveBeenCalled();
    expect(screen.getByTestId('saved-filter-confirm').textContent).toContain('for the whole team');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.deleteSavedFilter).toHaveBeenCalledWith('s', 'f1'));
  });

  it('one that cannot be changed offers no way to', async () => {
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({ shared: true, mine: false, canChange: false })]);
    render(<Saved />);
    await openPanel();
    await screen.findByRole('button', { name: /Urgent/ });
    expect(screen.queryByLabelText('Rename Urgent')).toBeNull();
    expect(screen.queryByLabelText('Delete Urgent')).toBeNull();
  });

  it('of two that say the same, shows the one chosen', async () => {
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({ id: 'a', name: 'First' }), saved({ id: 'b', name: 'Second' })]);
    render(<Saved />);
    await openPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Second' }));
    await waitFor(() => expect(screen.getByTestId('saved-filters-button').textContent).toContain('Second'));
    expect(screen.getByTestId('saved-filters-button')).toHaveFocus();
  });

  it('what matches one of the team can still be kept as your own', async () => {
    useAppStore.setState({ filters: { priority: ['urgent'] } });
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({ shared: true, mine: false, canChange: false })]);
    render(<Saved />);
    await openPanel();
    await screen.findByRole('button', { name: /^Urgent/ });
    expect(screen.getByTestId('save-filter')).toBeInTheDocument();
  });

  it('the owner can share one they kept', async () => {
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({})]);
    vi.mocked(api.updateSavedFilter).mockResolvedValue(saved({ shared: true }));
    render(<Saved />);
    await openPanel();
    fireEvent.click(await screen.findByLabelText('Rename Urgent'));
    fireEvent.click(await screen.findByTestId('saved-filter-team'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSavedFilter).toHaveBeenCalledWith('s', 'f1', { name: 'Urgent', shared: true }));
  });

  it('an admin only renames one of someone else', async () => {
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({ shared: true, mine: false, canChange: true })]);
    vi.mocked(api.updateSavedFilter).mockResolvedValue(saved({ name: 'New' }));
    render(<Saved />);
    await openPanel();
    fireEvent.click(await screen.findByLabelText('Rename Urgent'));
    expect(screen.queryByTestId('saved-filter-team')).toBeNull();
    fireEvent.change(await screen.findByTestId('saved-filter-name'), { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSavedFilter).toHaveBeenCalledWith('s', 'f1', { name: 'New' }));
  });

  it('the dialog says what it is for', async () => {
    useAppStore.setState({ filters: { q: 'pay' } });
    render(<Saved />);
    await openPanel();
    fireEvent.click(screen.getByTestId('save-filter'));
    expect(await screen.findByRole('dialog', { name: 'Save filter' })).toBeInTheDocument();
  });

  it('says so when they could not be loaded, rather than that there are none', async () => {
    vi.mocked(api.getSavedFilters).mockRejectedValue(new Error('down'));
    render(<Saved />);
    const panel = await openPanel();
    await waitFor(() => expect(panel.textContent).toContain('could not be loaded'));
  });

  it('an answer from before a deletion does not bring it back', async () => {
    let early: (value: SavedFilter[]) => void = () => {};
    vi.mocked(api.getSavedFilters).mockResolvedValueOnce([saved({})]);
    vi.mocked(api.deleteSavedFilter).mockResolvedValue({ deleted: true, id: 'f1' });
    render(<Saved />);
    await waitFor(() => expect(api.getSavedFilters).toHaveBeenCalledTimes(1));
    vi.mocked(api.getSavedFilters).mockReturnValueOnce(new Promise((resolve) => { early = resolve; }));
    await openPanel();
    vi.mocked(api.getSavedFilters).mockResolvedValue([]);
    await waitFor(() => expect(screen.getByLabelText('Delete Urgent')).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText('Delete Urgent'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Urgent' })).toBeNull());
    await act(async () => { early([saved({})]); });
    expect(screen.queryByRole('button', { name: 'Urgent' })).toBeNull();
  });

  it('those of another space do not stay when moving to one', async () => {
    vi.mocked(api.getSavedFilters).mockResolvedValue([saved({})]);
    render(<Saved />);
    await openPanel();
    await screen.findByRole('button', { name: 'Urgent' });
    vi.mocked(api.getSavedFilters).mockResolvedValue([]);
    act(() => useAppStore.setState({ activeSpaceId: 'other' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Urgent' })).toBeNull());
  });
});

describe('agent filters in the bar', () => {
  beforeEach(() => {
    vi.mocked(api.getWorkerHarnesses).mockResolvedValue({ harnesses: [{ id: 'codex', label: 'Codex' }, { id: 'pi', label: 'pi' }], executor: false });
    useAuthStore.setState({ people: [{ id: 'm1', name: 'Pam', email: '', role: 'member', active: true }], loadPeople: vi.fn(async () => {}) } as never);
    useAppStore.setState({ loadBoard: vi.fn(async () => {}) });
  });

  it('tells apart the tokens of the agent filters to remove them', () => {
    useAppStore.setState({ filters: { waiting: true, claimable: true } });
    render(<FilterBar />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Agents: Open to agents' }));
    expect(useAppStore.getState().filters).toEqual({ waiting: true });
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Agents: Waiting for an answer' }));
    expect(useAppStore.getState().filters).toEqual({});
  });

  it('chooses an agent and a member from the panel', async () => {
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    await screen.findAllByLabelText('Codex');
    fireEvent.click(screen.getAllByLabelText('Codex')[1]); // the second Codex: the first is the assignee, for any agent of Codex
    fireEvent.click(screen.getAllByLabelText('Pam')[1]); // the second Pam: the first is an assignee
    fireEvent.click(screen.getByLabelText('Open to agents'));
    expect(useAppStore.getState().filters).toEqual({ harness: ['codex'], workingFor: ['m1'], claimable: true });
    expect(screen.getByTestId('filter-token-harness').textContent).toContain('Codex');
    expect(screen.getByTestId('filter-token-workingFor').textContent).toContain('Pam');
  });
});
