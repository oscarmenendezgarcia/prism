/**
 * The library of a space: its artifacts with how each is linked, filtered by that, uploaded to,
 * and each opening its page. And the view that holds it, next to Board and List.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ArtifactsView } from '../../src/components/artifacts/ArtifactsView';
import { FilterBar } from '../../src/components/layout/FilterBar';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import { PLAN, REPORT, SPACE, WIREFRAME, fresh } from '../helpers/artifacts';

vi.mock('../../src/api/client', () => ({
  getUsers:       vi.fn().mockResolvedValue([]),
  listArtifacts:  vi.fn(),
  uploadArtifact: vi.fn(),
}));

const signIn = (role: 'viewer' | 'member') =>
  useAuthStore.setState({ status: { needsSetup: false, user: { id: 'me', name: 'Ana', email: 'a@example.com', role, active: true } }, failed: false } as never);

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], view: 'artifacts' } as never);
  useAuthStore.setState({ status: null } as never);
  vi.clearAllMocks();
  vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [PLAN, REPORT, WIREFRAME], used: 164 * 1024, quota: 1 }));
});

const table = () => screen.getByRole('table');
const rows = () => within(table()).getAllByTestId('artifact-row');

describe('the library', () => {
  it('lists each file with its kind and size, how it is linked, who added it and when', async () => {
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(within(table()).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['File', 'Linked issues', 'Added by', 'Added', 'Delete']);
    const [plan, report, wire] = rows();
    expect(plan).toHaveTextContent('HTML · 77 KB');
    expect(within(plan).getByTestId('link-summary')).toHaveTextContent('1 of 4 done');
    expect(within(plan).getByTestId('progress-bar').children).toHaveLength(4);
    expect(plan).toHaveTextContent('Iris');
    expect(within(report).getByTestId('link-summary')).toHaveTextContent('Result ofART-1Base: artifacts del espacio');
    expect(within(wire).getByTestId('link-summary')).toHaveTextContent('Not linked');
    expect(screen.getByTestId('artifacts-total')).toHaveTextContent('3 files · 164 KB');
  });

  it('filters by how they are linked, each chip saying how many', async () => {
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    const chips = screen.getByRole('group', { name: 'Show' });
    expect(within(chips).getAllByRole('button').map((b) => b.textContent)).toEqual(['All3', 'Sources1', 'Results1', 'Not linked1']);

    fireEvent.click(screen.getByTestId('artifacts-filter-sources'));
    expect(screen.getByTestId('artifacts-filter-sources')).toHaveAttribute('aria-pressed', 'true');
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining(PLAN.name)]);
    fireEvent.click(screen.getByTestId('artifacts-filter-results'));
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining(REPORT.name)]);
    fireEvent.click(screen.getByTestId('artifacts-filter-unlinked'));
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining(WIREFRAME.name)]);
  });

  it('opens the page of a file, from the library, by a click on its row or its name', async () => {
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    fireEvent.click(rows()[1]);
    expect(useAppStore.getState().artifactPage).toEqual({ id: REPORT.id, origin: { kind: 'artifacts' } });

    useAppStore.setState({ artifactPage: null });
    fireEvent.click(within(rows()[0]).getByRole('button', { name: PLAN.name }));
    expect(useAppStore.getState().artifactPage?.id).toBe(PLAN.id);
  });

  it('on a phone, each file is an item with its name, its meta and how it is linked', async () => {
    render(<ArtifactsView />);
    const list = await screen.findByRole('list', { name: 'Artifacts' });
    const items = within(list).getAllByTestId('artifact-item');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('HTML · 77 KB · Iris');
    expect(items[0]).toHaveTextContent('1 of 4 done');
    fireEvent.click(items[2]);
    expect(useAppStore.getState().artifactPage?.id).toBe(WIREFRAME.id);
  });

  it('uploads a file through the same path as an issue, and lists it', async () => {
    vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact: { ...WIREFRAME, id: 'art-new', name: 'nuevo.md' }, created: true, sameName: [] });
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    const file = new File(['# Nuevo'], 'nuevo.md', { type: 'text/markdown' });
    fireEvent.change(screen.getByTestId('artifacts-upload-input'), { target: { files: [file] } });
    await waitFor(() => expect(api.uploadArtifact).toHaveBeenCalledWith('space-1', file, undefined, expect.any(Function)));
    await waitFor(() => expect(api.listArtifacts).toHaveBeenCalledTimes(2));
    expect(useAppStore.getState().toast?.message).toBe('Uploaded nuevo.md.');
  });

  it('refuses a file over 5 MB before sending it', async () => {
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    fireEvent.change(screen.getByTestId('artifacts-upload-input'), { target: { files: [new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.html')] } });
    expect(api.uploadArtifact).not.toHaveBeenCalled();
    expect(useAppStore.getState().toast?.message ?? '').toMatch(/5 MB/);
  });

  it('a viewer cannot upload', async () => {
    signIn('viewer');
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.queryByRole('button', { name: /upload/i })).not.toBeInTheDocument();
  });

  it('says what it is for when the space has none', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [], used: 0, quota: 1 }));
    render(<ArtifactsView />);
    expect(await screen.findByTestId('artifacts-empty')).toHaveTextContent('No artifacts in this space yet');
  });
});

describe('the view switcher', () => {
  it('offers Artifacts next to Board and List, and the library has no issue filters', () => {
    useAppStore.setState({ view: 'board' } as never);
    render(<FilterBar />);
    expect(within(screen.getByRole('group', { name: 'View' })).getAllByRole('button').map((b) => b.dataset.testid)).toEqual(['view-board', 'view-list', 'view-artifacts']);
    expect(screen.getByTestId('filter-button')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('view-artifacts'));
    expect(useAppStore.getState().view).toBe('artifacts');
    expect(screen.getByTestId('view-artifacts')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('filter-button')).not.toBeInTheDocument();
  });
});
