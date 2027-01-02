/**
 * Versions of a document: its page lists them, an old one says it was replaced, and a new one can
 * be uploaded. An issue and its card show the document as it is now.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ArtifactPage } from '../../src/components/artifacts/ArtifactPage';
import { ArtifactsView } from '../../src/components/artifacts/ArtifactsView';
import { IssueResults, IssueSource } from '../../src/components/artifacts/IssueArtifacts';
import { TaskCard } from '../../src/components/board/TaskCard';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import { DETAILS, ISSUE, PLAN, PLAN_V1_DETAIL, PLAN_V2, PLAN_V2_DETAIL, REPORT, SPACE, fresh } from '../helpers/artifacts';
import { onA } from '../helpers/device';
import type { Task } from '../../src/types';

vi.mock('../../src/api/client', async (original) => ({
  ...(await original<typeof api>()),
  getBoard: vi.fn(async () => null),
  listArtifacts: vi.fn(),
  getArtifact: vi.fn(),
  getArtifactHtml: vi.fn(async () => '<h1>El plan</h1>'),
  getArtifactText: vi.fn(async () => ({ text: '# Informe', truncated: false })),
  uploadArtifact: vi.fn(),
}));

const signIn = (role: 'viewer' | 'member') => useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role } } } as never);
/** Came from the first version of a plan that has a second one. */
const FROM_V1: Task = { ...ISSUE, source: { ...ISSUE.source!, version: 1, replacedBy: { id: PLAN_V2.id, name: PLAN_V2.name, version: 2 } } };

beforeEach(() => {
  vi.clearAllMocks();
  onA('computer');
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], toast: null } as never);
  signIn('member');
  const details = { ...DETAILS, [PLAN.id]: PLAN_V1_DETAIL, [PLAN_V2.id]: PLAN_V2_DETAIL };
  vi.mocked(api.getArtifact).mockImplementation((_space: string, id: string) => Promise.resolve(fresh(details[id])));
});

const openPage = async (id: string) => {
  useAppStore.getState().openArtifact(id, { kind: 'artifacts' });
  render(<ArtifactPage />);
  return within(await screen.findByTestId('artifact-versions'));
};
const pageId = () => useAppStore.getState().artifactPage?.id;

describe('the page of a document with versions', () => {
  it('lists them, the last one first, and opens each', async () => {
    const versions = await openPage(PLAN_V2.id);
    const rows = versions.getAllByRole('listitem').map((row) => row.textContent);
    expect(rows[0]).toMatch(/^v2Hefesto.*Last$/);
    expect(rows[1]).toMatch(/^v1Iris/);
    expect(versions.getByRole('button', { name: /^v2/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.queryByTestId('artifact-replaced')).toBeNull();
    fireEvent.click(versions.getByRole('button', { name: /^v1/ }));
    expect(pageId()).toBe(PLAN.id);
  });

  it('an old one says so and goes to the last, and cannot be followed by another', async () => {
    const versions = await openPage(PLAN.id);
    expect(screen.getByTestId('artifact-replaced')).toHaveTextContent('This is version 1. The last one is version 2.');
    expect(screen.getByText(/^v1 · HTML/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('more'));
    expect(screen.queryByRole('menuitem', { name: 'Upload new version' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Open version 2' }));
    expect(pageId()).toBe(PLAN_V2.id);
    await waitFor(() => expect(screen.getByTestId('artifact-page')).toHaveFocus());
  });

  it('a new version follows the last, and its page opens', async () => {
    await openPage(PLAN_V2.id);
    const file = new File(['<h1>v3</h1>'], 'plan.html');
    const third = { ...PLAN_V2, id: 'art-plan-3', version: 3 };
    vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact: third, created: true, sameName: [] });
    vi.mocked(api.getArtifact).mockResolvedValue(fresh({ ...PLAN_V2_DETAIL, id: third.id, version: 3 }));
    fireEvent.change(screen.getByTestId('artifact-version-input'), { target: { files: [file] } });
    await waitFor(() => expect(pageId()).toBe(third.id));
    expect(api.uploadArtifact).toHaveBeenCalledWith('space-1', file, { replaces: PLAN_V2.id }, expect.any(Function));
    expect(useAppStore.getState().toast?.message).toContain('Uploaded version 3 of this document.');
  });

  it('its «…» asks for the file, and says how far it has got while it goes up', async () => {
    await openPage(PLAN_V2.id);
    const input = screen.getByTestId('artifact-version-input');
    const asked = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByTestId('more'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Upload new version' }));
    expect(asked).toHaveBeenCalledOnce();
    let report: (percent: number) => void = () => {};
    vi.mocked(api.uploadArtifact).mockImplementation((_space, _file, _options, onProgress) => { report = onProgress!; return new Promise(() => {}); });
    fireEvent.change(input, { target: { files: [new File(['x'], 'plan.html')] } });
    await act(async () => report(40));
    expect(screen.getByRole('button', { name: 'Uploading… 40%' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('more'));
    expect(screen.getByRole('menuitem', { name: 'Upload new version' })).toBeDisabled();
  });

  it('whoever leaves while it uploads is not brought back', async () => {
    await openPage(PLAN_V2.id);
    let finish: (answer: Awaited<ReturnType<typeof api.uploadArtifact>>) => void = () => {};
    vi.mocked(api.uploadArtifact).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    fireEvent.change(screen.getByTestId('artifact-version-input'), { target: { files: [new File(['x'], 'plan.html')] } });
    act(() => useAppStore.getState().closeArtifact());
    await act(async () => finish({ artifact: { ...PLAN_V2, id: 'art-plan-3', version: 3 }, created: true, sameName: [] }));
    expect(useAppStore.getState().toast?.message).toContain('Uploaded version 3');
    expect(pageId()).toBeUndefined();
  });

  it('one refused because another came first says so, and the page shows that it was replaced', async () => {
    await openPage(PLAN_V2.id);
    vi.mocked(api.uploadArtifact).mockRejectedValue(new Error('It was already replaced.'));
    vi.mocked(api.getArtifact).mockResolvedValue(fresh({ ...PLAN_V2_DETAIL, replacedBy: { ...PLAN_V1_DETAIL.replacedBy!, id: 'art-plan-3', version: 3 } }));
    fireEvent.change(screen.getByTestId('artifact-version-input'), { target: { files: [new File(['x'], 'plan.html')] } });
    await waitFor(() => expect(useAppStore.getState().toast?.message).toBe('It was already replaced.'));
    expect(await screen.findByTestId('artifact-replaced')).toHaveTextContent('Version 3 is here. This is still version 2.');
    expect(pageId()).toBe(PLAN_V2.id);
  });

  it('a viewer sees them, and adds none; of a document with one there is nothing to see', async () => {
    signIn('viewer');
    await openPage(PLAN_V2.id);
    expect(screen.queryByTestId('artifact-version-input')).toBeNull();
    act(() => useAppStore.getState().openArtifact(REPORT.id, { kind: 'artifacts' }));
    await screen.findByRole('heading', { name: 'informe' });
    expect(screen.queryByTestId('artifact-versions')).toBeNull();
  });
});

describe('where the document shows', () => {
  const props = { spaceId: 'space-1', canEdit: false, onChanged: vi.fn() };

  it('the library says which version it is, from the second on', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [PLAN_V2, REPORT], used: 0, quota: 1 }));
    render(<ArtifactsView />);
    const [plan, report] = await screen.findAllByTestId('artifact-row');
    expect(plan).toHaveTextContent('v2 · HTML');
    expect(report.textContent).not.toMatch(/v1/);
  });

  it('an issue shows its source as it is now, and the version it came from', async () => {
    const onOpen = vi.fn();
    render(<IssueSource {...props} task={FROM_V1} onOpen={onOpen} />);
    await waitFor(() => expect(screen.getByTestId('artifact-card')).toHaveTextContent('v2 · HTML · 80 KB · published by Hefesto'));
    fireEvent.click(screen.getByTestId('artifact-card'));
    expect(onOpen).toHaveBeenLastCalledWith(PLAN_V2.id);
    expect(screen.getByTestId('own-version')).toHaveTextContent('This issue came from version 1');
    fireEvent.click(screen.getByRole('button', { name: 'Open version 1' }));
    expect(onOpen).toHaveBeenLastCalledWith(PLAN.id);
  });

  it('what an issue made, replaced later by another, shows the last one and the one it made', async () => {
    const onOpen = vi.fn();
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [{ ...PLAN, replacedBy: PLAN_V1_DETAIL.replacedBy }], used: 0, quota: 1 }));
    render(<IssueResults {...props} task={ISSUE} onOpen={onOpen} />);
    fireEvent.click(await screen.findByTestId('artifact-card'));
    expect(onOpen).toHaveBeenLastCalledWith(PLAN_V2.id);
    expect(screen.getByTestId('own-version')).toHaveTextContent('This issue made version 1');
  });

  it('the card of the board opens the last version of its source and of its result', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [{ ...PLAN, replacedBy: PLAN_V1_DETAIL.replacedBy }], used: 0, quota: 1 }));
    render(<TaskCard task={FROM_V1} column="done" />);
    fireEvent.click(screen.getByTestId('card-source'));
    expect(pageId()).toBe(PLAN_V2.id);
    act(() => useAppStore.setState({ artifactPage: null }));
    fireEvent.click(screen.getByTestId('card-results'));
    await waitFor(() => expect(pageId()).toBe(PLAN_V2.id));
  });
});
