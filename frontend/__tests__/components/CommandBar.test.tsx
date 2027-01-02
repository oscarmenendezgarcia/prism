/**
 * The ⌘K bar on a server with a model: a phrase is sent only when asked to, what it suggests is
 * read before it is accepted, and nothing is done twice.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { GlobalSearchModal } from '../../src/components/modals/GlobalSearchModal';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import { DEFAULT_SORT } from '../../src/utils/issueFilters';
import type { BarAction, BarAnswer, BarIssue, SearchResult, Space, User } from '../../src/types';

vi.mock('../../src/api/client', async (original) => ({
  ApiError: (await original<typeof import('../../src/api/client')>()).ApiError,
  getCommandBar: vi.fn(), interpretPhrase: vi.fn(), acceptSuggestion: vi.fn(), rejectSuggestion: vi.fn(),
  searchTasks: vi.fn(), searchArtifacts: vi.fn(), getUsers: vi.fn().mockResolvedValue([]), getSpaces: vi.fn(),
  getBoard: vi.fn().mockResolvedValue(null), getTaskForPanel: vi.fn().mockResolvedValue(null),
  getWorkerHarnesses: vi.fn().mockResolvedValue({ harnesses: [{ id: 'codex', label: 'Codex' }], executor: false }),
}));

const STATUSES = [{ id: 'todo', name: 'To do', category: 'todo' }, { id: 'done', name: 'Done', category: 'done' }] as Space['statuses'];
const SPACES = [
  { id: 'web', name: 'Web', statuses: STATUSES, createdAt: '', updatedAt: '' },
  { id: 'ops', name: 'Ops', statuses: STATUSES, createdAt: '', updatedAt: '' },
];
const ISSUE: BarIssue = { id: 't1', key: 'WEB-1', title: 'Fix the login', statusId: 'todo', assigned: null, labels: ['docs'] };
const MOVE: BarAction = { tool: 'kanban_move_task', args: { spaceId: 'web', id: 't1', to: 'done' } };
const CREATE: BarAction = { tool: 'kanban_create_task', args: { spaceId: 'web', title: 'Invented title', type: 'bug' } };

const suggests = (action: BarAction, issue: BarIssue | null = ISSUE, id = 'p1') =>
  vi.mocked(api.interpretPhrase).mockResolvedValue({ id, result: 'ok', action, issue });
const answers = (answer: Partial<BarAnswer>) =>
  vi.mocked(api.interpretPhrase).mockResolvedValue({ id: 'p1', result: 'none', action: null, issue: null, ...answer });
const finds = (...titles: string[]) => vi.mocked(api.searchTasks).mockResolvedValue({
  query: '', count: titles.length,
  results: titles.map((title, i): SearchResult => ({ task: { id: `r${i}`, key: `WEB-${i + 10}`, title, type: 'bug', statusId: 'todo', createdAt: '', updatedAt: '' }, spaceId: 'web', spaceName: 'Web', column: 'todo' })),
});

const onClose = vi.fn();
const DOCUMENT = { artifact: { id: 'a1', name: 'login.md', createdBy: 'Iris', createdAt: '', producer: null }, spaceId: 'ops', spaceName: 'Ops' };
const field = () => screen.getByRole('combobox', { name: /search/i });
const askOption = () => screen.queryByRole('option', { name: /ask prism/i });

/** Open the bar with a phrase, on a server with a model unless said. */
async function type(phrase: string) {
  const view = render(<GlobalSearchModal open onClose={onClose} />);
  await act(async () => {});
  fireEvent.change(field(), { target: { value: phrase } });
  return view;
}
async function askFor(phrase: string) {
  const view = await type(phrase);
  await act(async () => { fireEvent.click(askOption()!); });
  return view;
}

const as = (role: User['role']) => useAuthStore.setState({ status: { needsSetup: false, user: { id: 'u1', name: 'Bea', role, active: true } as User }, people: [{ id: 'u1', name: 'Bea', role, active: true } as User] });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getCommandBar).mockResolvedValue({ model: true });
  vi.mocked(api.rejectSuggestion).mockResolvedValue({});
  vi.mocked(api.acceptSuggestion).mockResolvedValue({ id: 't1' } as never);
  finds();
  vi.mocked(api.searchArtifacts).mockResolvedValue({ results: [] });
  as('member');
  useAppStore.setState({ spaces: SPACES, activeSpaceId: 'web', filters: {}, view: 'board', detailTask: null, toast: null, showToast: vi.fn() });
});

describe('asking', () => {
  it('offers the model as an option, and typing alone never calls it', async () => {
    await type('move web-1 to done');
    expect(askOption()).toBeInTheDocument();
    await waitFor(() => expect(api.searchTasks).toHaveBeenCalled());
    expect(api.interpretPhrase).not.toHaveBeenCalled();
  });

  it('with no model, and for whoever can only look, there is only the search', async () => {
    vi.mocked(api.getCommandBar).mockResolvedValue({ model: false });
    const view = await type('move web-1 to done');
    expect(askOption()).toBeNull();
    expect(field()).toHaveAttribute('placeholder', 'Search issues and artifacts…');
    view.unmount();
    vi.mocked(api.getCommandBar).mockResolvedValue({ model: true });
    as('viewer');
    await type('move web-1 to done');
    expect(askOption()).toBeNull();
    fireEvent.keyDown(field(), { key: 'Enter', metaKey: true });
    expect(api.interpretPhrase).not.toHaveBeenCalled();
  });

  it('Enter opens the first result when the search finds something, and asks when it does not', async () => {
    finds('Login page');
    const view = await type('login');
    await screen.findByRole('option', { name: /login page/i });
    expect(screen.getByRole('option', { name: /login page/i })).toHaveAttribute('aria-selected', 'true');
    expect(api.interpretPhrase).not.toHaveBeenCalled();
    view.unmount();

    finds();
    suggests(MOVE);
    await type('move web-1 to done');
    // Before the search answers, Enter waits for it: what it does depends on the answer.
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(api.interpretPhrase).not.toHaveBeenCalled();
    await waitFor(() => expect(api.interpretPhrase).toHaveBeenCalledWith({ spaceId: 'web', text: 'move web-1 to done', taskId: undefined }, expect.anything()));
  });

  it('Enter pressed before the search answers opens what it then finds', async () => {
    useAppStore.setState({ loadBoard: vi.fn().mockResolvedValue(undefined), openDetailPanel: vi.fn() });
    finds('Login page', 'Login form');
    await type('login');
    fireEvent.keyDown(field(), { key: 'Enter' });
    await waitFor(() => expect(useAppStore.getState().openDetailPanel).toHaveBeenCalledWith(expect.objectContaining({ title: 'Login page' })));
    expect(api.interpretPhrase).not.toHaveBeenCalled();
  });

  it('⌘↵ asks at once, whatever the search finds', async () => {
    suggests(MOVE);
    await type('move web-1 to done');
    await act(async () => { fireEvent.keyDown(field(), { key: 'Enter', metaKey: true }); });
    expect(screen.getByRole('heading', { name: 'Move WEB-1 to Done' })).toBeInTheDocument();
  });

  it('with no space open, asks which one instead of picking it', async () => {
    useAppStore.setState({ activeSpaceId: 'gone' });
    suggests(MOVE);
    await askFor('move web-1 to done');
    expect(api.interpretPhrase).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Choose which space it is for.');
    await act(async () => { fireEvent.change(screen.getByLabelText('Which space is it for?'), { target: { value: 'ops' } }); });
    expect(vi.mocked(api.interpretPhrase).mock.lastCall![0].spaceId).toBe('ops');
  });
});

describe('a suggestion', () => {
  it('says what, on which issue and in which space, and does nothing until accepted', async () => {
    suggests(MOVE);
    await askFor('move web-1 to done');
    const form = screen.getByRole('form', { name: 'Move WEB-1 to Done' });
    expect(within(form).getByText('Fix the login')).toBeInTheDocument();
    expect(within(form).getByText('Done').closest('p')).toHaveTextContent('To do →to Done');
    expect(screen.getByLabelText('Space')).toHaveValue('web');
    expect(api.acceptSuggestion).not.toHaveBeenCalled();

    const button = within(form).getByRole('button', { name: 'Move issue' });
    expect(button).toHaveFocus();
    await act(async () => { fireEvent.click(button); fireEvent.click(button); });
    expect(api.acceptSuggestion).toHaveBeenCalledTimes(1);
    expect(api.acceptSuggestion).toHaveBeenCalledWith('p1', MOVE);
    expect(onClose).toHaveBeenCalled();
    expect(useAppStore.getState().showToast).toHaveBeenCalledWith('WEB-1 moved to Done');
    expect(api.rejectSuggestion).not.toHaveBeenCalled();
  });

  it('Enter held down, or pressed again before it can be read, does not accept it', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    suggests(MOVE);
    await askFor('move web-1 to done');
    const press = (repeat = false) => fireEvent.keyDown(screen.getByRole('button', { name: 'Move issue' }), { key: 'Enter', repeat });
    expect(press()).toBe(false);
    now.mockReturnValue(2000);
    expect(press(true)).toBe(false);
    expect(press()).toBe(true);
    now.mockRestore();
  });

  it.each<[string, BarAction, string]>([
    ['assigns', { tool: 'kanban_update_task', args: { spaceId: 'web', id: 't1', assigned: 'Bea' } }, 'Assign WEB-1 to Bea'],
    ['adds labels', { tool: 'kanban_update_task', args: { spaceId: 'web', id: 't1', labels: ['docs', 'mcp', 'ui'] } }, 'Add the labels mcp, ui to WEB-1'],
    ['removes a label', { tool: 'kanban_update_task', args: { spaceId: 'web', id: 't1', labels: [] } }, 'Remove the label docs from WEB-1'],
    ['swaps labels', { tool: 'kanban_update_task', args: { spaceId: 'web', id: 't1', labels: ['ui'] } }, 'Change the labels of WEB-1'],
    ['comments', { tool: 'kanban_add_comment', args: { spaceId: 'web', taskId: 't1', text: 'Done.', type: 'note' } }, 'Comment on WEB-1'],
  ])('%s in one sentence', async (_, action, sentence) => {
    suggests(action);
    await askFor('do it');
    expect(screen.getByRole('heading', { name: sentence })).toBeInTheDocument();
  });

  it('says so when there is nothing to change', async () => {
    suggests({ ...MOVE, args: { ...MOVE.args, to: 'todo' } } as BarAction);
    await askFor('move web-1 to to do');
    expect(screen.getByText('WEB-1 is already in To do.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(api.acceptSuggestion).not.toHaveBeenCalled();
  });

  it('a new issue can be corrected first; as suggested, it goes as it came', async () => {
    vi.mocked(api.acceptSuggestion).mockResolvedValue({ id: 'n1', key: 'WEB-2' } as never);
    suggests(CREATE, null);
    const view = await askFor('create a bug');
    expect(screen.getByLabelText('Title')).toHaveFocus();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Create issue' })); });
    expect(api.acceptSuggestion).toHaveBeenLastCalledWith('p1', CREATE);
    view.unmount();

    suggests(CREATE, null, 'p2');
    await askFor('create a bug');
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }));
    expect(screen.getByRole('alert')).toHaveTextContent('It needs a title.');
    expect(api.acceptSuggestion).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: ' The real one ' } });
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'high' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Create issue' })); });
    expect(api.acceptSuggestion).toHaveBeenLastCalledWith('p2', { tool: 'kanban_create_task', args: { spaceId: 'web', title: 'The real one', type: 'bug', priority: 'high' } });
    expect(useAppStore.getState().showToast).toHaveBeenLastCalledWith('WEB-2 created', 'success', expect.objectContaining({ label: 'Open' }));
  });

  it('cancelling, changing the phrase, the space or closing rejects it', async () => {
    suggests(MOVE);
    await askFor('move web-1 to done');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.rejectSuggestion).toHaveBeenLastCalledWith('p1');
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue('move web-1 to done');

    suggests(MOVE, ISSUE, 'p2');
    await act(async () => { fireEvent.click(askOption()!); });
    fireEvent.change(field(), { target: { value: 'move web-1' } });
    expect(screen.queryByRole('form')).toBeNull();
    expect(api.rejectSuggestion).toHaveBeenLastCalledWith('p2');

    suggests(MOVE, ISSUE, 'p3');
    await act(async () => { fireEvent.click(askOption()!); });
    await act(async () => { fireEvent.change(screen.getByLabelText('Space'), { target: { value: 'ops' } }); });
    expect(api.rejectSuggestion).toHaveBeenLastCalledWith('p3');
    expect(vi.mocked(api.interpretPhrase).mock.lastCall![0].spaceId).toBe('ops');
  });

  it('closing the bar rejects it too', async () => {
    suggests(MOVE);
    const { rerender } = await askFor('move web-1 to done');
    rerender(<GlobalSearchModal open={false} onClose={onClose} />);
    expect(api.rejectSuggestion).toHaveBeenCalledWith('p1');
  });

  it('when the issue has changed, it cannot be accepted: only asked again', async () => {
    suggests(MOVE);
    vi.mocked(api.acceptSuggestion).mockRejectedValue(new api.ApiError('stale', 409, 'PROPOSAL_STALE'));
    await askFor('move web-1 to done');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Move issue' })); });
    expect(screen.getByRole('alert')).toHaveTextContent('nothing was done');
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ask again' })); });
    // Nobody accepted it: it is left rejected.
    expect(api.rejectSuggestion).toHaveBeenCalledWith('p1');
    expect(api.interpretPhrase).toHaveBeenCalledTimes(2);
  });

  it('when Prism fails while doing it, it is not offered again: it may be done', async () => {
    suggests(MOVE);
    vi.mocked(api.acceptSuggestion).mockRejectedValue(new api.ApiError('x', 500, 'INTERNAL_ERROR'));
    await askFor('move web-1 to done');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Move issue' })); });
    expect(screen.getByRole('alert')).toHaveTextContent('Look at the issue');
    expect(screen.queryByRole('button', { name: 'Move issue' })).toBeNull();
  });

  it('a new issue nobody touched goes as it came, empty fields too', async () => {
    const empty = { ...CREATE, args: { ...CREATE.args, labels: [], description: '' } } as BarAction;
    suggests(empty, null);
    await askFor('create a bug');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Create issue' })); });
    expect(api.acceptSuggestion).toHaveBeenLastCalledWith('p1', empty);
  });

  it('when Prism cannot be reached, it can be accepted again', async () => {
    suggests(MOVE);
    vi.mocked(api.acceptSuggestion).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await askFor('move web-1 to done');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Move issue' })); });
    expect(screen.getByRole('alert')).toHaveTextContent('could not be reached');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Move issue' })); });
    expect(onClose).toHaveBeenCalled();
  });

  it('whoever closes the bar while it is being done still hears how it went', async () => {
    suggests(MOVE);
    let fail!: (err: unknown) => void;
    vi.mocked(api.acceptSuggestion).mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    const { rerender } = await askFor('move web-1 to done');
    fireEvent.click(screen.getByRole('button', { name: 'Move issue' }));
    rerender(<GlobalSearchModal open={false} onClose={onClose} />);
    expect(api.rejectSuggestion).not.toHaveBeenCalled();
    await act(async () => { fail(new api.ApiError('No.', 400, 'VALIDATION_ERROR')); });
    expect(useAppStore.getState().showToast).toHaveBeenCalledWith('No.', 'error');
  });
});

describe('a search', () => {
  it('shows what it finds, in the list of its space, with nothing to accept', async () => {
    suggests({ tool: 'kanban_find_issues', args: { spaceId: 'ops', status: ['todo'], assignee: ['Bea'], sort: 'due', dir: 'asc' } }, null);
    await askFor('what does Bea have to do');
    const { activeSpaceId, view, filters, listSort, showToast } = useAppStore.getState();
    expect({ activeSpaceId, view, filters, listSort }).toEqual({ activeSpaceId: 'ops', view: 'list', filters: { status: ['todo'], assignee: ['Bea'] }, listSort: { field: 'due', dir: 'asc' } });
    expect(showToast).toHaveBeenCalledWith('Status: To do · Assignee: Bea, in Ops', 'info');
    expect(onClose).toHaveBeenCalled();
    expect(api.acceptSuggestion).not.toHaveBeenCalled();
    expect(api.rejectSuggestion).not.toHaveBeenCalled();
  });

  it('in an order the list has no column for, is in the usual one', async () => {
    suggests({ tool: 'kanban_find_issues', args: { spaceId: 'ops', sort: 'estimate', dir: 'asc' } }, null);
    await askFor('the smallest first');
    expect(useAppStore.getState().listSort).toEqual(DEFAULT_SORT);
  });
});

describe('when there is nothing to accept', () => {
  it.each<[string, Partial<BarAnswer>, string]>([
    ['it was not understood', { result: 'none' }, 'I did not get that.'],
    ['the model answered nonsense', { result: 'invalid' }, 'I did not get that.'],
    ['something is missing', { result: 'clarify', question: 'Which issue?' }, 'Which issue?'],
    ['there is no such issue', { result: 'unresolved', problem: { kind: 'no_issue', said: 'WEB-9' } }, 'No issue in this space matches “WEB-9”.'],
    ['only the model named the issue', { result: 'unresolved', problem: { kind: 'no_issue', said: null } }, 'I do not know which issue you mean.'],
    ['there is no such person', { result: 'unresolved', problem: { kind: 'no_person', said: 'Marta' } }, 'Nobody here is called “Marta”.'],
    ['there is no such status', { result: 'unresolved', problem: { kind: 'no_status', said: 'blocked' } }, 'This space has no status “blocked”.'],
  ])('%s', async (_, answer, title) => {
    answers(answer);
    await askFor('do something');
    expect(screen.getByText(title)).toBeInTheDocument();
    // Said too, from a region that was already there.
    expect(screen.getByRole('status')).toHaveTextContent(title);
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('the question stays in sight while the phrase is completed, and Enter asks again', async () => {
    answers({ result: 'clarify', question: 'Which issue?' });
    await askFor('move it to done');
    fireEvent.change(field(), { target: { value: 'move it to done, web-1' } });
    expect(screen.getByText('Which issue?')).toBeInTheDocument();
    suggests(MOVE);
    await act(async () => { fireEvent.keyDown(field(), { key: 'Enter' }); });
    expect(screen.getByRole('heading', { name: 'Move WEB-1 to Done' })).toBeInTheDocument();
  });

  it('when several match, one is chosen and its suggestion comes next', async () => {
    answers({ result: 'unresolved', problem: { kind: 'many_issues', said: 'login', total: 12, issues: [{ id: 't1', key: 'WEB-1', title: 'Fix the login' }, { id: 't2', key: 'WEB-2', title: 'Login page' }] } });
    await askFor('move login to done');
    expect(screen.getByText('12 issues match “login”. Which one?')).toBeInTheDocument();
    suggests(MOVE);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Fix the login/ })); });
    expect(vi.mocked(api.interpretPhrase).mock.lastCall![0]).toEqual({ spaceId: 'web', text: 'move login to done', taskId: 't1' });
    expect(screen.getByRole('form')).toBeInTheDocument();
  });

  it('changing the phrase takes away the issues to choose from: they were for the other one', async () => {
    answers({ result: 'unresolved', problem: { kind: 'many_issues', said: 'login', total: 2, issues: [{ id: 't1', key: 'WEB-1', title: 'Fix the login' }] } });
    await askFor('move login to done');
    fireEvent.change(field(), { target: { value: 'move the header to done' } });
    expect(screen.queryByRole('button', { name: /Fix the login/ })).toBeNull();
  });

  it.each([
    [new api.ApiError('x', 504, 'COMMAND_BAR_MODEL_TIMEOUT'), 'The model is taking too long.'],
    [new api.ApiError('x', 502, 'COMMAND_BAR_MODEL_ERROR'), 'The model is not answering.'],
    [new TypeError('Failed to fetch'), 'Prism could not be reached.'],
  ])('says why the model could not be asked, and tries again', async (err, message) => {
    vi.mocked(api.interpretPhrase).mockRejectedValue(err);
    await askFor('move web-1 to done');
    expect(screen.getByText(message)).toBeInTheDocument();
    suggests(MOVE);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    expect(screen.getByRole('form')).toBeInTheDocument();
  });

  it('while it thinks, it says so, and changing the phrase stops waiting', async () => {
    vi.mocked(api.interpretPhrase).mockReturnValue(new Promise(() => {}));
    await askFor('move web-1 to done');
    expect(screen.getByText('Prism is thinking…', { selector: '[role=status]' })).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: 'login' } });
    expect(vi.mocked(api.interpretPhrase).mock.lastCall![1]!.aborted).toBe(true);
    expect(screen.queryByText('Thinking…')).toBeNull();
  });
});

describe('documents', () => {
  it('opens with what was looked for in one space, and the next time with nothing', async () => {
    vi.mocked(api.searchArtifacts).mockResolvedValue({ results: [DOCUMENT] });
    useAppStore.getState().searchEverySpace('login');
    const view = render(<GlobalSearchModal open onClose={onClose} />);
    expect(field()).toHaveValue('login');
    await waitFor(() => expect(screen.getAllByRole('option').at(-1)).toHaveTextContent('login.md'));
    expect(api.searchArtifacts).toHaveBeenCalledWith('login', expect.any(Number), expect.any(AbortSignal));
    view.rerender(<GlobalSearchModal open={false} onClose={onClose} />);
    useAppStore.getState().openGlobalSearch();
    view.rerender(<GlobalSearchModal open onClose={onClose} />);
    expect(field()).toHaveValue('');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('does not open with what it found before closing', async () => {
    vi.mocked(api.searchArtifacts).mockResolvedValue({ results: [DOCUMENT] });
    const view = await type('login');
    await waitFor(() => expect(screen.getAllByRole('option').at(-1)).toHaveTextContent('login.md'));
    vi.useFakeTimers();
    view.rerender(<GlobalSearchModal open={false} onClose={onClose} />);
    act(() => { vi.runAllTimers(); });
    vi.useRealTimers();
    useAppStore.getState().searchEverySpace('invoice');
    view.rerender(<GlobalSearchModal open onClose={onClose} />);
    expect(screen.getByRole('listbox')).not.toHaveTextContent('login.md');
  });

  it('an order that no document has in its words still goes to Prism with Enter', async () => {
    await type('move WEB-1 to done');
    await waitFor(() => expect(api.searchArtifacts).toHaveBeenCalled());
    await act(async () => {});
    expect(askOption()).toHaveAttribute('aria-selected', 'true');
  });

  it('after a search that failed, does not say that there is nothing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.searchTasks).mockRejectedValueOnce(new Error('Down'));
    await type('login');
    expect(await screen.findByRole('alert')).toHaveTextContent('Down');
    vi.mocked(api.searchTasks).mockReturnValueOnce(new Promise(() => {}));
    fireEvent.change(field(), { target: { value: 'logins' } });
    await waitFor(() => expect(api.searchTasks).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/No matches/)).not.toBeInTheDocument();
  });
});
