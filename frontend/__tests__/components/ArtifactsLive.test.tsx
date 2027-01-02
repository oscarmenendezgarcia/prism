/**
 * What others do shows by itself on the page of a document, in the library and in an open issue,
 * with the poll of the board: and it takes nothing from whoever is reading.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ArtifactPage } from '../../src/components/artifacts/ArtifactPage';
import { ArtifactsView } from '../../src/components/artifacts/ArtifactsView';
import { IssueResults, IssueSource } from '../../src/components/artifacts/IssueArtifacts';
import { usePolling } from '../../src/hooks/usePolling';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import { CARDS, ISSUE, PLAN, PLAN_DETAIL, PLAN_V1_DETAIL, PLAN_V2, PLAN_V2_DETAIL, REPORT, SPACE, WIREFRAME, fresh } from '../helpers/artifacts';
import { onA } from '../helpers/device';
import type { ArtifactCard, ArtifactDetail } from '../../src/types';

vi.mock('../../src/api/client', async (original) => ({
  ...(await original<typeof api>()),
  getBoard: vi.fn(async () => null),
  getSpaces: vi.fn(async () => { throw new Error('offline'); }),
  getWaiting: vi.fn(async () => ({ waiting: [], total: 0 })),
  listArtifacts: vi.fn(),
  getArtifact: vi.fn(),
  getArtifactHtml: vi.fn(async () => '<h1>El plan</h1>'),
  getArtifactText: vi.fn(async () => ({ text: '# Informe', truncated: false })),
  uploadArtifact: vi.fn(),
}));

function Polling() {
  usePolling();
  return null;
}

const poll = () => act(() => vi.advanceTimersByTimeAsync(3000));
const show = async (ui: React.ReactElement) => {
  render(<><Polling />{ui}</>);
  // What it asks for arrives, and the page takes the keyboard, on the next frame.
  await act(() => vi.advanceTimersByTimeAsync(50));
};
const withCards = (tasks: ArtifactCard[]): ArtifactDetail => ({
  ...PLAN_DETAIL, cards: { tasks, done: tasks.filter((t) => t.category === 'done').length, total: tasks.length },
});
const NEW_CARD: ArtifactCard = { id: 'task-5', key: 'ART-5', title: 'Recién creada', category: 'todo', statusId: 'todo', assigned: null, results: [] };
const column = () => within(screen.getByRole('complementary', { name: 'Details' }));
const row = (name: RegExp) => column().getByRole('button', { name });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.clearAllMocks();
  onA('computer');
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], toast: null } as never);
  useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role: 'member' } } } as never);
  vi.mocked(api.getArtifact).mockResolvedValue(fresh(PLAN_DETAIL, '"one"'));
  vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [REPORT], used: 0, quota: 1 }, '"one"'));
});

afterEach(() => vi.useRealTimers());

describe('the page of a document, left open', () => {
  beforeEach(() => useAppStore.getState().openArtifact(PLAN.id, { kind: 'artifacts' }));

  it('shows a new issue, and what changes in the others, with the poll of the board', async () => {
    await show(<ArtifactPage />);
    expect(column().getByTestId('artifact-progress')).toHaveTextContent('1 of 4 done');

    const second = { ...CARDS[1], category: 'done' as const, statusId: 'done', assigned: 'Hefesto', results: [{ id: 'r', name: 'contrato.md' }] };
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(withCards([CARDS[0], second, CARDS[2], CARDS[3], NEW_CARD]), '"two"'));
    await poll();

    expect(api.getArtifact).toHaveBeenLastCalledWith('space-1', PLAN.id, '"one"');
    expect(column().getByTestId('artifact-progress')).toHaveTextContent('2 of 5 done');
    expect(row(/Recién creada/)).toBeInTheDocument();
    expect(row(/MCP y contrato/)).toHaveTextContent('ART-2 · Done · Hefesto · made contrato.md');
  });

  it('does not read or draw the document again, nor say the list out loud', async () => {
    await show(<ArtifactPage />);
    const frame = screen.getByTestId('artifact-frame');
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(withCards([...CARDS, NEW_CARD]), '"two"'));
    await poll();
    await poll();
    expect(row(/Recién creada/).closest('[role="status"], [aria-live]')).toBeNull();
    expect(screen.getByTestId('artifact-frame')).toBe(frame);
    expect(api.getArtifactHtml).toHaveBeenCalledTimes(1);
  });

  it('a new version is announced under the document, which stays, and one press opens it', async () => {
    await show(<ArtifactPage />);
    const frame = screen.getByTestId('artifact-frame');
    const regions = screen.getAllByRole('status').filter((el) => el.textContent === '');
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(PLAN_V1_DETAIL, '"two"'));
    await poll();

    const notice = screen.getByTestId('artifact-replaced');
    expect(notice).toHaveTextContent('Version 2 is here. This is still version 1.');
    // Where a screen reader was already listening, and after the document: it does not move.
    expect(regions.some((region) => region.contains(notice))).toBe(true);
    expect(frame.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('artifact-frame')).toBe(frame);

    vi.mocked(api.getArtifact).mockResolvedValue(fresh(PLAN_V2_DETAIL));
    fireEvent.click(within(notice).getByRole('button', { name: 'Open version 2' }));
    await poll();
    expect(useAppStore.getState().artifactPage?.id).toBe(PLAN_V2.id);
    expect(screen.queryByTestId('artifact-replaced')).toBeNull();
  });

  it('one that was already old when it was opened says so over the document', async () => {
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(PLAN_V1_DETAIL));
    await show(<ArtifactPage />);
    const notice = screen.getByTestId('artifact-replaced');
    expect(notice).toHaveTextContent('This is version 1. The last one is version 2.');
    expect(notice.compareDocumentPosition(screen.getByTestId('artifact-frame')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a file being chosen when another version arrives is not lost: whoever chose it is told', async () => {
    await show(<ArtifactPage />);
    const input = screen.getByTestId('artifact-version-input');
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(PLAN_V1_DETAIL, '"two"'));
    await poll();
    fireEvent.click(screen.getByTestId('more'));
    expect(screen.queryByRole('menuitem', { name: 'Upload new version' })).toBeNull();
    vi.mocked(api.uploadArtifact).mockRejectedValue(new Error('It was already replaced.'));
    fireEvent.change(input, { target: { files: [new File(['x'], 'plan.html')] } });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(useAppStore.getState().toast?.message).toBe('It was already replaced.');
  });

  it('the row with the keyboard keeps it when its issue goes to another status', async () => {
    await show(<ArtifactPage />);
    row(/Servir los bytes/).focus();
    const moved = { ...CARDS[3], category: 'done' as const, statusId: 'done' };
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(withCards([CARDS[0], CARDS[1], CARDS[2], moved]), '"two"'));
    await poll();
    expect(row(/Servir los bytes/)).toHaveTextContent('Done');
    expect(row(/Servir los bytes/)).toHaveFocus();
  });

  it('the sheet of the phone stays open while its list changes', async () => {
    onA('phone');
    await show(<ArtifactPage />);
    fireEvent.click(screen.getByTestId('artifact-links-bar'));
    const sheet = screen.getByRole('dialog', { name: 'Details' });
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(withCards([...CARDS, NEW_CARD]), '"two"'));
    await poll();
    expect(screen.getByRole('dialog', { name: 'Details' })).toBe(sheet);
    expect(within(sheet).getByRole('button', { name: /Recién creada/ })).toBeInTheDocument();
  });

  it('without the network it keeps what it had, and goes on when it comes back', async () => {
    await show(<ArtifactPage />);
    vi.mocked(api.getArtifact).mockRejectedValue(new Error('Failed to fetch'));
    await poll();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(column().getByTestId('artifact-progress')).toHaveTextContent('1 of 4 done');
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(withCards([...CARDS, NEW_CARD]), '"two"'));
    await poll();
    expect(column().getByTestId('artifact-progress')).toHaveTextContent('1 of 5 done');
  });

  it('deleted by someone, says so and offers the way back, with nothing left to press on it', async () => {
    onA('phone');
    await show(<ArtifactPage />);
    fireEvent.click(screen.getByTestId('artifact-links-bar'));
    vi.mocked(api.getArtifact).mockRejectedValue(new api.ApiError('Not found', 404, 'ARTIFACT_NOT_FOUND'));
    await poll();
    expect(screen.getByRole('alert')).toHaveTextContent('This artifact was deleted.');
    expect(screen.getByTestId('artifact-page')).not.toHaveAttribute('inert');
    expect(screen.queryByTestId('artifact-frame')).toBeNull();
    expect(screen.queryByRole('link', { name: /Download/ })).toBeNull();
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Back to Artifacts' }));
    expect(useAppStore.getState().artifactPage).toBeNull();
  });

  it('opened without the network, says so and opens by itself when it comes back', async () => {
    vi.mocked(api.getArtifact).mockRejectedValue(new Error('Failed to fetch'));
    await show(<ArtifactPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('This artifact could not be opened.');
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(PLAN_DETAIL));
    await poll();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('artifact-frame')).toBeInTheDocument();
  });

  it('replaced while it was closed, it is an old one when it is opened again', async () => {
    await show(<ArtifactPage />);
    act(() => useAppStore.getState().closeArtifact());
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(PLAN_V1_DETAIL, '"two"'));
    act(() => useAppStore.getState().openArtifact(PLAN.id, { kind: 'artifacts' }));
    await poll();
    expect(screen.getByTestId('artifact-replaced')).toHaveTextContent('This is version 1. The last one is version 2.');
  });

  it('closed, asks for nothing', async () => {
    await show(<ArtifactPage />);
    act(() => useAppStore.getState().closeArtifact());
    vi.mocked(api.getArtifact).mockClear();
    await poll();
    expect(api.getArtifact).not.toHaveBeenCalled();
  });
});

describe('the library, left open', () => {
  it('lists what others add, and rests while the page of one covers it', async () => {
    await show(<ArtifactsView />);
    expect(screen.getAllByTestId('artifact-row')).toHaveLength(1);
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [WIREFRAME, REPORT], used: 0, quota: 1 }, '"two"'));
    await poll();
    expect(api.listArtifacts).toHaveBeenLastCalledWith('space-1', undefined, '"one"');
    expect(screen.getAllByTestId('artifact-row')).toHaveLength(2);

    act(() => useAppStore.setState({ artifactPage: { id: PLAN.id, origin: { kind: 'artifacts' } } }));
    vi.mocked(api.listArtifacts).mockClear();
    await poll();
    expect(api.listArtifacts).not.toHaveBeenCalled();
    expect(screen.getAllByTestId('artifact-row')).toHaveLength(2);
    // Back from it, at once.
    act(() => useAppStore.setState({ artifactPage: null }));
    expect(api.listArtifacts).toHaveBeenCalledTimes(1);
  });
});

describe('an issue, left open', () => {
  const props = { spaceId: 'space-1', task: ISSUE, canEdit: false, onChanged: vi.fn(), onOpen: vi.fn(), asked: false, onUnlinked: vi.fn(), onLeave: vi.fn() };

  it('shows a result an agent adds, which does not touch the issue itself', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [], used: 0, quota: 1 }, '"one"'));
    await show(<IssueResults {...props} />);
    expect(screen.getByTestId('issue-results')).not.toBeVisible();
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [REPORT], used: 0, quota: 1 }, '"two"'));
    await poll();
    expect(screen.getByRole('button', { name: /informe\.md/ })).toBeInTheDocument();
  });

  it('does not say that it produced nothing when that could not be read', async () => {
    vi.mocked(api.listArtifacts).mockRejectedValue(new Error('Failed to fetch'));
    await show(<IssueResults {...props} />);
    expect(screen.getByText('The results could not be loaded yet.')).toBeInTheDocument();
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [REPORT], used: 0, quota: 1 }));
    await poll();
    expect(screen.getByRole('button', { name: /informe\.md/ })).toBeInTheDocument();
  });

  it('shows how the other issues of its document go', async () => {
    await show(<IssueSource {...props} />);
    expect(screen.getByTestId('issue-source-progress')).toHaveTextContent('1 of 4 done');
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(withCards([...CARDS, NEW_CARD]), '"two"'));
    await poll();
    expect(screen.getByTestId('issue-source-progress')).toHaveTextContent('1 of 5 done');
  });
});
