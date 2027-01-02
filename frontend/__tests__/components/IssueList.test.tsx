import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as api from '@/api/client';
import { FilterBar } from '@/components/layout/FilterBar';
import { IssueList } from '@/components/list/IssueList';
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
  getIssuePeople: vi.fn(async () => ({ assignees: [], harnesses: [] })),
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
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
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
    fireEvent.click(await screen.findByRole('button', { name: 'Unassigned' }));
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
    const group = within(await screen.findByRole('group', { name: 'No activity for' }));
    expect(group.getAllByRole('radio').map((radio) => radio.closest('label')!.textContent)).toEqual(['Any', '1 day or more', '3 days or more', '5 days or more', '7 days or more', '30 days or more']);
    expect(group.getByRole('radio', { name: '5 days or more' })).toBeChecked();
    fireEvent.click(group.getByRole('radio', { name: '3 days or more' }));
    expect(useAppStore.getState().filters).toEqual({ idleDays: 3 });
    fireEvent.click(group.getByRole('radio', { name: 'Any' }));
    expect(useAppStore.getState().filters).toEqual({});
  });

  it('keeps the rest under More filters, which opens by itself and says how many while one of them is on', async () => {
    useAppStore.setState({ loadBoard: vi.fn(async () => {}) });
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    const more = await screen.findByTestId('more-filters');
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('group', { name: 'Due' })).toBeNull();
    fireEvent.click(more);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bug' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Overdue' }));
    expect(useAppStore.getState().filters).toEqual({ type: ['bug'], due: 'overdue' });
    fireEvent.click(more);
    expect(more).toHaveTextContent('More filters · 2');
    fireEvent.click(screen.getByTestId('filter-button'));
    fireEvent.click(screen.getByTestId('filter-button'));
    expect(screen.getByTestId('more-filters')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('radio', { name: 'Overdue' })).toBeChecked();
  });

  it('offers only who has issues here, you first, and whoever a link asks for', async () => {
    useAppStore.setState({ filters: { assignee: ['Left'] }, loadBoard: vi.fn(async () => {}) });
    useAuthStore.setState({ status: { user: { role: 'member', name: 'Pam' } }, people: [{ id: 'm1', name: 'Pam', active: true }, { id: 'm2', name: 'Ana', active: true }, { id: 'm3', name: 'Idle', active: true }], loadPeople: vi.fn(async () => {}) } as never);
    vi.mocked(api.getIssuePeople).mockResolvedValue({ assignees: ['Ana', 'Codex', 'Pam'], harnesses: ['codex'] });
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    await waitFor(() => expect(within(screen.getByRole('group', { name: 'Assignee' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Pam', 'Ana', 'Codex', 'Left', 'Unassigned']));
    expect(within(screen.getByRole('group', { name: 'Agent' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Codex']);
  });

  it('under a finger, opening it does not bring up the keyboard', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query === '(pointer: coarse)', media: query, addEventListener: () => {}, removeEventListener: () => {} }) as never);
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    expect(await screen.findByTestId('filter-panel')).toHaveFocus();
    vi.restoreAllMocks();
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

describe('saved filters, inside the filter', () => {
  const saved = (fields: Partial<SavedFilter>): SavedFilter => ({
    id: 'f1', name: 'Urgent', shared: false, filters: { priority: ['urgent'] }, mine: true, canChange: true, ...fields,
  });
  const has = (...list: SavedFilter[]) => vi.mocked(api.getSavedFilters).mockResolvedValue(list);
  const openPanel = async () => {
    render(<FilterBar />);
    await act(async () => {});
    fireEvent.click(screen.getByTestId('filter-button'));
    await act(async () => {});
    return screen.getByTestId('filter-panel');
  };
  const row = (name: string) => within(screen.getByRole('group', { name: 'Saved' })).getByRole('button', { name: new RegExp(`^${name}`) });
  const choose = (of: string, action: string) => {
    fireEvent.click(screen.getByRole('button', { name: `More for ${of}` }));
    fireEvent.click(screen.getByRole('menuitem', { name: action }));
  };
  const typeName = (value: string) => fireEvent.change(screen.getByTestId('saved-filter-name'), { target: { value } });
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  beforeEach(() => {
    useAppStore.setState({ loadBoard: vi.fn(async () => {}) });
    has();
  });

  it('applies one whole, closes, and says which is on', async () => {
    has(saved({ name: 'Pam agents', filters: { q: 'pay', harness: ['codex'], workingFor: ['m1'], waiting: true } }), saved({ id: 'f2' }));
    useAppStore.setState({ filters: { q: 'other', status: ['todo'] } });
    await openPanel();
    expect(row('Pam agents')).toHaveAttribute('aria-current', 'false');
    fireEvent.click(row('Pam agents'));
    expect(screen.queryByTestId('filter-panel')).toBeNull();
    expect(screen.getByTestId('filter-button')).toHaveFocus();
    expect(useAppStore.getState().filters).toEqual({ q: 'pay', harness: ['codex'], workingFor: ['m1'], waiting: true });
    press('Filter · 4');
    expect(row('Pam agents')).toHaveAttribute('aria-current', 'true');
    expect(row('Urgent')).toHaveAttribute('aria-current', 'false');
  });

  it('values in another order are the same filter', async () => {
    useAppStore.setState({ filters: { status: ['b', 'a'] } });
    has(saved({ name: 'AB', filters: { status: ['a', 'b'] } }));
    await openPanel();
    expect(row('AB')).toHaveAttribute('aria-current', 'true');
  });

  it('saves what is on, for the team if asked, and the panel stays', async () => {
    useAppStore.setState({ filters: { q: 'pay', harness: ['codex'] } });
    vi.mocked(api.createSavedFilter).mockResolvedValue(saved({}));
    const panel = await openPanel();
    press('Save this filter');
    typeName(' Mine ');
    fireEvent.click(screen.getByRole('checkbox', { name: 'For the whole team' }));
    press('Save');
    await waitFor(() => expect(screen.queryByTestId('saved-filter-name')).toBeNull());
    expect(api.createSavedFilter).toHaveBeenCalledWith('s', { name: 'Mine', shared: true, filters: { q: 'pay', harness: ['codex'] } });
    expect(panel).toHaveFocus();
  });

  it('with nothing on, there is nothing to save nor clear', async () => {
    await openPanel();
    expect(screen.queryByTestId('save-filter')).toBeNull();
    expect(screen.queryByTestId('filter-clear-panel')).toBeNull();
  });

  it('Clear leaves nothing on, nor in the text', async () => {
    useAppStore.setState({ filters: { q: 'pay', priority: ['urgent'] } });
    await openPanel();
    fireEvent.click(screen.getByTestId('filter-clear-panel'));
    expect(useAppStore.getState().filters).toEqual({});
    expect(screen.getByTestId('filter-text')).toHaveValue('');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(useAppStore.getState().filters).toEqual({});
  });

  it('a refused name stays, with the reason; Escape leaves the name and not the filter', async () => {
    useAppStore.setState({ filters: { q: 'pay' } });
    vi.mocked(api.createSavedFilter).mockRejectedValue(new Error('You already have a filter called "Mine"'));
    await openPanel();
    press('Save this filter');
    typeName('Mine');
    press('Save');
    expect((await screen.findByRole('alert')).textContent).toContain('already have');
    expect(screen.getByTestId('saved-filter-name')).toHaveValue('Mine');
    fireEvent.keyDown(screen.getByTestId('saved-filter-name'), { key: 'Escape' });
    expect(screen.queryByTestId('saved-filter-name')).toBeNull();
    expect(screen.getByTestId('filter-panel')).toBeInTheDocument();
  });

  it('whoever can only read saves only for themselves', async () => {
    useAuthStore.setState({ status: { user: { role: 'viewer' } } } as never);
    useAppStore.setState({ filters: { q: 'pay' } });
    await openPanel();
    press('Save this filter');
    expect(screen.queryByTestId('saved-filter-team')).toBeNull();
  });

  it('renames one, and shares it', async () => {
    has(saved({}));
    vi.mocked(api.updateSavedFilter).mockResolvedValue(saved({ name: 'New' }));
    await openPanel();
    choose('Urgent', 'Rename');
    expect(screen.getByTestId('saved-filter-name')).toHaveValue('Urgent');
    typeName('New');
    fireEvent.click(screen.getByTestId('saved-filter-team'));
    press('Save');
    await waitFor(() => expect(api.updateSavedFilter).toHaveBeenCalledWith('s', 'f1', { name: 'New', shared: true }));
  });

  it('an admin only renames one of someone else', async () => {
    has(saved({ shared: true, mine: false }));
    vi.mocked(api.updateSavedFilter).mockResolvedValue(saved({ name: 'New' }));
    await openPanel();
    choose('Urgent', 'Rename');
    expect(screen.queryByTestId('saved-filter-team')).toBeNull();
    typeName('New');
    press('Save');
    await waitFor(() => expect(api.updateSavedFilter).toHaveBeenCalledWith('s', 'f1', { name: 'New' }));
  });

  it('asks before deleting one, and says if it is the team\'s', async () => {
    has(saved({ shared: true }));
    vi.mocked(api.deleteSavedFilter).mockResolvedValue({ deleted: true, id: 'f1' });
    const panel = await openPanel();
    choose('Urgent', 'Delete filter');
    expect(screen.getByTestId('saved-filter-confirm').textContent).toContain('for the whole team');
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveAccessibleDescription('Delete “Urgent” for the whole team?');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Keep' }), { key: 'Escape' });
    expect(panel).toBeInTheDocument();
    expect(screen.queryByTestId('saved-filter-confirm')).toBeNull();
    expect(api.deleteSavedFilter).not.toHaveBeenCalled();
    choose('Urgent', 'Delete filter');
    has();
    press('Delete');
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Saved' })).toBeNull());
    expect(api.deleteSavedFilter).toHaveBeenCalledWith('s', 'f1');
    expect(panel).toHaveFocus();
  });

  it('one that cannot be changed offers no way to, and can still be kept as your own', async () => {
    useAppStore.setState({ filters: { priority: ['urgent'] } });
    has(saved({ shared: true, mine: false, canChange: false }));
    await openPanel();
    expect(row('Urgent')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More for Urgent' })).toBeNull();
    expect(screen.getByTestId('save-filter')).toBeInTheDocument();
  });

  it('a press in the menu of one does not close the filter', async () => {
    has(saved({}));
    await openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'More for Urgent' }));
    fireEvent.pointerDown(screen.getByRole('menuitem', { name: 'Rename' }));
    expect(screen.getByTestId('filter-panel')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    expect(screen.queryByTestId('filter-panel')).toBeNull();
  });

  it('says so when they could not be loaded', async () => {
    vi.mocked(api.getSavedFilters).mockRejectedValue(new Error('down'));
    expect((await openPanel()).textContent).toContain('could not be loaded');
  });

  it('an answer from before a deletion does not bring it back', async () => {
    let early: (value: SavedFilter[]) => void = () => {};
    has(saved({}));
    vi.mocked(api.deleteSavedFilter).mockResolvedValue({ deleted: true, id: 'f1' });
    render(<FilterBar />);
    await act(async () => {});
    vi.mocked(api.getSavedFilters).mockReturnValueOnce(new Promise((resolve) => { early = resolve; }));
    fireEvent.click(screen.getByTestId('filter-button'));
    has();
    choose('Urgent', 'Delete filter');
    press('Delete');
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Saved' })).toBeNull());
    await act(async () => { early([saved({})]); });
    expect(screen.queryByRole('group', { name: 'Saved' })).toBeNull();
  });

  it('with the last filter removed while naming it, there is nothing to save', async () => {
    useAppStore.setState({ filters: { priority: ['high'] } });
    await openPanel();
    press('Save this filter');
    typeName('Mine');
    press('High');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('a change answered when already in another space does not bring what the first one has', async () => {
    let answer: () => void = () => {};
    vi.mocked(api.getSavedFilters).mockImplementation(async (space) => (space === 's' ? [saved({})] : []));
    vi.mocked(api.deleteSavedFilter).mockReturnValue(new Promise((resolve) => { answer = () => resolve({ deleted: true, id: 'f1' }); }));
    await openPanel();
    choose('Urgent', 'Delete filter');
    press('Delete');
    await act(async () => useAppStore.setState({ activeSpaceId: 'other' }));
    await act(async () => answer());
    expect(screen.queryByRole('group', { name: 'Saved' })).toBeNull();
  });

  it('those of another space do not stay when moving to one', async () => {
    has(saved({}));
    await openPanel();
    expect(row('Urgent')).toBeInTheDocument();
    has();
    await act(async () => useAppStore.setState({ activeSpaceId: 'other' }));
    expect(screen.queryByRole('group', { name: 'Saved' })).toBeNull();
  });
});

describe('agent filters in the bar', () => {
  beforeEach(() => {
    vi.mocked(api.getIssuePeople).mockResolvedValue({ assignees: ['Pam'], harnesses: ['codex'] });
    useAuthStore.setState({ people: [{ id: 'm1', name: 'Pam', email: '', role: 'member', active: true }], loadPeople: vi.fn(async () => {}) } as never);
    useAppStore.setState({ loadBoard: vi.fn(async () => {}) });
  });

  it('tells apart the tokens of the agent filters to remove them', () => {
    useAppStore.setState({ filters: { waiting: true, claimable: true } });
    render(<FilterBar />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Agents: Only what they may take' }));
    expect(useAppStore.getState().filters).toEqual({ waiting: true });
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Agents: Waiting for an answer' }));
    expect(useAppStore.getState().filters).toEqual({});
  });

  it('chooses an agent and a member from the panel', async () => {
    render(<FilterBar />);
    fireEvent.click(screen.getByTestId('filter-button'));
    fireEvent.click(await screen.findByRole('button', { name: 'Codex' }));
    fireEvent.click(screen.getByTestId('more-filters'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pam' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Only what agents may take' }));
    expect(useAppStore.getState().filters).toEqual({ harness: ['codex'], workingFor: ['m1'], claimable: true });
    expect(screen.getByTestId('filter-token-harness').textContent).toContain('Codex');
    expect(screen.getByTestId('filter-token-workingFor').textContent).toContain('Pam');
  });
});
