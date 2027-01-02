/**
 * The page of an artifact: the document, sandboxed, and beside it how it is linked — the issues
 * of a source grouped by status with their progress, the issue that made a result and where that
 * issue came from, or nothing. And the round trip: back to where it was opened, an issue opened
 * from it coming back to it.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ArtifactPage } from '../../src/components/artifacts/ArtifactPage';
import { TaskDetailPanel } from '../../src/components/board/TaskDetailPanel';
import { CreateTaskModal } from '../../src/components/modals/CreateTaskModal';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import { isolatedDocument } from '../../src/utils/isolatedDocument';
import { DETAILS, ISSUE, PLAN, REPORT, SPACE, WIREFRAME, fresh } from '../helpers/artifacts';
import { onA } from '../helpers/device';

vi.mock('../../src/api/client', () => ({
  getUsers:           vi.fn().mockResolvedValue([]),
  getBoard:           vi.fn().mockResolvedValue(null),
  getTaskForPanel:    vi.fn().mockResolvedValue(null),
  getChildren:        vi.fn().mockResolvedValue({ tasks: [], done: 0, total: 0 }),
  getTasksByIds:      vi.fn().mockResolvedValue({ tasks: [], total: 0 }),
  getTaskHistory:     vi.fn().mockResolvedValue({ history: [] }),
  createTask:         vi.fn().mockResolvedValue({ id: 'task-9' }),
  updateTask:         vi.fn().mockResolvedValue({}),
  moveTask:           vi.fn(),
  deleteTask:         vi.fn(),
  listArtifacts:      vi.fn(),
  getArtifact:        vi.fn(),
  uploadArtifact:     vi.fn(),
  getArtifactHtml:    vi.fn(),
  getArtifactText:    vi.fn().mockResolvedValue({ text: '# Informe', truncated: false }),
  TEXT_RENDER_LIMIT:  256 * 1024,
  artifactContentUrl: vi.fn((spaceId: string, id: string) => `/api/v1/spaces/${spaceId}/artifacts/${id}/content`),
}));

const PLAN_HTML = '<!doctype html><title>Plan</title><h1>El plan</h1>';

const signIn = (role: 'viewer' | 'member') =>
  useAuthStore.setState({ status: { needsSetup: false, user: { id: 'me', name: 'Ana', email: 'a@example.com', role, active: true } }, failed: false } as never);

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({
    detailLoaded: true, epics: [], mutatingTaskIds: new Set<string>(), tasks: { todo: [], done: [ISSUE] },
    activeSpaceId: 'space-1', spaces: [SPACE],
  } as never);
  useAuthStore.setState({ status: null } as never);
  vi.clearAllMocks();
  vi.mocked(api.getArtifact).mockImplementation((_space: string, id: string) => Promise.resolve(fresh(DETAILS[id])));
  vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [REPORT], used: 0, quota: 1 }));
  vi.mocked(api.getArtifactHtml).mockResolvedValue(PLAN_HTML);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  onA('computer');
});

const column = () => screen.getByRole('complementary', { name: 'Details' });

/** Opens the «…» of the artifact on its page, and chooses in it. */
const choose = (action: string) => {
  fireEvent.click(screen.getByTestId('more'));
  fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: action }));
};

describe('the page of a source', () => {
  beforeEach(() => useAppStore.getState().openArtifact(PLAN.id, { kind: 'artifacts' }));

  it('says how many of its issues are done, with a segment per issue coloured by its status', async () => {
    render(<ArtifactPage />);
    expect(await screen.findByTestId('artifact-progress')).toHaveTextContent('1 of 4 done');
    const bar = within(column()).getByTestId('progress-bar');
    // Done first, then what is furthest along, then what is to do.
    expect([...bar.children].map((s) => s.className.match(/bg-[\w-]+/)?.[0])).toEqual(['bg-col-done', 'bg-col-review', 'bg-col-in-progress', 'bg-col-todo']);
    expect(within(column()).getByTestId('progress-legend')).toHaveTextContent('1 in review1 in progress1 to do');
  });

  it('lists its issues grouped by status, each with its key, status, who has it and what it made', async () => {
    render(<ArtifactPage />);
    await screen.findByTestId('artifact-progress');
    const groups = within(column()).getAllByTestId('artifact-issue-group');
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['In progress, 1', 'In review, 1', 'To do, 1', 'Done, 1']);
    const done = within(groups[3]).getByTestId('artifact-issue');
    expect(done).toHaveTextContent('Base: artifacts del espacio');
    expect(done).toHaveTextContent('ART-1 · Done · Fable · made informe.md');
  });

  it('shows the document in a frame without Prism\'s origin, out of the tab order, read as a deliberate step', async () => {
    render(<ArtifactPage />);
    const frame = await screen.findByTestId('artifact-frame');
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    expect(frame).toHaveAttribute('tabindex', '-1');
    // Handed to the frame, not asked for by it: over plain http the server cannot tell a frame
    // from a page of its own, and answers a download, which a sandboxed frame shows as nothing.
    expect(frame).not.toHaveAttribute('src');
    expect(frame).toHaveAttribute('srcdoc', isolatedDocument(PLAN_HTML));
    fireEvent.click(screen.getByRole('button', { name: 'Read the document' }));
    await waitFor(() => expect(document.activeElement).toBe(frame));
    expect(screen.getByRole('link', { name: `Download ${PLAN.name}` })).toHaveAttribute('href', `/api/v1/spaces/space-1/artifacts/${PLAN.id}/content`);
  });

  it('says so when the document cannot be read, and tries again', async () => {
    vi.mocked(api.getArtifactHtml).mockRejectedValueOnce(new Error('HTTP 500'));
    render(<ArtifactPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('This document could not be loaded.');
    expect(screen.queryByTestId('artifact-frame')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('artifact-frame')).toBeInTheDocument();
  });

  it('says it is loading until the document has painted, and Read the document goes there meanwhile', async () => {
    let answer!: (html: string) => void;
    vi.mocked(api.getArtifactHtml).mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    render(<ArtifactPage />);
    const loading = await screen.findByText('Loading document');
    fireEvent.click(screen.getByRole('button', { name: 'Read the document' }));
    expect(document.activeElement).toContainElement(loading);
    await act(async () => answer(PLAN_HTML));
    expect(await screen.findByTestId('artifact-frame')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Loading document')).not.toBeInTheDocument());
  });

  it('opening another document drops the one still on its way, which is no error', async () => {
    vi.mocked(api.getArtifactHtml).mockImplementationOnce((_space, _id, signal) =>
      new Promise((_resolve, reject) => { signal!.addEventListener('abort', () => reject(signal!.reason)); }));
    render(<ArtifactPage />);
    // The page says it is loading before it asks for the document.
    await waitFor(() => expect(api.getArtifactHtml).toHaveBeenCalled());
    const signal = vi.mocked(api.getArtifactHtml).mock.calls[0][2]!;
    act(() => useAppStore.getState().openArtifact(REPORT.id, { kind: 'artifacts' }));
    expect(await screen.findByText('Informe')).toBeInTheDocument();
    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('opened from the library, goes back to it, by its button or by Escape', async () => {
    render(<ArtifactPage />);
    await screen.findByTestId('artifact-progress');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Artifacts' }));
    expect(useAppStore.getState().artifactPage).toBeNull();

    act(() => useAppStore.getState().openArtifact(PLAN.id, { kind: 'artifacts' }));
    await screen.findByRole('button', { name: 'Back to Artifacts' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(useAppStore.getState().artifactPage).toBeNull();
  });

  it('opens one of its issues, and closing that issue comes back to the page', async () => {
    render(<><TaskDetailPanel /><ArtifactPage /></>);
    await screen.findByTestId('artifact-progress');
    fireEvent.click(within(column()).getByRole('button', { name: /MCP y contrato/ }));
    expect(useAppStore.getState().detailTask?.id).toBe('task-2');
    expect(screen.queryByTestId('artifact-page')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close issue detail' }));
    expect(useAppStore.getState().detailTask).toBeNull();
    expect(useAppStore.getState().artifactPage).toEqual({ id: PLAN.id, origin: { kind: 'artifacts' } });
    expect(await screen.findByTestId('artifact-page')).toBeInTheDocument();
  });

  it('makes a new issue from the document, which comes from it', async () => {
    render(<><ArtifactPage /><CreateTaskModal /></>);
    await screen.findByTestId('artifact-progress');
    choose('New issue from this');
    expect(screen.getByTestId('create-source')).toHaveTextContent(PLAN.name);
    fireEvent.change(screen.getByLabelText(/title/i), { target: { value: 'Otra tarea' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Feature' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }));
    await waitFor(() => expect(api.createTask).toHaveBeenCalledWith('space-1', expect.objectContaining({ title: 'Otra tarea', sourceArtifactId: PLAN.id })));
    // Its list is read again, with the new issue in it.
    await waitFor(() => expect(api.getArtifact).toHaveBeenCalledTimes(2));
  });

  it('on a phone, a bar sums it up and opens the same list in a sheet', async () => {
    onA('phone');
    render(<ArtifactPage />);
    const bar = await screen.findByTestId('artifact-links-bar');
    expect(bar).toHaveTextContent('1 of 4 done');
    expect(bar).toHaveTextContent('4 issues from this document');
    fireEvent.click(bar);
    const sheet = screen.getByRole('dialog', { name: 'Details' });
    expect(within(sheet).getAllByTestId('artifact-issue-group')).toHaveLength(4);
    // Escape closes the sheet, and only the sheet.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Details' })).not.toBeInTheDocument();
    expect(useAppStore.getState().artifactPage?.id).toBe(PLAN.id);
  });

  it('its «…» has what can be done to it, deleting it last; Escape closes only the menu', async () => {
    render(<ArtifactPage />);
    await screen.findByTestId('artifact-progress');
    const more = screen.getByRole('button', { name: `More for ${PLAN.name}` });
    fireEvent.click(more);
    const menu = within(screen.getByRole('menu'));
    expect(menu.getAllByRole('menuitem').map((item) => item.lastChild!.textContent)).toEqual(['New issue from this', 'Upload new version', 'Delete document']);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByTestId('artifact-page')).toBeInTheDocument();
  });

  it('a viewer reads it all and makes nothing', async () => {
    signIn('viewer');
    // The server says that they may not delete it.
    vi.mocked(api.getArtifact).mockResolvedValue(fresh({ ...DETAILS[PLAN.id], canDelete: false }));
    render(<ArtifactPage />);
    await screen.findByTestId('artifact-progress');
    expect(screen.queryByTestId('more')).not.toBeInTheDocument();
    expect(screen.queryByTestId('artifact-version-input')).not.toBeInTheDocument();
  });
});

describe('the round trip from an issue', () => {
  it('back says the key of the issue and opens it again; its row says you came from here', async () => {
    useAppStore.setState({ detailTask: ISSUE } as never);
    render(<><TaskDetailPanel /><ArtifactPage /></>);
    // As the Source block of the issue does: see IssueArtifacts.test.tsx.
    act(() => useAppStore.getState().openArtifact(PLAN.id, { kind: 'issue', task: ISSUE }));

    // The page takes the place of the issue.
    expect(useAppStore.getState().detailTask).toBeNull();
    expect(useAppStore.getState().artifactPage).toMatchObject({ id: PLAN.id, origin: { kind: 'issue', task: { id: 'task-1' } } });
    await screen.findByTestId('artifact-progress');
    const mine = within(column()).getByRole('button', { name: /Base: artifacts del espacio/ });
    expect(mine).toHaveAttribute('aria-current', 'true');
    expect(mine).toHaveTextContent('You came from here');

    fireEvent.click(screen.getByRole('button', { name: 'Back to ART-1' }));
    expect(useAppStore.getState().artifactPage).toBeNull();
    expect(useAppStore.getState().detailTask?.id).toBe('task-1');
  });

  it('from a card of the board, back says Board and the card is marked', async () => {
    useAppStore.getState().openArtifact(PLAN.id, { kind: 'board', taskId: 'task-3' });
    render(<ArtifactPage />);
    await screen.findByTestId('artifact-progress');
    expect(screen.getByRole('button', { name: 'Back to Board' })).toBeInTheDocument();
    expect(within(column()).getByRole('button', { name: /Los bots suben/ })).toHaveAttribute('aria-current', 'true');
  });
});

describe('the page of a result', () => {
  it('says which issue made it, and the document that issue came from, which opens', async () => {
    useAppStore.getState().openArtifact(REPORT.id, { kind: 'issue', task: ISSUE });
    render(<ArtifactPage />);
    const producer = await within(await screen.findByRole('complementary', { name: 'Details' })).findByRole('button', { name: /Base: artifacts del espacio/ });
    expect(screen.getByText('Result of')).toBeInTheDocument();
    expect(producer).toHaveTextContent('ART-1 · Done · Fable · made informe.md');
    expect(producer).toHaveTextContent('You came from here');

    expect(screen.getByText('That issue comes from')).toBeInTheDocument();
    const from = screen.getByTestId('artifact-comes-from');
    expect(from).toHaveTextContent(PLAN.name);
    expect(from).toHaveTextContent('HTML · 1 of 4 issues done');
    fireEvent.click(from);
    // Still going back to the issue it all started from.
    expect(useAppStore.getState().artifactPage).toMatchObject({ id: PLAN.id, origin: { kind: 'issue' } });
    expect(await screen.findByTestId('artifact-progress')).toHaveTextContent('1 of 4 done');
  });

  it('on a phone, its bar says whose result it is', async () => {
    onA('phone');
    useAppStore.getState().openArtifact(REPORT.id, { kind: 'artifacts' });
    render(<ArtifactPage />);
    expect(await screen.findByTestId('artifact-links-bar')).toHaveTextContent('Result of ART-1');
  });
});

describe('the page of an artifact nothing uses', () => {
  it('says no issue is linked, and offers one made from it', async () => {
    useAppStore.getState().openArtifact(WIREFRAME.id, { kind: 'artifacts' });
    render(<ArtifactPage />);
    expect(await within(await screen.findByRole('complementary', { name: 'Details' })).findByText(/no issue uses this file yet/i)).toBeInTheDocument();
    choose('New issue from this');
    expect(useAppStore.getState().createModalOpen).toBe(true);
    expect(useAppStore.getState().createSource?.id).toBe(WIREFRAME.id);
  });

  it('on a phone, its bar says so', async () => {
    onA('phone');
    useAppStore.getState().openArtifact(WIREFRAME.id, { kind: 'artifacts' });
    render(<ArtifactPage />);
    expect(await screen.findByTestId('artifact-links-bar')).toHaveTextContent('Not linked');
  });
});

describe('the page opened from a dialog that closes with it', () => {
  it('gives the keyboard back to what had opened the dialog', async () => {
    render(<><button>Search</button><ArtifactPage /></>);
    act(() => useAppStore.getState().openArtifact(WIREFRAME.id, { kind: 'artifacts' }));
    // What the dialog does as it closes, after the page opens.
    screen.getByRole('button', { name: 'Search' }).focus();
    await waitFor(() => expect(screen.getByTestId('artifact-page')).toHaveFocus());
    act(() => useAppStore.getState().closeArtifact());
    expect(screen.getByRole('button', { name: 'Search' })).toHaveFocus();
  });
});
