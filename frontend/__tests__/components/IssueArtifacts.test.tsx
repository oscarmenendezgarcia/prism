/**
 * In the detail of an issue: what it produced, below its description, and the document it came from,
 * with how the other issues of that document are going. Each opens the page of its artifact; either can
 * be uploaded or linked from here, and takes no room while there is none.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { TaskDetailPanel } from '../../src/components/board/TaskDetailPanel';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import { DETAILS, ISSUE, PLAN, REPORT, SPACE, WIREFRAME, fresh } from '../helpers/artifacts';
import type { Task } from '../../src/types';

vi.mock('../../src/api/client', () => ({
  getUsers:           vi.fn().mockResolvedValue([]),
  getBoard:           vi.fn().mockResolvedValue(null),
  getTaskForPanel:    vi.fn().mockResolvedValue(null),
  getChildren:        vi.fn().mockResolvedValue({ tasks: [], done: 0, total: 0 }),
  getTasksByIds:      vi.fn().mockResolvedValue({ tasks: [], total: 0 }),
  getTaskHistory:     vi.fn().mockResolvedValue({ history: [] }),
  updateTask:         vi.fn().mockResolvedValue({}),
  moveTask:           vi.fn(),
  deleteTask:         vi.fn(),
  listArtifacts:      vi.fn(),
  getArtifact:        vi.fn(),
  uploadArtifact:     vi.fn(),
  getArtifactText:    vi.fn().mockResolvedValue({ text: '# Plan', truncated: false }),
  TEXT_RENDER_LIMIT:  256 * 1024,
  artifactContentUrl: vi.fn((spaceId: string, id: string) => `/api/v1/spaces/${spaceId}/artifacts/${id}/content`),
}));

/** An issue with no document, which produced nothing. */
const BARE: Task = { ...ISSUE, id: 'task-9', key: 'ART-9', title: 'Sin origen', sourceArtifactId: null, source: undefined, resultCount: undefined };

const signIn = (role: 'viewer' | 'member') =>
  useAuthStore.setState({ status: { needsSetup: false, user: { id: 'me', name: 'Ana', email: 'a@example.com', role, active: true } }, failed: false } as never);

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({
    detailLoaded: true, epics: [], mutatingTaskIds: new Set<string>(), tasks: { done: [ISSUE] },
    activeSpaceId: 'space-1', spaces: [SPACE],
  } as never);
  useAuthStore.setState({ status: null } as never);
  stubWidth(false);
  vi.clearAllMocks();
  vi.mocked(api.getArtifact).mockImplementation((_space: string, id: string) => Promise.resolve(fresh(DETAILS[id])));
  vi.mocked(api.listArtifacts).mockImplementation((_space: string, taskId?: string) =>
    Promise.resolve(fresh({ artifacts: taskId === ISSUE.id ? [REPORT] : taskId ? [] : [PLAN, REPORT, WIREFRAME], used: 0, quota: 1 })));
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

const source = () => screen.getByTestId('issue-source');
const results = () => screen.getByTestId('issue-results');
const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

/** The panel renders one tree or the other by width, and jsdom is narrow unless a test says otherwise. */
const stubWidth = (wide: boolean) => Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: wide, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

const choose = (button: string, item: string) => {
  fireEvent.click(screen.getByRole('button', { name: button }));
  fireEvent.click(screen.getByRole('menuitem', { name: item }));
};
const add = (what: string) => fireEvent.click(screen.getByRole('button', { name: `Add: ${what}` }));

describe('the detail of an issue from a document', () => {
  it('on a phone it is one column, in the order of the design: details, description, results, source', async () => {
    useAppStore.setState({ detailTask: ISSUE } as never);
    render(<TaskDetailPanel />);
    // The document is not shown inside the issue any more: it has its own page.
    expect(screen.queryByTestId('artifact-frame')).not.toBeInTheDocument();
    // And nothing waits behind a tab — the whole issue is in the column.
    expect(screen.queryByRole('tablist', { name: 'Issue sections' })).not.toBeInTheDocument();
    const description = screen.getByText('Description');
    const details = screen.getByTestId('detail-details');
    await within(results()).findByTestId('artifact-card');
    expect(follows(details, description)).toBe(true);
    expect(follows(description, results())).toBe(true);
    expect(follows(results(), source())).toBe(true);
  });

  it('on a desktop the fields move to the column on the right and the left keeps the writing', () => {
    stubWidth(true);
    useAppStore.setState({ detailTask: ISSUE } as never);
    render(<TaskDetailPanel />);
    expect(screen.queryByTestId('detail-details')).not.toBeInTheDocument();
    expect(follows(screen.getByText('Description'), results())).toBe(true);
    expect(follows(results(), source())).toBe(true);
    // The fields are there, just in the other column: status, assignee, priority, dates.
    expect(screen.getAllByRole('combobox').length).toBeGreaterThan(0);
  });

  it('says where it came from, and where it stands among that document\'s issues', async () => {
    useAppStore.setState({ detailTask: ISSUE } as never);
    render(<TaskDetailPanel />);
    const card = within(source()).getByTestId('artifact-card');
    expect(card).toHaveTextContent(PLAN.name);
    expect(await within(card).findByText(/HTML · 77 KB · published by Iris/)).toBeInTheDocument();
    const progress = await within(source()).findByTestId('issue-source-progress');
    expect(progress).toHaveTextContent('Issue 1 of 4 from this document · 1 of 4 done');
    expect(within(progress).getByTestId('progress-bar').children).toHaveLength(4);
    expect(within(progress).getByRole('button', { name: 'See the other 3' })).toBeInTheDocument();
  });

  it('opens the page of its source in place of the issue, from the card or from «See the other»', async () => {
    useAppStore.setState({ detailTask: ISSUE } as never);
    const { unmount } = render(<TaskDetailPanel />);
    fireEvent.click(within(source()).getByTestId('artifact-card'));
    expect(useAppStore.getState().artifactPage).toMatchObject({ id: PLAN.id, origin: { kind: 'issue', task: { id: ISSUE.id } } });
    expect(useAppStore.getState().detailTask).toBeNull();
    unmount();

    useAppStore.setState({ artifactPage: null, detailTask: ISSUE } as never);
    render(<TaskDetailPanel />);
    fireEvent.click(await within(source()).findByRole('button', { name: 'See the other 3' }));
    expect(useAppStore.getState().artifactPage?.id).toBe(PLAN.id);
  });

  it('lists what it produced below its description, each opening its page', async () => {
    useAppStore.setState({ detailTask: ISSUE } as never);
    render(<TaskDetailPanel />);
    const result = await within(results()).findByRole('button', { name: /informe\.md/ });
    expect(result).toHaveTextContent('Markdown · 1.2 KB · published by Fable');
    fireEvent.click(result);
    expect(useAppStore.getState().artifactPage).toMatchObject({ id: REPORT.id, origin: { kind: 'issue' } });
  });

  it('unlinks the source, and the keyboard stays in the dialog', async () => {
    useAppStore.setState({ detailTask: ISSUE } as never);
    render(<TaskDetailPanel />);
    choose(`More for ${PLAN.name}`, 'Unlink');
    await waitFor(() => expect(api.updateTask).toHaveBeenCalledWith('space-1', ISSUE.id, { sourceArtifactId: null }));
    await waitFor(() => expect(document.activeElement).toHaveTextContent('Source'));
    // With none, another can be chosen.
    act(() => useAppStore.setState({ detailTask: { ...ISSUE, sourceArtifactId: null, source: undefined } } as never));
    expect(source()).toHaveTextContent('No source document');
  });

  it('replaces the source with another of the space, and not with itself', async () => {
    useAppStore.setState({ detailTask: ISSUE } as never);
    render(<TaskDetailPanel />);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
    choose(`More for ${PLAN.name}`, 'Replace…');
    const select = screen.getByLabelText(/replace the source/i);
    expect(select).toHaveFocus();
    await within(select).findByRole('option', { name: WIREFRAME.name });
    expect(within(select).queryByRole('option', { name: PLAN.name })).not.toBeInTheDocument();
    fireEvent.change(select, { target: { value: WIREFRAME.id } });
    await waitFor(() => expect(api.updateTask).toHaveBeenCalledWith('space-1', ISSUE.id, { sourceArtifactId: WIREFRAME.id }));
    expect(screen.queryByLabelText(/replace the source/i)).not.toBeInTheDocument();
  });

  it.each([['the field', () => screen.getByLabelText(/replace the source/i)], ['Cancel', () => screen.getByRole('button', { name: 'Cancel' })]])('Escape on %s leaves it as it was, and the issue open', (_, at) => {
    useAppStore.setState({ detailTask: ISSUE } as never);
    render(<TaskDetailPanel />);
    choose(`More for ${PLAN.name}`, 'Replace…');
    fireEvent.keyDown(at(), { key: 'Escape' });
    expect(screen.queryByLabelText(/replace the source/i)).not.toBeInTheDocument();
    expect(useAppStore.getState().detailTask).not.toBeNull();
    expect(document.activeElement).toHaveTextContent('Source');
  });

  it('a viewer sees where it came from and what it made, and can add or unlink nothing', async () => {
    signIn('viewer');
    useAppStore.setState({ detailTask: ISSUE } as never);
    render(<TaskDetailPanel />);
    expect(within(source()).getByTestId('artifact-card')).toBeInTheDocument();
    expect(await within(results()).findByRole('button', { name: /informe\.md/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `More for ${PLAN.name}` })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add/ })).not.toBeInTheDocument();
  });
});

describe('the detail of an issue with no document', () => {
  it('has neither in sight, and offers both under the description', async () => {
    useAppStore.setState({ detailTask: BARE } as never);
    render(<TaskDetailPanel />);
    await waitFor(() => expect(api.listArtifacts).toHaveBeenCalled());
    expect(screen.queryByTestId('issue-source')).not.toBeInTheDocument();
    expect(results()).not.toBeVisible();
    add('Source document');
    expect(source()).toHaveTextContent('No source document');
    expect(within(source()).getByRole('button', { name: /upload/i })).toBeInTheDocument();
    expect(within(source()).getByLabelText(/link an artifact of this space/i)).toHaveFocus();
  });

  it('asks for the file of a result at once', () => {
    useAppStore.setState({ detailTask: BARE } as never);
    render(<TaskDetailPanel />);
    const asked = vi.spyOn(screen.getByTestId<HTMLInputElement>('artifact-result-input'), 'click');
    add('Result');
    expect(asked).toHaveBeenCalledOnce();
  });

  it('uploading a source links it', async () => {
    vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact: { ...WIREFRAME, id: 'art-3', name: 'plan.md' }, created: true, sameName: [] });
    useAppStore.setState({ detailTask: BARE } as never);
    render(<TaskDetailPanel />);
    add('Source document');
    const file = new File(['# Plan'], 'plan.md', { type: 'text/markdown' });
    fireEvent.change(screen.getByTestId('artifact-source-input'), { target: { files: [file] } });
    await waitFor(() => expect(api.uploadArtifact).toHaveBeenCalledWith('space-1', file, { taskId: BARE.id, as: 'source' }, expect.any(Function)));
    await waitFor(() => expect(useAppStore.getState().toast?.message).toBe('Linked plan.md.'));
  });

  it('Cancel takes the source away, unless one is on its way, which is linked all the same', () => {
    vi.mocked(api.uploadArtifact).mockImplementationOnce(() => new Promise(() => {}));
    useAppStore.setState({ detailTask: BARE } as never);
    render(<TaskDetailPanel />);
    add('Source document');
    fireEvent.click(within(source()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('issue-source')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add: Source document' })).toHaveFocus();

    add('Source document');
    fireEvent.change(screen.getByTestId('artifact-source-input'), { target: { files: [new File(['# Plan'], 'plan.md', { type: 'text/markdown' })] } });
    expect(within(source()).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    fireEvent.keyDown(within(source()).getByLabelText(/link an artifact/i), { key: 'Escape' });
    expect(source()).toBeInTheDocument();
  });

  it('a source that ends uploading does not take the keyboard from a comment being written', async () => {
    let uploaded: (answer: never) => void = () => {};
    vi.mocked(api.uploadArtifact).mockImplementationOnce(() => new Promise((resolve) => { uploaded = resolve; }));
    useAppStore.setState({ detailTask: BARE, detailLoaded: true } as never);
    render(<TaskDetailPanel />);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
    add('Source document');
    fireEvent.change(screen.getByTestId('artifact-source-input'), { target: { files: [new File(['# Plan'], 'plan.md', { type: 'text/markdown' })] } });
    const comment = screen.getByPlaceholderText(/comment/i);
    act(() => comment.focus());
    await act(async () => { uploaded({ artifact: { ...WIREFRAME, id: 'art-3', name: 'plan.md' }, created: true, sameName: [] } as never); });
    await waitFor(() => expect(useAppStore.getState().toast?.message).toBe('Linked plan.md.'));
    expect(comment).toHaveFocus();
  });

  it('a second result is not ignored in silence while another uploads', async () => {
    vi.mocked(api.uploadArtifact).mockClear();
    vi.mocked(api.uploadArtifact).mockImplementationOnce(() => new Promise(() => {}));
    useAppStore.setState({ detailTask: BARE } as never);
    render(<TaskDetailPanel />);
    const pick = (name: string) => fireEvent.change(screen.getByTestId('artifact-result-input'), { target: { files: [new File(['x'], name, { type: 'text/markdown' })] } });
    pick('one.md');
    pick('two.md');
    expect(useAppStore.getState().toast?.message).toMatch(/two\.md was not uploaded/);
    expect(api.uploadArtifact).toHaveBeenCalledOnce();
  });

  it('a file over 5 MB is not uploaded', () => {
    useAppStore.setState({ detailTask: BARE } as never);
    render(<TaskDetailPanel />);
    add('Source document');
    fireEvent.change(screen.getByTestId('artifact-source-input'), { target: { files: [new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.html')] } });
    expect(api.uploadArtifact).not.toHaveBeenCalled();
    expect(useAppStore.getState().toast?.message ?? '').toMatch(/5 MB/);
  });

  it('linking one of the space says so', async () => {
    useAppStore.setState({ detailTask: BARE } as never);
    render(<TaskDetailPanel />);
    add('Source document');
    const select = screen.getByLabelText(/link an artifact of this space/i);
    // The space's documents are only listed when someone reaches for them.
    fireEvent.focus(select);
    await waitFor(() => expect(screen.getByRole('option', { name: WIREFRAME.name })).toBeInTheDocument());
    fireEvent.change(select, { target: { value: WIREFRAME.id } });
    await waitFor(() => expect(api.updateTask).toHaveBeenCalledWith('space-1', BARE.id, { sourceArtifactId: WIREFRAME.id }));
    expect(useAppStore.getState().toast?.message ?? '').toMatch(/linked board-wireframe\.png/i);
  });
});

describe('what an upload of a result really did', () => {
  it('says so when those bytes are already another issue\'s result', async () => {
    vi.mocked(api.uploadArtifact).mockResolvedValue({
      artifact: { ...REPORT, resultOf: 'other-task' }, created: false, sameName: [], alreadyResultOf: { id: 'other-task' },
    });
    useAppStore.setState({ detailTask: BARE } as never);
    render(<TaskDetailPanel />);
    fireEvent.change(screen.getByTestId('artifact-result-input'), { target: { files: [new File(['a'], 'informe.md')] } });
    await waitFor(() => expect(api.uploadArtifact).toHaveBeenCalledWith('space-1', expect.any(File), { taskId: BARE.id, as: 'result' }, expect.any(Function)));
    await waitFor(() => expect(useAppStore.getState().toast?.type).toBe('error'));
    expect(useAppStore.getState().toast?.message ?? '').toMatch(/already the result of another issue/i);
  });

  it('warns, without alarming, when the name was already taken', async () => {
    vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact: REPORT, created: true, sameName: [{ id: 'art-9', createdAt: '' }] });
    useAppStore.setState({ detailTask: BARE } as never);
    render(<TaskDetailPanel />);
    fireEvent.change(screen.getByTestId('artifact-result-input'), { target: { files: [new File(['a'], 'informe.md')] } });
    await waitFor(() => expect(useAppStore.getState().toast?.type).toBe('success'));
    const message = useAppStore.getState().toast?.message ?? '';
    expect(message).toMatch(/Another document has that name/i);
    expect(message.length).toBeLessThan(90);
  });
});
