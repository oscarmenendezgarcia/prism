/**
 * Artifacts in the board: the band of the card that says where an issue came from, and the
 * «document first» detail: the document in the main pane, in a sandbox, with the issue beside.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { TaskCard } from '../../src/components/board/TaskCard';
import { TaskDetailPanel } from '../../src/components/board/TaskDetailPanel';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import type { Artifact, Task } from '../../src/types';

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
  uploadArtifact:     vi.fn(),
  getArtifactText:    vi.fn().mockResolvedValue('# Plan'),
  artifactContentUrl: vi.fn((spaceId: string, id: string, opts?: { download?: boolean }) => `/api/v1/spaces/${spaceId}/artifacts/${id}/content${opts?.download ? '?download=1' : ''}`),
}));

const STATUSES = [
  { id: 'todo', name: 'Todo', category: 'todo' as const },
  { id: 'done', name: 'Done', category: 'done' as const },
];

const SOURCE = { id: 'art-1', name: 'Prism · Artifacts por tarea.html', mime: 'text/html' };

const TASK: Task = {
  id: 'task-1', key: 'WEB-1', statusId: 'todo', category: 'todo', title: 'Base de artifacts', type: 'feature',
  createdAt: '2026-12-21T10:00:00.000Z', updatedAt: '2026-12-21T10:00:00.000Z',
};
const FROM_DOC: Task = { ...TASK, sourceArtifactId: SOURCE.id, source: SOURCE };

const RESULT: Artifact = {
  id: 'art-2', spaceId: 'space-1', name: 'informe.md', mime: 'text/markdown', size: 2048, sha256: 'x',
  view: 'markdown', createdBy: 'Iris', createdAt: '2026-12-21T11:00:00.000Z', resultOf: 'task-1',
};

const signIn = (role: 'viewer' | 'member') =>
  useAuthStore.setState({ status: { needsSetup: false, user: { id: 'me', name: 'Ana', email: 'a@example.com', role, active: true } }, failed: false } as never);

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({
    detailLoaded: true, epics: [], mutatingTaskIds: new Set<string>(), tasks: { todo: [TASK], done: [] },
    activeSpaceId: 'space-1', spaces: [{ id: 'space-1', name: 'Space', statuses: STATUSES, createdAt: '', updatedAt: '' }],
  } as never);
  useAuthStore.setState({ status: null } as never);
  vi.clearAllMocks();
  vi.mocked(api.listArtifacts).mockResolvedValue({ artifacts: [], used: 0, quota: 1 });
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

describe('the card', () => {
  it('says which document it came from, in a band at the top', () => {
    render(<TaskCard task={FROM_DOC} column="todo" />);
    const strip = screen.getByTestId('source-strip');
    expect(strip).toHaveTextContent('From Prism · Artifacts por tarea.html');
    expect(strip).toHaveAttribute('title', 'From Prism · Artifacts por tarea.html');
  });

  it('has no band without a source', () => {
    render(<TaskCard task={TASK} column="todo" />);
    expect(screen.queryByTestId('source-strip')).not.toBeInTheDocument();
  });
});

describe('the detail, document first', () => {
  it('shows the source as the main pane, in a frame without Prism\'s origin', () => {
    useAppStore.setState({ detailTask: FROM_DOC } as never);
    render(<TaskDetailPanel />);
    const pane = screen.getByTestId('artifact-pane');
    expect(pane).toHaveAccessibleName(`Source: ${SOURCE.name}`);
    const frame = within(pane).getByTestId('artifact-frame');
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    expect(frame.getAttribute('sandbox')).not.toMatch(/allow-same-origin|allow-top-navigation|allow-popups|allow-forms/);
    expect(frame).toHaveAttribute('src', '/api/v1/spaces/space-1/artifacts/art-1/content');
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
    // The issue is still all there, beside it.
    expect(screen.getByLabelText(/issue title/i)).toHaveValue('Base de artifacts');
  });

  it('on a phone, opens on the document, with the issue a tab away', () => {
    useAppStore.setState({ detailTask: FROM_DOC } as never);
    render(<TaskDetailPanel />);
    const tabs = screen.getAllByRole('tablist', { name: 'Issue sections' })[0];
    expect(within(tabs).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Document', 'Content', 'Details']);
    expect(within(tabs).getByRole('tab', { name: 'Document' })).toHaveAttribute('aria-selected', 'true');
  });

  it('without a document, the layout is the usual one, and Source invites to add one', async () => {
    useAppStore.setState({ detailTask: TASK } as never);
    render(<TaskDetailPanel />);
    expect(screen.queryByTestId('artifact-pane')).not.toBeInTheDocument();
    const tabs = screen.getByRole('tablist', { name: 'Issue sections' });
    expect(within(tabs).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Content', 'Details']);
    const fields = screen.getByTestId('artifact-fields');
    expect(within(fields).getByRole('button', { name: /upload/i })).toBeInTheDocument();
    expect(await within(fields).findByText(/what this issue produces/i)).toBeInTheDocument();
  });

  it('uploading a source links it, and opens it', async () => {
    vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact: { ...RESULT, id: 'art-3', name: 'plan.md', resultOf: null }, created: true, sameName: [] });
    useAppStore.setState({ detailTask: TASK } as never);
    render(<TaskDetailPanel />);
    const file = new File(['# Plan'], 'plan.md', { type: 'text/markdown' });
    fireEvent.change(screen.getByTestId('artifact-source-input'), { target: { files: [file] } });
    await waitFor(() => expect(api.uploadArtifact).toHaveBeenCalledWith('space-1', file, { taskId: 'task-1', as: 'source' }));
  });

  it('a file over 5 MB is not uploaded', async () => {
    useAppStore.setState({ detailTask: TASK } as never);
    render(<TaskDetailPanel />);
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.html');
    fireEvent.change(screen.getByTestId('artifact-source-input'), { target: { files: [big] } });
    expect(api.uploadArtifact).not.toHaveBeenCalled();
    expect(useAppStore.getState().toast?.message ?? '').toMatch(/5 MB/);
  });

  it('lists the results, opens one in place of the source, and goes back', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue({ artifacts: [RESULT], used: 0, quota: 1 });
    useAppStore.setState({ detailTask: FROM_DOC } as never);
    render(<TaskDetailPanel />);
    const row = await screen.findByRole('button', { name: /informe\.md/ });
    fireEvent.click(row);
    const pane = screen.getByTestId('artifact-pane');
    expect(pane).toHaveAccessibleName('Result: informe.md');
    expect(await within(pane).findByText('Plan')).toBeInTheDocument();
    fireEvent.click(within(pane).getByRole('button', { name: 'Back to the source' }));
    expect(screen.getByTestId('artifact-pane')).toHaveAccessibleName(`Source: ${SOURCE.name}`);
  });

  it('unlinks the source', async () => {
    useAppStore.setState({ detailTask: FROM_DOC } as never);
    render(<TaskDetailPanel />);
    fireEvent.click(screen.getByRole('button', { name: `Unlink ${SOURCE.name}` }));
    await waitFor(() => expect(api.updateTask).toHaveBeenCalledWith('space-1', 'task-1', { sourceArtifactId: null }));
  });

  it('a viewer sees the document and the results, and can add or unlink nothing', async () => {
    signIn('viewer');
    vi.mocked(api.listArtifacts).mockResolvedValue({ artifacts: [RESULT], used: 0, quota: 1 });
    useAppStore.setState({ detailTask: FROM_DOC } as never);
    render(<TaskDetailPanel />);
    expect(screen.getByTestId('artifact-pane')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /informe\.md/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /unlink/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId('artifact-result-input')).not.toBeInTheDocument();
  });
});
