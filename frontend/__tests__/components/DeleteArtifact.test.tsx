/**
 * Deleting a document, from its page or from the library: what the dialog says before, who is
 * offered it (the server says), and what is on screen after. One that issues come from only says which they are.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ArtifactPage } from '../../src/components/artifacts/ArtifactPage';
import { ArtifactsView } from '../../src/components/artifacts/ArtifactsView';
import { useAppStore } from '../../src/stores/useAppStore';
import * as api from '../../src/api/client';
import { ISSUE, PLAN, PLAN_DETAIL, PLAN_V1_DETAIL, PLAN_V2, REPORT, REPORT_DETAIL, SPACE, WIREFRAME, WIREFRAME_DETAIL, fresh } from '../helpers/artifacts';
import type { ArtifactDetail, ArtifactOrigin } from '../../src/types';

vi.mock('../../src/api/client', async (original) => ({
  ...(await original<typeof api>()),
  listArtifacts: vi.fn(),
  getArtifact: vi.fn(),
  deleteArtifact: vi.fn(),
  getTaskForPanel: vi.fn(async () => null),
  getArtifactHtml: vi.fn(async () => '<h1>El plan</h1>'),
  getArtifactText: vi.fn(async () => ({ text: '# Informe', truncated: false })),
}));

const answerWith = (detail: ArtifactDetail) => vi.mocked(api.getArtifact).mockResolvedValue(fresh(detail));
const dialog = () => screen.getByRole('alertdialog');
const confirm = () => within(dialog()).getByRole('button', { name: 'Delete' });
const toast = () => useAppStore.getState().toast?.message;

/** The page of a document, and its dialog once it knows what goes. */
async function askOnPage(detail: ArtifactDetail, origin: ArtifactOrigin = { kind: 'artifacts' }) {
  answerWith(detail);
  useAppStore.getState().openArtifact(detail.id, origin);
  render(<ArtifactPage />);
  const bin = await screen.findByRole('button', { name: `Delete ${detail.name}` });
  // It takes the keyboard on the frame after it opens.
  await waitFor(() => expect(screen.getByTestId('artifact-page')).toHaveFocus());
  bin.focus();
  fireEvent.click(bin);
  if (detail.cards.total === 0) await waitFor(() => expect(confirm()).not.toHaveAttribute('aria-disabled'));
}

const NO_CARDS = { tasks: [], done: 0, total: 0 };
const [V2, V1] = PLAN_V1_DETAIL.versions;

beforeEach(() => {
  vi.clearAllMocks();
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], toast: null } as never);
  vi.mocked(api.deleteArtifact).mockResolvedValue({ deleted: WIREFRAME, versions: 1 });
  vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [PLAN, REPORT, WIREFRAME], used: 0, quota: 1 }));
});

describe('from its page', () => {
  it('says what goes and that it does not come back, deletes it, and goes back to the library', async () => {
    await askOnPage(WIREFRAME_DETAIL);
    expect(dialog()).toHaveAccessibleName(`Delete “${WIREFRAME.name}”?`);
    expect(dialog()).toHaveAccessibleDescription('This will permanently delete the document. This action cannot be undone.');
    fireEvent.click(confirm());
    await waitFor(() => expect(useAppStore.getState().artifactPage).toBeNull());
    expect(api.deleteArtifact).toHaveBeenCalledWith('space-1', WIREFRAME.id);
    expect(toast()).toBe(`${WIREFRAME.name} deleted`);
  });

  it('opened from an issue, goes back to it', async () => {
    await askOnPage(REPORT_DETAIL, { kind: 'issue', task: ISSUE });
    fireEvent.click(confirm());
    await waitFor(() => expect(useAppStore.getState().detailTask?.id).toBe(ISSUE.id));
  });

  it('all its versions go, also from the page of an old one, and it names the issues they are the result of', async () => {
    const producer = (key: string) => ({ ...REPORT.producer!, id: key, key });
    await askOnPage({ ...PLAN_V1_DETAIL, cards: NO_CARDS, versions: [{ ...V2, producer: producer('ART-7') }, { ...V1, producer: producer('ART-1') }] });
    expect(dialog()).toHaveAccessibleDescription(/^This will permanently delete the document with its 2 versions\. This action cannot be undone\./);
    expect(dialog()).toHaveAccessibleDescription(/Result of ART-7 and ART-1\. The issues stay\.$/);
    fireEvent.click(confirm());
    // By its last version: the server refuses if there is one that was not seen here.
    await waitFor(() => expect(api.deleteArtifact).toHaveBeenCalledWith('space-1', PLAN_V2.id));
  });

  it('one that issues come from is not deleted: it says which, and each opens', async () => {
    await askOnPage(PLAN_DETAIL);
    expect(dialog()).toHaveAccessibleName(`“${PLAN.name}” cannot be deleted`);
    expect(dialog()).toHaveTextContent('4 issues come from it. Open each one and unlink its source first.');
    expect(within(dialog()).queryByRole('button', { name: 'Delete' })).toBeNull();
    await waitFor(() => expect(within(dialog()).getAllByTestId('artifact-issue')).toHaveLength(4));
    fireEvent.click(within(dialog()).getByRole('button', { name: /MCP y contrato/ }));
    expect(useAppStore.getState().detailTask?.key).toBe('ART-2');
    // And closing the issue comes back to the document.
    expect(useAppStore.getState().detailFromArtifact?.id).toBe(PLAN.id);
  });

  it('when an issue is made from it meanwhile, the server refuses and the dialog says why', async () => {
    await askOnPage({ ...PLAN_DETAIL, cards: NO_CARDS });
    vi.mocked(api.deleteArtifact).mockRejectedValue(new api.ApiError('It cannot be deleted while issues come from it: ART-1.', 409, 'ARTIFACT_IN_USE'));
    answerWith(PLAN_DETAIL);
    fireEvent.click(confirm());
    await waitFor(() => expect(dialog()).toHaveAccessibleName(`“${PLAN.name}” cannot be deleted`));
    expect(toast()).toBe('It cannot be deleted while issues come from it: ART-1.');
    expect(useAppStore.getState().artifactPage?.id).toBe(PLAN.id);
  });

  it('whoever went to another document while it was deleted stays there', async () => {
    await askOnPage(WIREFRAME_DETAIL);
    let done!: () => void;
    vi.mocked(api.deleteArtifact).mockReturnValue(new Promise((resolve) => { done = () => resolve({ deleted: WIREFRAME, versions: 1 }); }));
    fireEvent.click(confirm());
    useAppStore.getState().openArtifact(REPORT.id, { kind: 'artifacts' });
    done();
    await waitFor(() => expect(toast()).toBe(`${WIREFRAME.name} deleted`));
    expect(useAppStore.getState().artifactPage?.id).toBe(REPORT.id);
  });

  it('when someone deletes it first, the dialog says so', async () => {
    await askOnPage(WIREFRAME_DETAIL);
    const gone = new api.ApiError('Not found', 404, 'ARTIFACT_NOT_FOUND');
    vi.mocked(api.deleteArtifact).mockRejectedValue(gone);
    vi.mocked(api.getArtifact).mockRejectedValue(gone);
    fireEvent.click(confirm());
    await waitFor(() => expect(dialog()).toHaveTextContent('Someone has already deleted it.'));
    fireEvent.click(confirm());
    expect(api.deleteArtifact).toHaveBeenCalledTimes(1);
  });

  it('when someone else adds a version meanwhile, only an admin can delete it, and the dialog says so', async () => {
    await askOnPage(WIREFRAME_DETAIL);
    vi.mocked(api.deleteArtifact).mockRejectedValue(new api.ApiError('Someone else uploaded some of its versions, so only an admin can delete it.', 403, 'FORBIDDEN'));
    answerWith({ ...WIREFRAME_DETAIL, canDelete: false });
    confirm().focus();
    fireEvent.click(confirm());
    await waitFor(() => expect(dialog()).toHaveAccessibleName(`“${WIREFRAME.name}” cannot be deleted`));
    expect(dialog()).toHaveAccessibleDescription('Someone else uploaded some of its versions, so only an admin can delete it.');
    expect(within(dialog()).queryByRole('button', { name: 'Delete' })).toBeNull();
    // Delete went away with the keyboard in it.
    await waitFor(() => expect(within(dialog()).getByRole('button', { name: 'Close' })).toHaveFocus());
  });

  it('whoever may not is not offered it', async () => {
    answerWith({ ...WIREFRAME_DETAIL, canDelete: false });
    useAppStore.getState().openArtifact(WIREFRAME.id, { kind: 'artifacts' });
    render(<ArtifactPage />);
    await screen.findByRole('link', { name: `Download ${WIREFRAME.name}` });
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  });
});

describe('from the library', () => {
  const ask = async (name: string) => fireEvent.click(await screen.findByRole('button', { name: `Delete ${name}` }));

  it('deletes it without opening it, and the list goes on without it', async () => {
    answerWith(WIREFRAME_DETAIL);
    render(<ArtifactsView />);
    await ask(WIREFRAME.name);
    expect(useAppStore.getState().artifactPage).toBeNull();
    await waitFor(() => expect(confirm()).not.toHaveAttribute('aria-disabled'));
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [PLAN, REPORT], used: 0, quota: 1 }));
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.getAllByTestId('artifact-row')).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('nothing can be deleted before it is known what goes with it', async () => {
    vi.mocked(api.getArtifact).mockRejectedValue(new Error('offline'));
    render(<ArtifactsView />);
    await ask(REPORT.name);
    await waitFor(() => expect(dialog()).toHaveTextContent('Prism could not check what uses it.'));
    fireEvent.click(confirm());
    expect(api.deleteArtifact).not.toHaveBeenCalled();
  });

  it('says so when someone deleted it before', async () => {
    vi.mocked(api.getArtifact).mockRejectedValue(new api.ApiError('Not found', 404, 'ARTIFACT_NOT_FOUND'));
    render(<ArtifactsView />);
    await ask(REPORT.name);
    await waitFor(() => expect(dialog()).toHaveTextContent('Someone has already deleted it.'));
  });

  it('is offered in the rows of what they may delete', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [PLAN, { ...REPORT, canDelete: false }], used: 0, quota: 1 }));
    render(<ArtifactsView />);
    await waitFor(() => expect(screen.getAllByTestId('artifact-row')).toHaveLength(2));
    expect(screen.getAllByRole('button', { name: /^Delete/ }).map((b) => b.getAttribute('aria-label'))).toEqual([`Delete ${PLAN.name}`]);
  });

  it('with nothing they may delete, there is no column for it', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [PLAN, REPORT].map((a) => ({ ...a, canDelete: false })), used: 0, quota: 1 }));
    render(<ArtifactsView />);
    await waitFor(() => expect(screen.getAllByTestId('artifact-row')).toHaveLength(2));
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Delete' })).toBeNull();
  });
});
