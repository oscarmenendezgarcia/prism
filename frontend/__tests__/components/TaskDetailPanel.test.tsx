/**
 * Unit tests for TaskDetailPanel component.
 * T-006: covers open/close lifecycle, all four field save paths,
 * disabled state during isMutating,
 * keyboard accessibility (Escape), and focus management.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { TaskDetailPanel } from '../../src/components/board/TaskDetailPanel';
import { DeleteTaskDialog } from '../../src/components/modals/DeleteTaskDialog';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import type { Task } from '../../src/types';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('../../src/api/client', () => ({
  listArtifacts:      vi.fn().mockResolvedValue({ data: { artifacts: [], used: 0, quota: 1 }, etag: null }),
  uploadArtifact:     vi.fn(),
  getArtifactText:    vi.fn().mockResolvedValue({ text: '', truncated: false }),
  artifactContentUrl: vi.fn((spaceId: string, id: string) => `/api/v1/spaces/${spaceId}/artifacts/${id}/content`),
  getUsers:          vi.fn().mockResolvedValue([]),
  getSpaces:         vi.fn(),
  getTasks:          vi.fn(),
  getBoard:          vi.fn().mockResolvedValue(null),
  getTaskForPanel:   vi.fn().mockResolvedValue(null),
  getChildren:       vi.fn().mockResolvedValue({ tasks: [], done: 0, total: 0 }),
  getTasksByIds:     vi.fn().mockResolvedValue({ tasks: [], total: 0 }),
  apiFetch:          vi.fn(),
  createTask:        vi.fn(),
  moveTask:          vi.fn(),
  deleteTask:        vi.fn(),
  createSpace:       vi.fn(),
  renameSpace:       vi.fn(),
  deleteSpace:       vi.fn(),
  getAttachmentContent: vi.fn(),
  updateTask:        vi.fn(),
  getTaskHistory:    vi.fn().mockResolvedValue({ history: [] }),
  getAgents:         vi.fn(),
  generatePrompt:    vi.fn(),
  getSettings:       vi.fn().mockResolvedValue({}),
  saveSettings:      vi.fn(),
  createAgentRun:    vi.fn().mockResolvedValue({ id: 'run_mock' }),
  updateAgentRun:    vi.fn().mockResolvedValue({ id: 'run_mock', status: 'completed' }),
  getAgentRuns:      vi.fn().mockResolvedValue({ runs: [], total: 0 }),
  startRun:          vi.fn(),
  getBackendRun:     vi.fn(),
  deleteRun:         vi.fn(),
}));

// ---------------------------------------------------------------------------
// Width
// ---------------------------------------------------------------------------

/** The panel renders one tree or the other by width, and jsdom is narrow unless a test says otherwise. */
function stubWidth(wide: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: wide, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

afterEach(() => stubWidth(false));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const BOARD_EPIC = { id: 'epic-1', key: 'WEB-1', title: 'Checkout', statusId: 'todo', category: 'todo', done: 0, total: 0 };

const STATUSES = [
  { id: 'todo', name: 'Todo', category: 'todo' as const },
  { id: 'doing', name: 'In Progress', category: 'in-progress' as const },
  { id: 'done', name: 'Done', category: 'done' as const },
];

const TASK: Task = {
  id: 'task-abc-1234567',
  key: 'WEB-7',
  statusId: 'todo',
  category: 'todo',
  title: 'Build auth flow',
  type: 'feature',
  description: 'Implement JWT-based authentication',
  assigned: 'developer-agent',
  createdAt: '2026-03-09T14:32:00.000Z',
  updatedAt: '2026-03-24T12:00:00.000Z',
};

const TASK_WITH_ATTACHMENTS: Task = {
  ...TASK,
  id: 'task-attach-789',
  attachments: [
    { name: 'ADR-1.md',    type: 'text' },
    { name: 'diagram.png', type: 'file' },
    { name: 'notes.txt',   type: 'text' },
  ],
};


const descriptionView = () => screen.queryByTestId('detail-description-view');
/** The description's textarea: a description with text shows as Markdown until Edit is pressed. */
function editDescription() {
  const edit = screen.queryByTestId('edit-description');
  if (edit) fireEvent.click(edit);
  return screen.getByLabelText(/^description$/i, { selector: 'textarea' }) as HTMLTextAreaElement;
}
/** A click on the rendered description waits 250 ms to be sure it is not a double click. */
const clickTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
const settleClick = () => act(() => { vi.advanceTimersByTime(300); });

function resetStore(overrides: Partial<ReturnType<typeof useAppStore.getState>> = {}) {
  useAuthStore.setState({ status: null });
  useAppStore.setState({
    detailTask: null,
    detailLoaded: true,
    epics: [],
    isMutating: false,
    mutatingTaskIds: new Set<string>(),
    tasks: { todo: [TASK, TASK_WITH_ATTACHMENTS], doing: [], done: [] },
    activeSpaceId: 'space-1',
    spaces: [{ id: 'space-1', name: 'Space', statuses: STATUSES, createdAt: '', updatedAt: '' }],
    ...overrides,
  } as any);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/** What is offered under the description. */
const offered = () => within(screen.getByRole('group', { name: 'Add to this issue' })).getAllByRole('button').map((button) => button.getAttribute('aria-label')!.replace('Add: ', ''));
const addButton = (what: string) => screen.getByRole('button', { name: `Add: ${what}` });
const add = (what: string) => fireEvent.click(addButton(what));
const more = (what: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'More for WEB-7' }));
  fireEvent.click(screen.getByRole('menuitem', { name: what }));
};

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState());
  resetStore();
  vi.clearAllMocks();
  // jsdom says the document has no focus while a field blurs; a browser says whether the window has it.
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

describe('TaskDetailPanel — on a phone', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  // jsdom lays nothing out: the pixels are measured in WebKit, with the browser's bars.
  it('is a part of what is in sight: between the bars, and above the keyboard', () => {
    const viewport = Object.assign(new EventTarget(), { height: 772, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);

    const card = screen.getByRole('dialog', { name: /issue detail/i }).parentElement!;
    const frame = card.parentElement!;
    expect(card).toHaveClass('h-[90%]');
    expect(frame).toHaveClass('fixed', 'top-in-sight', 'h-[var(--visible-height,100%)]');
    expect(frame.style.getPropertyValue('--visible-height')).toBe('772px');

    Object.assign(viewport, { height: 436, offsetTop: 120 });
    act(() => { viewport.dispatchEvent(new Event('resize')); });
    expect(frame.style.getPropertyValue('--visible-height')).toBe('436px');
    expect(frame.style.getPropertyValue('--visible-top')).toBe('120px');
  });
});

describe('TaskDetailPanel — render state', () => {
  it('renders null when detailTask is null', () => {
    const { container } = render(<TaskDetailPanel />);
    expect(container.firstChild).toBeNull();
  });

  it('renders panel when detailTask is set', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('pre-populates title input with task title', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByLabelText(/title/i)).toHaveValue(TASK.title);
  });

  it('pre-populates assigned input with task assigned', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByLabelText(/assignee/i)).toHaveValue(TASK.assigned);
  });

  it('pre-populates the description with the task description', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    expect(descriptionView()).toHaveTextContent(TASK.description!);
    expect(editDescription()).toHaveValue(TASK.description);
  });

  it('shows the issue key in the header', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByTestId('detail-key')).toHaveTextContent('WEB-7');
  });

  it('shows no key buttons on an issue without a key', () => {
    useAppStore.setState({ detailTask: { ...TASK, key: undefined }, tasks: {} } as any);
    render(<TaskDetailPanel />);
    expect(screen.queryByTestId('detail-key')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /copy link/i })).not.toBeInTheDocument();
  });

  it('shows what the whole issue says over the copy it opened with', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValueOnce({
      data: { ...TASK, statusId: 'doing', category: 'in-progress', priority: 'high' },
      etag: '"v1"',
    });
    render(<TaskDetailPanel />);
    act(() => useAppStore.getState().openDetailPanel(TASK));
    await waitFor(() => expect(screen.getByLabelText(/^status$/i)).toHaveValue('doing'));
    expect(screen.getByLabelText(/^priority$/i)).toHaveValue('high');
  });

  it('follows the issue while it is open, when the board finds out it changed', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValue({ data: TASK, etag: '"v1"' });
    render(<TaskDetailPanel />);
    act(() => useAppStore.getState().openDetailPanel(TASK));
    await waitFor(() => expect(useAppStore.getState().detailLoaded).toBe(true));
    vi.mocked(api.getTaskForPanel).mockResolvedValue({ data: { ...TASK, priority: 'urgent' }, etag: '"v2"' });
    await act(async () => { await useAppStore.getState().refreshDetail(); });
    expect(screen.getByLabelText(/^priority$/i)).toHaveValue('urgent');
  });

  it('follows the epics of the space, none of which need be loaded', () => {
    useAppStore.setState({
      tasks: { todo: [TASK] },
      epics: [{ id: 'far', key: 'WEB-9', title: 'A long way down', statusId: 'done', category: 'done', done: 0, total: 0 }],
    } as any);
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    expect(Array.from(screen.getByLabelText(/^epic$/i).querySelectorAll('option')).map((o) => o.textContent)).toEqual(['None', 'A long way down']);
  });

  it('shows a relative timestamp in the header with created/updated in the tooltip', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    // Timestamp is rendered as a <time> element in the header.
    const timeEl = document.querySelector('time');
    expect(timeEl).not.toBeNull();
    // Tooltip contains the absolute created date.
    expect(timeEl!.getAttribute('title')).toMatch(/created/i);
  });
});

describe('TaskDetailPanel — close actions', () => {
  it('calls closeDetailPanel when close button is clicked', () => {
    const closeDetailPanel = vi.fn();
    useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
    render(<TaskDetailPanel />);

    fireEvent.click(screen.getByRole('button', { name: /close issue detail/i }));
    expect(closeDetailPanel).toHaveBeenCalled();
  });

  it('calls closeDetailPanel when backdrop is clicked', () => {
    const closeDetailPanel = vi.fn();
    useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
    render(<TaskDetailPanel />);

    // The backdrop is the first child of the portal — aria-hidden div
    const backdrop = document.body.querySelector('[aria-hidden="true"]') as HTMLElement;
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(closeDetailPanel).toHaveBeenCalled();
  });

  it('calls closeDetailPanel when Escape key is pressed', () => {
    const closeDetailPanel = vi.fn();
    useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
    render(<TaskDetailPanel />);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closeDetailPanel).toHaveBeenCalled();
  });
});

describe('TaskDetailPanel — auto-save on blur: title', () => {
  it('calls store.updateTask with { title } when title input is blurred with a changed value', () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    useAppStore.setState({ detailTask: TASK, updateTask } as any);
    render(<TaskDetailPanel />);

    const titleInput = screen.getByLabelText(/title/i);
    fireEvent.change(titleInput, { target: { value: 'New Title' } });
    fireEvent.blur(titleInput);

    expect(updateTask).toHaveBeenCalledWith(TASK.id, expect.objectContaining({ title: 'New Title' }));
  });

  it('does NOT call updateTask when title blur has no change', () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    useAppStore.setState({ detailTask: TASK, updateTask } as any);
    render(<TaskDetailPanel />);

    const titleInput = screen.getByLabelText(/title/i);
    fireEvent.focus(titleInput);
    fireEvent.blur(titleInput);

    expect(updateTask).not.toHaveBeenCalled();
  });

  it('reverts title input to saved value when user clears it and blurs', () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    useAppStore.setState({ detailTask: TASK, updateTask } as any);
    render(<TaskDetailPanel />);

    const titleInput = screen.getByLabelText(/title/i);
    fireEvent.change(titleInput, { target: { value: '' } });
    fireEvent.blur(titleInput);

    expect(updateTask).not.toHaveBeenCalled();
    expect(titleInput).toHaveValue(TASK.title);
  });
});

describe('TaskDetailPanel — auto-save on blur: assigned', () => {
  it('calls store.updateTask with { assigned } as soon as another assignee is chosen', () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    useAppStore.setState({ detailTask: TASK, updateTask } as any);
    useAuthStore.setState({ people: [{ id: 'b', name: 'Bea Ruiz', email: '', role: 'member', active: true }], loadPeople: vi.fn() } as any);
    render(<TaskDetailPanel />);

    fireEvent.change(screen.getByLabelText(/assignee/i), { target: { value: 'Bea Ruiz' } });

    expect(updateTask).toHaveBeenCalledWith(TASK.id, { assigned: 'Bea Ruiz' });
  });

  it('sends empty string for assigned when user clears the field', () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    useAppStore.setState({ detailTask: TASK, updateTask } as any);
    render(<TaskDetailPanel />);

    const assignedInput = screen.getByLabelText(/assignee/i);
    fireEvent.change(assignedInput, { target: { value: '' } });
    fireEvent.blur(assignedInput);

    expect(updateTask).toHaveBeenCalledWith(TASK.id, { assigned: '' });
  });
});

describe('TaskDetailPanel — auto-save on change: type', () => {
  it('calls store.updateTask with { type } immediately when another type is chosen', () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    useAppStore.setState({ detailTask: TASK, updateTask } as any);
    render(<TaskDetailPanel />);

    // Task starts as 'feature', choose 'bug' to change it
    fireEvent.change(screen.getByLabelText(/^type$/i), { target: { value: 'bug' } });

    expect(updateTask).toHaveBeenCalledWith(TASK.id, { type: 'bug' });
  });
});

describe('TaskDetailPanel — status', () => {
  it('offers the statuses of the space and shows the current one', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    const select = screen.getByLabelText(/^status$/i);
    expect(select).toHaveValue('todo');
    expect(Array.from(select.querySelectorAll('option')).map((o) => o.textContent)).toEqual(['Todo', 'In Progress', 'Done']);
  });

  it('moves the issue when another is chosen', () => {
    const moveTask = vi.fn().mockResolvedValue(undefined);
    useAppStore.setState({ detailTask: TASK, moveTask } as any);
    render(<TaskDetailPanel />);
    fireEvent.change(screen.getByLabelText(/^status$/i), { target: { value: 'doing' } });
    expect(moveTask).toHaveBeenCalledWith(TASK.id, 'doing');
  });
});

describe('TaskDetailPanel — issue fields', () => {
  function open(detail: Task = TASK, tasks: Record<string, Task[]> = { todo: [detail] }) {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    const openDetailPanel = vi.fn();
    useAppStore.setState({ detailTask: detail, tasks, updateTask, openDetailPanel } as any);
    render(<TaskDetailPanel />);
    return { updateTask, openDetailPanel };
  }

  const EPIC: Task = { ...TASK, id: 'epic-1', key: 'WEB-1', title: 'Checkout', type: 'epic' };

  it('saves the priority, showing medium when it has none', () => {
    const { updateTask } = open();
    const select = screen.getByLabelText(/^priority$/i);
    expect(select).toHaveValue('medium');
    fireEvent.change(select, { target: { value: 'urgent' } });
    expect(updateTask).toHaveBeenCalledWith(TASK.id, { priority: 'urgent' });
  });

  it('puts the issue in an epic and takes it out', () => {
    const inEpic = { ...TASK, parentId: 'epic-1', parentKey: null };
    useAppStore.setState({ epics: [BOARD_EPIC] } as any);
    const { updateTask } = open(inEpic, { todo: [inEpic] });
    const select = screen.getByLabelText(/^epic$/i);
    expect(select).toHaveValue('epic-1');
    fireEvent.change(select, { target: { value: '' } });
    expect(updateTask).toHaveBeenCalledWith(TASK.id, { parentId: null });
  });

  it('offers the epics of the space, none other', () => {
    useAppStore.setState({ epics: [BOARD_EPIC] } as any);
    const { updateTask } = open(TASK, { todo: [TASK] });
    const select = screen.getByLabelText(/^epic$/i);
    expect(Array.from(select.querySelectorAll('option')).map((o) => o.textContent)).toEqual(['None', 'Checkout']);
    fireEvent.change(select, { target: { value: 'epic-1' } });
    expect(updateTask).toHaveBeenCalledWith(TASK.id, { parentId: 'epic-1' });
  });

  it('has its epic in sight where there is none, and says so to whoever opens it', () => {
    open(TASK, { todo: [TASK] });
    expect(screen.getByLabelText(/^epic$/i)).toHaveValue('');
    expect(screen.getByRole('option', { name: 'This space has no epics yet' })).toBeDisabled();
  });

  it('shows the parent of a sub-task instead of an epic, which opens it, and lets it go', () => {
    const sub: Task = { ...TASK, id: 's1', key: 'WEB-3', parentId: 'p1', parent: { id: 'p1', key: 'WEB-2', title: 'Parent issue', type: 'feature' } };
    const { updateTask, openDetailPanel } = open(sub, { todo: [sub] });
    expect(screen.queryByLabelText(/^epic$/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('parent-link')).toHaveTextContent('WEB-2Parent issue');
    fireEvent.click(screen.getByTestId('parent-link'));
    expect(openDetailPanel).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', key: 'WEB-2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Make it an issue of its own' }));
    expect(updateTask).toHaveBeenCalledWith('s1', { parentId: null });
  });

  it('has no epic on an epic, and does have its issues', () => {
    useAppStore.setState({ epics: [BOARD_EPIC] } as any);
    open(EPIC, { todo: [EPIC] });
    expect(screen.queryByLabelText(/^epic$/i)).not.toBeInTheDocument();
    expect(offered()).toEqual(['Issue', 'Result', 'Source document']);
    add('Issue');
    expect(screen.getByTestId('child-issues')).toHaveTextContent('Issues in this epic');
  });

  it('saves labels', () => {
    const { updateTask } = open({ ...TASK, labels: ['ui'] }, { todo: [{ ...TASK, labels: ['ui'] }] });
    const input = screen.getByRole('textbox', { name: 'Add a label' });
    fireEvent.change(input, { target: { value: 'api' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(updateTask).toHaveBeenCalledWith(TASK.id, { labels: ['ui', 'api'] });
    fireEvent.click(screen.getByRole('button', { name: 'Remove label ui' }));
    expect(updateTask).toHaveBeenCalledWith(TASK.id, { labels: [] });
  });

  it('saves the due date and clears it with null', () => {
    const dated = { ...TASK, dueDate: '2030-01-02' };
    const { updateTask } = open(dated, { todo: [dated] });
    const input = screen.getByLabelText(/due date/i);
    expect(input).toHaveValue('2030-01-02');
    // Typing can make a valid date at each digit, such as year 0002: nothing saves until leaving.
    fireEvent.change(input, { target: { value: '0002-03-11' } });
    fireEvent.change(input, { target: { value: '2030-02-03' } });
    expect(updateTask).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(updateTask).toHaveBeenCalledWith(TASK.id, { dueDate: '2030-02-03' });
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(updateTask).toHaveBeenCalledWith(TASK.id, { dueDate: null });
  });

  it('closes, saying so, when the issue is deleted elsewhere', async () => {
    open(TASK, { todo: [TASK] });
    vi.mocked(api.getTaskForPanel).mockRejectedValueOnce(Object.assign(new Error('Gone'), { code: 'TASK_NOT_FOUND' }));
    await act(async () => { await useAppStore.getState().refreshDetail(); });
    expect(useAppStore.getState().detailTask).toBeNull();
    expect(useAppStore.getState().toast?.message).toContain('deleted');
  });

  it('stays open when its card is simply not among those loaded', () => {
    open(TASK, { todo: [TASK] });
    act(() => { useAppStore.setState({ tasks: { todo: [] } } as any); });
    expect(useAppStore.getState().detailTask?.id).toBe(TASK.id);
  });

  it('Escape saves the field being edited as it closes', () => {
    const { updateTask } = open(TASK, { todo: [TASK] });
    const input = screen.getByLabelText(/issue title/i) as HTMLTextAreaElement;
    input.focus();
    fireEvent.change(input, { target: { value: 'Someone new' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(updateTask).toHaveBeenCalledWith(TASK.id, expect.objectContaining({ title: 'Someone new' }));
  });

  it('Escape leaves the panel alone when another dialog is on top', () => {
    open(TASK, { todo: [TASK] });
    const other = document.createElement('div');
    other.setAttribute('aria-modal', 'true');
    document.body.appendChild(other);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    other.remove();
    expect(useAppStore.getState().detailTask).not.toBeNull();
  });

  it('measures the description again each time it is opened', () => {
    const long = { ...TASK, description: 'line\n'.repeat(20) };
    Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', { configurable: true, value: 400 });
    open(long, { todo: [long] });
    expect(editDescription()).toHaveStyle({ height: '400px' });
    act(() => useAppStore.setState({ detailTask: null }));
    act(() => useAppStore.setState({ detailTask: long }));
    expect(editDescription()).toHaveStyle({ height: '400px' });
    delete (HTMLTextAreaElement.prototype as unknown as Record<string, unknown>).scrollHeight;
  });

  it('says None while there is no due date, as the other empty fields', () => {
    open({ ...TASK, dueDate: null });
    const due = screen.getByLabelText('Due date');
    const field = due.parentElement!;
    expect(field).toHaveTextContent('None');
    expect(field).toHaveClass('relative'); // None is absolute: without this it stays behind when the card scrolls
    fireEvent.change(due, { target: { value: '2030-01-02' } });
    expect(field).not.toHaveTextContent('None');
    expect(due).not.toHaveClass('not-focus:text-transparent');
  });

  it('says when it is overdue', () => {
    const late = { ...TASK, dueDate: '2020-01-02' };
    open(late, { todo: [late] });
    expect(screen.getByLabelText(/Due date \(overdue\)/)).toHaveClass('text-error');
    expect(screen.getByLabelText(/Due date \(overdue\)/)).not.toHaveClass('text-text-primary');
  });

  it('does not say overdue when it is done', () => {
    const late = { ...TASK, dueDate: '2020-01-02', category: 'done' as const };
    open(late, { done: [late] });
    expect(screen.queryByText(/overdue/)).not.toBeInTheDocument();
  });
});

describe('TaskDetailPanel — comments and history', () => {
  it('shows the comments first, and the history of the issue on its tab', async () => {
    vi.mocked(api.getTaskHistory).mockResolvedValue({
      history: [{ id: 1, actor: 'user', field: 'created', oldValue: null, newValue: null, createdAt: '2026-01-01T00:00:00.000Z' }],
    });
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByTestId('comments-panel')).toBeInTheDocument();
    expect(api.getTaskHistory).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('activity-tab-history'));

    expect(await screen.findByTestId('history-entry')).toHaveTextContent('user created it');
    expect(api.getTaskHistory).toHaveBeenCalledWith('space-1', TASK.id);
    expect(screen.queryByTestId('comments-panel')).not.toBeInTheDocument();
  });

  it('reloads the history when the issue changes on the board', async () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    fireEvent.click(screen.getByTestId('activity-tab-history'));
    await waitFor(() => expect(api.getTaskHistory).toHaveBeenCalledTimes(1));
    act(() => {
      useAppStore.setState({ detailTask: { ...TASK, statusId: 'doing', updatedAt: '2026-04-01T00:00:00.000Z' } } as any);
    });
    await waitFor(() => expect(api.getTaskHistory).toHaveBeenCalledTimes(2));
  });

  // Fails today: the panel's Escape listener on document (capture) runs first, stops the
  // event and closes the panel, so the field never sees it.
  it('cancels adding a sub-task on Escape without closing the panel', () => {
    const closeDetailPanel = vi.fn();
    useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
    render(<TaskDetailPanel />);
    add('Sub-task');
    const input = screen.getByRole('textbox', { name: 'New sub-task title' });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('textbox', { name: 'New sub-task title' })).not.toBeInTheDocument();
    expect(closeDetailPanel).not.toHaveBeenCalled();
  });
});

describe('TaskDetailPanel — save on blur: description', () => {
  it('does not save a description nobody changed, which could undo an agent\'s edit', () => {
    const updateTask = vi.fn();
    useAppStore.setState({ detailTask: TASK, updateTask } as any);
    render(<TaskDetailPanel />);
    fireEvent.blur(editDescription());
    expect(updateTask).not.toHaveBeenCalled();
  });

  it('calls store.updateTask with { description } when the description is blurred with a changed value', async () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    useAppStore.setState({ detailTask: TASK, updateTask } as any);
    render(<TaskDetailPanel />);

    const textarea = editDescription();
    // Use fireEvent directly to avoid cross-test focus contamination with userEvent.
    fireEvent.change(textarea, { target: { value: 'Updated description text' } });
    fireEvent.blur(textarea);

    await waitFor(() => {
      expect(updateTask).toHaveBeenCalledWith(TASK.id, expect.objectContaining({ description: 'Updated description text' }));
    });
  });
});

describe('TaskDetailPanel — description as Markdown', () => {
  const MARKDOWN = '## Plan\n\nShip **auth** with [docs](https://example.com/docs).\n\n- one\n- two';
  const show = (description: string, extra: Record<string, unknown> = {}) => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    const task = { ...TASK, description };
    useAppStore.setState({ detailTask: task, updateTask, ...extra } as any);
    render(<TaskDetailPanel />);
    return { updateTask };
  };
  afterEach(() => {
    useAuthStore.setState({ status: null } as any);
    vi.useRealTimers();
  });

  it('renders the description as Markdown, not as raw text in a field', () => {
    show(MARKDOWN);
    const view = descriptionView()!;
    expect(view).toBeInTheDocument();
    expect(document.getElementById('detail-description')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Plan' })).toBeInTheDocument();
    expect(view.querySelector('strong')).toHaveTextContent('auth');
    expect(view.querySelectorAll('li')).toHaveLength(2);
    expect(view).not.toHaveTextContent('**');
  });

  it('clicking the text starts editing the source, and leaving saves it and renders it again', async () => {
    clickTimers();
    const { updateTask } = show(MARKDOWN);
    fireEvent.click(screen.getByRole('heading', { name: 'Plan' }), { detail: 1 });
    act(() => { vi.advanceTimersByTime(200); });
    expect(document.getElementById('detail-description')).toBeNull();
    settleClick();
    vi.useRealTimers();
    const textarea = screen.getByLabelText(/^description$/i, { selector: 'textarea' }) as HTMLTextAreaElement;
    expect(textarea).toHaveValue(MARKDOWN);
    expect(textarea).toHaveFocus();
    expect(textarea.selectionStart).toBe(MARKDOWN.length);
    fireEvent.change(textarea, { target: { value: '# Changed' } });
    fireEvent.blur(textarea);
    expect(screen.getByRole('heading', { name: 'Changed' })).toBeInTheDocument();
    expect(document.getElementById('detail-description')).toBeNull();
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(TASK.id, expect.objectContaining({ description: '# Changed' })));
  });

  it('the Edit button starts editing', () => {
    show(MARKDOWN);
    fireEvent.click(screen.getByRole('button', { name: 'Edit description' }));
    expect(screen.getByLabelText(/^description$/i, { selector: 'textarea' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Edit description' })).not.toBeInTheDocument();
  });

  it('is reachable by keyboard: Enter on the text starts editing, Enter on a link inside does not', () => {
    show(MARKDOWN);
    const view = descriptionView()!;
    expect(view).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(screen.getByRole('link', { name: 'docs' }), { key: 'Enter' });
    expect(descriptionView()).toBeInTheDocument();
    fireEvent.keyDown(view, { key: 'Enter' });
    expect(screen.getByLabelText(/^description$/i, { selector: 'textarea' })).toHaveFocus();
  });

  it('clicking a link follows it instead of starting an edit', () => {
    clickTimers();
    show(MARKDOWN);
    fireEvent.click(screen.getByRole('link', { name: 'docs' }), { detail: 1 });
    settleClick();
    expect(descriptionView()).toBeInTheDocument();
    expect(document.getElementById('detail-description')).toBeNull();
  });

  it('double- or triple-clicking to select words does not start an edit', () => {
    clickTimers();
    show(MARKDOWN);
    fireEvent.click(descriptionView()!, { detail: 1 });
    act(() => { vi.advanceTimersByTime(150); });
    fireEvent.click(descriptionView()!, { detail: 2 });
    fireEvent.click(descriptionView()!, { detail: 3 });
    settleClick();
    expect(document.getElementById('detail-description')).toBeNull();
  });

  it('a click waiting to become an edit is dropped when the panel goes', () => {
    clickTimers();
    useAppStore.setState({ detailTask: { ...TASK, description: MARKDOWN } } as any);
    const { unmount } = render(<TaskDetailPanel />);
    fireEvent.click(descriptionView()!, { detail: 1 });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a click that leaves text selected does not start an edit', async () => {
    show(MARKDOWN);
    // Focus moving to the panel as it opens would clear the selection.
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
    clickTimers();
    const view = descriptionView()!;
    fireEvent.click(view, { detail: 1 });
    window.getSelection()!.selectAllChildren(view);
    settleClick();
    expect(document.getElementById('detail-description')).toBeNull();
    window.getSelection()!.removeAllRanges();
  });

  it('Escape leaves the edit, saving it, and keeps the panel open', async () => {
    const closeDetailPanel = vi.fn();
    const { updateTask } = show(MARKDOWN, { closeDetailPanel });
    const textarea = editDescription();
    fireEvent.change(textarea, { target: { value: 'Short' } });
    fireEvent.keyDown(textarea, { key: 'Escape' });
    expect(descriptionView()).toHaveTextContent('Short');
    expect(closeDetailPanel).not.toHaveBeenCalled();
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(TASK.id, expect.objectContaining({ description: 'Short' })));
    await waitFor(() => expect(descriptionView()).toHaveFocus());
  });

  it('switching to another window saves the edit but stays in it', async () => {
    const { updateTask } = show(MARKDOWN);
    const textarea = editDescription();
    fireEvent.change(textarea, { target: { value: 'Half written' } });
    vi.mocked(document.hasFocus).mockReturnValue(false);
    fireEvent.blur(textarea);
    expect(screen.getByLabelText(/^description$/i, { selector: 'textarea' })).toHaveValue('Half written');
    expect(descriptionView()).toBeNull();
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(TASK.id, expect.objectContaining({ description: 'Half written' })));
  });

  it('an empty description is the field with its placeholder', () => {
    show('');
    expect(descriptionView()).toBeNull();
    expect(screen.getByLabelText(/^description$/i, { selector: 'textarea' })).toHaveAttribute('placeholder', 'Add a description…');
  });

  it('a viewer reads it rendered, with no way into editing', () => {
    clickTimers();
    useAuthStore.setState({ status: { user: { role: 'viewer' } } } as any);
    show(MARKDOWN);
    const view = descriptionView()!;
    expect(view).not.toHaveAttribute('tabindex');
    expect(screen.queryByRole('button', { name: 'Edit description' })).not.toBeInTheDocument();
    fireEvent.click(view, { detail: 1 });
    fireEvent.keyDown(view, { key: 'Enter' });
    settleClick();
    expect(document.getElementById('detail-description')).toBeNull();
  });

  it('Escape in a read-only empty description closes the panel, as before', () => {
    useAuthStore.setState({ status: { user: { role: 'viewer' } } } as any);
    const closeDetailPanel = vi.fn();
    show('', { closeDetailPanel });
    const textarea = screen.getByLabelText(/^description$/i, { selector: 'textarea' });
    expect(textarea).toHaveAttribute('readonly');
    expect(textarea).not.toHaveAttribute('data-escape-local');
    textarea.focus();
    fireEvent.keyDown(textarea, { key: 'Escape' });
    expect(closeDetailPanel).toHaveBeenCalled();
  });

  it('shows an image as a link to it, so opening the issue requests nothing', () => {
    show('![x](https://evil.test/p.png)');
    const view = descriptionView()!;
    expect(view.querySelector('img')).toBeNull();
    expect(screen.getByRole('link', { name: 'x' })).toHaveAttribute('href', 'https://evil.test/p.png');
  });

  it('renders untrusted text safely: no raw HTML, no script links, links open in a new tab without access back', () => {
    show([
      '<script>window.__pwned = true</script>',
      '<img src="x" onerror="window.__pwned = true">',
      '<a href="https://evil.example">raw anchor</a>',
      '[click me](javascript:window.__pwned=true)',
      '[safe](https://example.com)',
    ].join('\n\n'));
    const view = descriptionView()!;
    expect(view.querySelector('script')).toBeNull();
    expect(view.querySelector('img')).toBeNull();
    expect(view.querySelector('[onerror]')).toBeNull();
    expect(view.querySelector('a[href="https://evil.example"]')).toBeNull();
    for (const link of view.querySelectorAll('a')) {
      expect(link.getAttribute('href') ?? '').not.toMatch(/^\s*javascript:/i);
    }
    const safe = screen.getByRole('link', { name: 'safe' });
    expect(safe).toHaveAttribute('href', 'https://example.com');
    expect(safe).toHaveAttribute('target', '_blank');
    expect(safe).toHaveAttribute('rel', 'noopener noreferrer');
    expect((window as unknown as Record<string, unknown>).__pwned).toBeUndefined();
  });
});

describe('TaskDetailPanel — disabled state during isMutating', () => {
  it('keeps every field enabled while its own save is in flight, so focus stays where it is', () => {
    useAppStore.setState({ detailTask: TASK, isMutating: true, mutatingTaskIds: new Set([TASK.id]) } as any);
    render(<TaskDetailPanel />);
    for (const label of [/title/i, /assignee/i, /^status$/i, /^priority$/i, /^type$/i, /due date/i]) {
      expect(screen.getByLabelText(label)).toBeEnabled();
    }
    expect(editDescription()).toBeEnabled();
    expect(editDescription()).not.toHaveAttribute('readonly');
    expect(screen.getByRole('textbox', { name: 'Add a label' })).toBeEnabled();
  });

  it('leaves the panel editable while ANOTHER task is mutating', () => {
    useAppStore.setState({ detailTask: TASK, isMutating: true, mutatingTaskIds: new Set(['other']) } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByLabelText(/^status$/i)).toBeEnabled();
    expect(screen.getByLabelText(/assignee/i)).toBeEnabled();
  });
});

describe('TaskDetailPanel — key copy', () => {
  it('calls navigator.clipboard.writeText with the key', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const showToast = vi.fn();
    useAppStore.setState({ detailTask: TASK, showToast } as any);
    render(<TaskDetailPanel />);

    more('Copy key WEB-7');

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('WEB-7');
      expect(showToast).toHaveBeenCalledWith('WEB-7 copied to clipboard', 'success');
    });
  });

  it('copies a link that opens the issue by its key', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const showToast = vi.fn();
    useAppStore.setState({ detailTask: TASK, showToast } as any);
    render(<TaskDetailPanel />);

    more('Copy link');

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${window.location.pathname}?issue=WEB-7`);
      expect(showToast).toHaveBeenCalledWith('Link copied to clipboard', 'success');
    });
  });

  it('opens the text to copy by hand when the browser does not copy', async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });

    const showToast = vi.fn();
    useAppStore.setState({ detailTask: TASK, showToast } as any);
    render(<TaskDetailPanel />);

    more('Copy key WEB-7');

    await waitFor(() => {
      expect(useAppStore.getState().manualCopy).toBe('WEB-7');
    });
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('TaskDetailPanel — nothing empty takes room', () => {
  const FULL = { ...TASK, parentId: 'epic-1', parent: { id: 'epic-1', title: 'Checkout', type: 'epic' }, dependsOn: ['d1'], source: { id: 'a', name: 'plan.md', version: 1 } } as any;

  it('has neither dependencies, source, results nor sub-tasks in sight until it has them', () => {
    useAppStore.setState({ detailTask: TASK, epics: [BOARD_EPIC] } as any);
    render(<TaskDetailPanel />);
    for (const id of ['depends-on-section', 'issue-source', 'child-issues']) expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    // Who reviews it and its epic are always there: nobody finds them otherwise.
    expect(screen.getByLabelText('Reviewer')).toBeInTheDocument();
    expect(screen.getByLabelText('Epic')).toBeInTheDocument();
    expect(offered()).toEqual(['Sub-task', 'Result', 'Source document']);
    expect(addButton('Depends on')).toBeInTheDocument();
  });

  it('offers only what it does not have', () => {
    useAppStore.setState({ detailTask: FULL, epics: [BOARD_EPIC] } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByLabelText(/^epic$/i)).toBeInTheDocument();
    expect(screen.getByTestId('depends-on-section')).toBeInTheDocument();
    expect(offered()).toEqual(['Sub-task', 'Result']);
    expect(screen.queryByRole('button', { name: 'Add: Depends on' })).not.toBeInTheDocument();
  });

  it('does not offer to wait for another when it is done', () => {
    useAppStore.setState({ detailTask: { ...TASK, category: 'done' } } as any);
    render(<TaskDetailPanel />);
    expect(offered()).toEqual(['Sub-task', 'Result', 'Source document']);
    expect(screen.queryByRole('button', { name: 'Add: Depends on' })).not.toBeInTheDocument();
  });

  it('offers a sub-task no sub-tasks', () => {
    useAppStore.setState({ detailTask: { ...TASK, parentId: 'p1', parent: { id: 'p1', key: 'WEB-2', title: 'Parent', type: 'feature' } }, epics: [BOARD_EPIC] } as any);
    render(<TaskDetailPanel />);
    expect(offered()).toEqual(['Result', 'Source document']);
    expect(addButton('Depends on')).toBeInTheDocument();
  });

  it('looks for a dependency at once, and is as it was when none is chosen', async () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
    add('Depends on');
    const search = screen.getByLabelText('Search issues to add as dependency');
    expect(search).toHaveFocus();
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(screen.queryByTestId('depends-on-section')).not.toBeInTheDocument();
    expect(useAppStore.getState().detailTask).not.toBeNull();
    expect(addButton('Depends on')).toHaveFocus();
  });

  it.each([['Sub-task', /new sub-task title/i], ['Source document', /link an artifact/i]])('Escape leaves %s out, and the issue open', async (what, field) => {
    useAppStore.setState({ detailTask: TASK, epics: [BOARD_EPIC] } as any);
    render(<TaskDetailPanel />);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
    add(what);
    fireEvent.keyDown(screen.getByLabelText(field), { key: 'Escape' });
    expect(screen.queryByLabelText(field)).not.toBeInTheDocument();
    expect(useAppStore.getState().detailTask).not.toBeNull();
    expect(addButton(what)).toHaveFocus();
  });

  it('what offers a field takes the keyboard back only when that field is left', async () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
    add('Source document');
    fireEvent.keyDown(screen.getByLabelText(/link an artifact/i), { key: 'Escape' });
    expect(addButton('Source document')).toHaveFocus();
    const title = screen.getByLabelText('Issue title');
    act(() => title.focus());
    // Someone else gives it a source, and takes it away.
    act(() => useAppStore.setState({ detailTask: { ...TASK, source: FULL.source } } as any));
    act(() => useAppStore.setState({ detailTask: TASK } as any));
    expect(addButton('Source document')).toBeInTheDocument();
    expect(title).toHaveFocus();
  });

  it('the epic stays in sight, with the keyboard, when another is chosen', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValue(null);
    let answer = (_: Task) => {};
    vi.mocked(api.updateTask).mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    useAppStore.setState({ detailTask: TASK, epics: [BOARD_EPIC] } as any);
    render(<TaskDetailPanel />);
    const epic = screen.getByLabelText('Epic');
    act(() => epic.focus());
    fireEvent.change(epic, { target: { value: BOARD_EPIC.id } });
    expect(epic).toHaveFocus();
    await act(async () => answer({ ...TASK, parentId: BOARD_EPIC.id }));
    expect(epic).toHaveFocus();
    expect(epic).toHaveValue(BOARD_EPIC.id);
  });

  it('a sub-task made an issue of its own has its epic there, with the keyboard, and its parent back if it is not saved', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValue(null);
    let refuse = (_: Error) => {};
    vi.mocked(api.updateTask).mockImplementationOnce(() => new Promise((_, reject) => { refuse = reject; }));
    useAppStore.setState({ detailTask: { ...TASK, parentId: 'p1', parent: { id: 'p1', key: 'WEB-2', title: 'Parent', type: 'feature' } } } as any);
    render(<TaskDetailPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Make it an issue of its own' }));
    expect(screen.getByLabelText('Epic')).toHaveFocus();
    await act(async () => refuse(new Error('No')));
    expect(screen.getByRole('button', { name: 'Sub-task of WEB-2 Parent' })).toBeInTheDocument();
  });

  it('the second press of a double one does not add what took its place', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    add('Sub-task');
    // Nor does it take the keyboard from the field that was asked for.
    expect(fireEvent.mouseDown(addButton('Source document'), { detail: 2 })).toBe(false);
    fireEvent.click(addButton('Source document'), { detail: 2 });
    expect(screen.queryByTestId('issue-source')).not.toBeInTheDocument();
  });

  it('deleted from its «…», it closes once it is gone', async () => {
    vi.mocked(api.deleteTask).mockResolvedValue({} as any);
    const gone = { ...TASK, progress: { done: 0, total: 2 } };
    useAppStore.setState({ detailTask: gone } as any);
    render(<><TaskDetailPanel /><DeleteTaskDialog /></>);
    more('Delete issue');
    expect(await screen.findByText('Its 2 sub-tasks stay.')).toBeInTheDocument();
    expect(api.deleteTask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(useAppStore.getState().detailTask).toBeNull());
    expect(api.deleteTask).toHaveBeenCalledWith('space-1', TASK.id);
  });

  it.each(['Sub-task', 'Depends on', 'Source document'])('Escape on the Cancel of %s closes that, and not the issue', async (what) => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
    add(what);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(useAppStore.getState().detailTask).not.toBeNull();
  });

  it('does not say that nothing was found before looking', async () => {
    let answer: (found: never) => void = () => {};
    vi.mocked(api.apiFetch).mockImplementationOnce(() => new Promise((resolve) => { answer = resolve as never; }));
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    add('Depends on');
    fireEvent.change(screen.getByLabelText('Search issues to add as dependency'), { target: { value: 'zzz' } });
    expect(screen.queryByText(/issues found/i)).not.toBeInTheDocument();
    await waitFor(() => expect(api.apiFetch).toHaveBeenCalled());
    expect(screen.queryByText(/issues found/i)).not.toBeInTheDocument();
    await act(async () => answer({ results: [], total: 0 } as never));
    expect(screen.getByText('No issues found')).toBeInTheDocument();
    // The same words again, once cleared, are looked for again.
    vi.mocked(api.apiFetch).mockImplementationOnce(() => new Promise(() => {}));
    fireEvent.change(screen.getByLabelText('Search issues to add as dependency'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Search issues to add as dependency'), { target: { value: 'zzz' } });
    expect(screen.queryByText('No issues found')).not.toBeInTheDocument();
  });

  it('stops saying that it looks once the words are cleared', async () => {
    vi.mocked(api.apiFetch).mockImplementationOnce(() => new Promise(() => {}));
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    add('Depends on');
    const search = screen.getByLabelText('Search issues to add as dependency');
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(await screen.findByText('progress_activity')).toBeInTheDocument();
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.queryByText('progress_activity')).not.toBeInTheDocument();
  });

  it('finished elsewhere, it no longer looks for what to wait for', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    add('Depends on');
    act(() => useAppStore.setState({ detailTask: { ...TASK, category: 'done' } } as any));
    expect(screen.queryByTestId('depends-on-section')).not.toBeInTheDocument();
  });

  it('another issue does not open with what was asked for in this one', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    add('Sub-task');
    act(() => useAppStore.setState({ detailTask: { ...TASK, id: 'other', key: 'WEB-8' } } as any));
    expect(screen.queryByRole('textbox', { name: 'New sub-task title' })).not.toBeInTheDocument();
  });

  it('whoever can only read is offered nothing it does not have', () => {
    useAuthStore.setState({ status: { user: { id: 'v', name: 'Vera', role: 'viewer' } } } as any);
    useAppStore.setState({ detailTask: TASK, epics: [BOARD_EPIC] } as any);
    render(<TaskDetailPanel />);
    expect(screen.queryByRole('button', { name: /^Add/ })).not.toBeInTheDocument();
  });

  it('whoever can only read copies its link and its key, and adds nothing', () => {
    useAuthStore.setState({ status: { user: { id: 'v', name: 'Vera', role: 'viewer' } } } as any);
    useAppStore.setState({ detailTask: FULL } as any);
    render(<TaskDetailPanel />);
    expect(screen.queryByRole('button', { name: /^Add/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId('remove-dep-btn')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More for WEB-7' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.querySelector(':scope > span:not([aria-hidden])')!.textContent)).toEqual(['Copy link', 'Copy key WEB-7']);
  });
});

describe('TaskDetailPanel — ARIA accessibility', () => {
  it('has role="dialog" and aria-modal="true"', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  it('has aria-label="Issue detail"', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-label', 'Issue detail');
  });

  it('close button has aria-label="Close issue detail"', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByRole('button', { name: /close issue detail/i })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// BUG FIX: Attachments section — all attachments must render in the panel
// ---------------------------------------------------------------------------

describe('TaskDetailPanel — attachments section', () => {
  it('does not render the attachments section when task has no attachments', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    const { container } = render(<TaskDetailPanel />);
    expect(container.querySelector('[data-testid="attachments-section"]')).not.toBeInTheDocument();
  });

  it('does not render the attachments section when attachments is an empty array', () => {
    useAppStore.setState({ detailTask: { ...TASK, attachments: [] } } as any);
    const { container } = render(<TaskDetailPanel />);
    expect(container.querySelector('[data-testid="attachments-section"]')).not.toBeInTheDocument();
  });

  it('renders the attachments section when task has attachments', () => {
    useAppStore.setState({ detailTask: TASK_WITH_ATTACHMENTS } as any);
    const { container } = render(<TaskDetailPanel />);
    expect(container.querySelector('[data-testid="attachments-section"]')).toBeInTheDocument();
  });

  it('renders one row per attachment — all 3 attachments are visible', () => {
    useAppStore.setState({ detailTask: TASK_WITH_ATTACHMENTS } as any);
    const { container } = render(<TaskDetailPanel />);
    const rows = container.querySelectorAll('[data-testid="attachment-row"]');
    expect(rows).toHaveLength(3);
  });

  it('each attachment row shows the correct filename', () => {
    useAppStore.setState({ detailTask: TASK_WITH_ATTACHMENTS } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByText('ADR-1.md')).toBeInTheDocument();
    expect(screen.getByText('diagram.png')).toBeInTheDocument();
    expect(screen.getByText('notes.txt')).toBeInTheDocument();
  });

  it('clicking a .md attachment (ADR-1.md) opens MarkdownModal directly — skips AttachmentModal', async () => {
    // .md attachments bypass AttachmentModal and open the reader directly.
    const openMarkdownModal = vi.fn();
    const openAttachmentModal = vi.fn();
    vi.mocked(api.getAttachmentContent).mockResolvedValue({
      name: 'ADR-1.md',
      type: 'text',
      content: '# ADR-1\n\nContent here.',
    });
    useAppStore.setState({
      detailTask: TASK_WITH_ATTACHMENTS,
      activeSpaceId: 'space-1',
      openMarkdownModal,
      openAttachmentModal,
    } as any);
    const { container } = render(<TaskDetailPanel />);

    const rows = container.querySelectorAll('[data-testid="attachment-row"]');
    fireEvent.click(rows[0]);

    // openMarkdownModal is called after fetch resolves
    await waitFor(() => {
      expect(openMarkdownModal).toHaveBeenCalledWith(
        'ADR-1.md', '# ADR-1\n\nContent here.', undefined,
      );
    });
    // openAttachmentModal should NOT have been called for .md
    expect(openAttachmentModal).not.toHaveBeenCalled();
  });

  it('clicking the second attachment row calls openAttachmentModal with index 1 and full list', () => {
    const openAttachmentModal = vi.fn();
    useAppStore.setState({
      detailTask: TASK_WITH_ATTACHMENTS,
      activeSpaceId: 'space-1',
      openAttachmentModal,
    } as any);
    const { container } = render(<TaskDetailPanel />);

    const rows = container.querySelectorAll('[data-testid="attachment-row"]');
    fireEvent.click(rows[1]);

    expect(openAttachmentModal).toHaveBeenCalledWith(
      'space-1', TASK_WITH_ATTACHMENTS.id, 1, 'diagram.png', TASK_WITH_ATTACHMENTS.attachments,
    );
  });

  it('clicking the third attachment row calls openAttachmentModal with index 2 and full list', () => {
    const openAttachmentModal = vi.fn();
    useAppStore.setState({
      detailTask: TASK_WITH_ATTACHMENTS,
      activeSpaceId: 'space-1',
      openAttachmentModal,
    } as any);
    const { container } = render(<TaskDetailPanel />);

    const rows = container.querySelectorAll('[data-testid="attachment-row"]');
    fireEvent.click(rows[2]);

    expect(openAttachmentModal).toHaveBeenCalledWith(
      'space-1', TASK_WITH_ATTACHMENTS.id, 2, 'notes.txt', TASK_WITH_ATTACHMENTS.attachments,
    );
  });

  it('each attachment row has an accessible aria-label with the filename', () => {
    useAppStore.setState({ detailTask: TASK_WITH_ATTACHMENTS } as any);
    render(<TaskDetailPanel />);

    expect(screen.getByRole('button', { name: 'Open attachment ADR-1.md' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open attachment diagram.png' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open attachment notes.txt' })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Layout: centered modal (all viewports)
// ---------------------------------------------------------------------------

describe('TaskDetailPanel — centered modal layout', () => {
  it('renders a centered modal with animate-scale-in entrance', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    const { container } = render(<TaskDetailPanel />);

    // animate-scale-in is on the outer bezel wrapper (parent of the dialog)
    const bezel = container.querySelector('.animate-scale-in');
    expect(bezel).toBeInTheDocument();
    // Slide-over animation is NOT used anywhere
    expect(container.querySelector('.animate-slide-in-right')).toBeNull();
  });

  it('renders the comments panel in the modal layout', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    const { container } = render(<TaskDetailPanel />);

    expect(container.querySelector('[data-testid="comments-panel"]')).toBeInTheDocument();
  });

  it('dialog has correct ARIA attributes', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-label', 'Issue detail');
  });

  it('renders all editable fields inside the modal', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);

    expect(screen.getByLabelText(/title/i)).toHaveValue(TASK.title);
    expect(screen.getByLabelText(/assignee/i)).toHaveValue(TASK.assigned);
    expect(editDescription()).toHaveValue(TASK.description);
  });

  it('renders the comments panel (two-column layout)', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    const { container } = render(<TaskDetailPanel />);

    expect(container.querySelector('[data-testid="comments-panel"]')).toBeInTheDocument();
    // Slide-over specific aria-labels are not present
    expect(document.body.querySelector('[aria-label="Task fields"]')).toBeNull();
  });

  it('close button calls closeDetailPanel', () => {
    const closeDetailPanel = vi.fn();
    useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
    render(<TaskDetailPanel />);

    fireEvent.click(screen.getByRole('button', { name: /close issue detail/i }));
    expect(closeDetailPanel).toHaveBeenCalled();
  });

  it('backdrop click calls closeDetailPanel', () => {
    const closeDetailPanel = vi.fn();
    useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
    render(<TaskDetailPanel />);

    const backdrop = document.body.querySelector('[aria-hidden="true"]') as HTMLElement;
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(closeDetailPanel).toHaveBeenCalled();
  });

  it('Escape key closes the modal', () => {
    const closeDetailPanel = vi.fn();
    useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
    render(<TaskDetailPanel />);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closeDetailPanel).toHaveBeenCalled();
  });

  describe('leaving with an animation', () => {
    let finish: () => void;
    let cancel: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      cancel = vi.fn();
      const finished = new Promise<void>((resolve) => { finish = resolve; });
      HTMLElement.prototype.animate = vi.fn(() => ({ finished, cancel })) as never;
    });
    afterEach(() => { delete (HTMLElement.prototype as Partial<HTMLElement>).animate; });
    const settle = () => act(async () => { finish(); await new Promise((r) => setTimeout(r)); });

    it('closes once, when the animation ends, however many times it is asked', async () => {
      const closeDetailPanel = vi.fn();
      useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
      render(<TaskDetailPanel />);
      fireEvent.keyDown(document, { key: 'Escape' });
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(closeDetailPanel).not.toHaveBeenCalled();
      await settle();
      expect(closeDetailPanel).toHaveBeenCalledTimes(1);
    });

    it('does not close an issue that opened on the way out', async () => {
      const closeDetailPanel = vi.fn();
      useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
      render(<TaskDetailPanel />);
      fireEvent.keyDown(document, { key: 'Escape' });
      act(() => { useAppStore.setState({ detailTask: TASK_WITH_ATTACHMENTS } as any); });
      await settle();
      expect(closeDetailPanel).not.toHaveBeenCalled();
      expect(cancel).toHaveBeenCalled();
    });
  });

  it('BUG-003: Escape key does NOT close panel when MarkdownModal is open', () => {
    // Simulate an open MarkdownModal by injecting its title element into the DOM.
    // TaskDetailPanel's Escape guard queries [id="markdown-modal-title"].
    const titleEl = document.createElement('h2');
    titleEl.id = 'markdown-modal-title';
    document.body.appendChild(titleEl);

    const closeDetailPanel = vi.fn();
    useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
    render(<TaskDetailPanel />);

    fireEvent.keyDown(document, { key: 'Escape' });
    // Panel must NOT close — the modal's Escape handler should run instead.
    expect(closeDetailPanel).not.toHaveBeenCalled();

    // Cleanup injected element
    document.body.removeChild(titleEl);
  });

  it('BUG-003: Escape key does NOT close panel when AttachmentModal is open', () => {
    const titleEl = document.createElement('h2');
    titleEl.id = 'attachment-modal-title';
    document.body.appendChild(titleEl);

    const closeDetailPanel = vi.fn();
    useAppStore.setState({ detailTask: TASK, closeDetailPanel } as any);
    render(<TaskDetailPanel />);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closeDetailPanel).not.toHaveBeenCalled();

    document.body.removeChild(titleEl);
  });

  it('renders null when detailTask is null', () => {
    useAppStore.setState({ detailTask: null } as any);
    const { container } = render(<TaskDetailPanel />);
    expect(container.firstChild).toBeNull();
  });

  it('shows the issue key in the modal header', () => {
    useAppStore.setState({ detailTask: TASK } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByRole('dialog')).toHaveTextContent('WEB-7');
  });

});

describe('TaskDetailPanel — agents', () => {
  it('shows the agent at work, and keeps agents away from its «…»', () => {
    const updateTask = vi.fn().mockResolvedValue(true);
    const worker = {
      harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: null, label: null, state: 'working', blockReason: null,
      branch: null, claimedAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    useAppStore.setState({ detailTask: { ...TASK, worker } as any, updateTask } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByTestId('worker-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('agents-allowed')).not.toBeInTheDocument();
    more('Keep agents away');
    expect(updateTask).toHaveBeenCalledWith(TASK.id, { agentsAllowed: false });
  });

  it('says that agents are kept away, and lets them back without the field going from under the finger', () => {
    const updateTask = vi.fn((_, patch) => { useAppStore.setState({ detailTask: { ...TASK, ...patch } } as any); return Promise.resolve(true); });
    useAppStore.setState({ detailTask: { ...TASK, agentsAllowed: false } as any, updateTask } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByTestId('agents-allowed')).not.toBeChecked();
    fireEvent.click(screen.getByTestId('agents-allowed'));
    expect(updateTask).toHaveBeenCalledWith(TASK.id, { agentsAllowed: true });
    expect(screen.getByTestId('agents-allowed')).toBeChecked();
  });

  it('on a phone the agent that has the issue shows in the one column, with its state', () => {
    const worker = {
      harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: null, label: null, state: 'blocked', blockReason: 'Which database?',
      branch: null, claimedAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    useAppStore.setState({ detailTask: { ...TASK, worker } as any } as any);
    render(<TaskDetailPanel />);
    // No shortcut to another tab: on a phone the agent is in the Details block, where the reader already is.
    const panel = within(screen.getByTestId('detail-details')).getByTestId('worker-panel');
    expect(within(panel).getByTestId('worker-chip')).toHaveAttribute('data-state', 'blocked');
    expect(within(panel).getByTestId('worker-state')).toHaveTextContent('Waiting for an answer');
    expect(panel).toHaveTextContent('Codex · Pam');
  });

  it('on a desktop the agent sits in the column on the right', () => {
    stubWidth(true);
    const worker = {
      harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: null, label: null, state: 'working', blockReason: null,
      branch: null, claimedAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    useAppStore.setState({ detailTask: { ...TASK, worker } as any } as any);
    render(<TaskDetailPanel />);
    expect(screen.getByTestId('worker-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('detail-details')).not.toBeInTheDocument();
  });
});

describe('TaskDetailPanel — what an agent asks', () => {
  const said = { resolved: false, createdAt: '2026-12-25T17:20:00.000Z' };
  const EARLIER = { ...said, id: 'q0', author: 'Iris', text: 'Blue?', type: 'question' as const, resolved: true };
  const QUESTION = { ...said, id: 'q1', author: 'Iris', text: 'Which port?', type: 'question' as const };
  const ANSWER = { ...said, id: 'a1', author: 'Oscar', text: '8901', type: 'answer' as const, parentId: 'q1' };
  const side = (name: string) => ({ id: name.toLowerCase(), name, agent: null });

  it('is at the top while it waits, and with its answer among the comments after', () => {
    const asks = { kind: 'question' as const, member: side('Oscar'), from: side('Iris'), text: QUESTION.text, since: said.createdAt, questionId: 'q1' };
    useAppStore.setState({ detailTask: { ...TASK, waitingFor: asks, comments: [EARLIER, QUESTION] } } as any);
    render(<TaskDetailPanel />);
    expect(within(screen.getByTestId('wait-panel')).getByText('Which port?')).toBeInTheDocument();
    expect(screen.getAllByTestId('comment-bubble')).toHaveLength(1);
    expect(screen.getByTestId('activity-tab-comments')).toHaveTextContent('comments1');

    const answered = { ...asks, kind: 'answered' as const, member: side('Iris'), from: side('Oscar'), text: ANSWER.text, question: QUESTION.text };
    act(() => useAppStore.setState({ detailTask: { ...TASK, waitingFor: answered, comments: [EARLIER, { ...QUESTION, resolved: true }, ANSWER] } } as any));
    expect(within(screen.getByTestId('comments-section')).getByText('Which port?')).toBeInTheDocument();
    expect(within(screen.getByTestId('comments-section')).getByText('8901')).toBeInTheDocument();
    expect(screen.getByTestId('activity-tab-comments')).toHaveTextContent('comments3');
  });
});
