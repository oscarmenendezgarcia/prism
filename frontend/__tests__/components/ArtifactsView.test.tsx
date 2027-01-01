/**
 * The library of a space: its artifacts under the issue that made each, found by their words and by their
 * kind, uploaded to, and each opening its page. And the view that holds it, next to Board and List.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ArtifactsView } from '../../src/components/artifacts/ArtifactsView';
import { FilterBar } from '../../src/components/layout/FilterBar';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import { PLAN, REPORT, SPACE, WIREFRAME, fresh } from '../helpers/artifacts';
import type { ArtifactListItem } from '../../src/types';

vi.mock('../../src/api/client', () => ({
  getUsers:       vi.fn().mockResolvedValue([]),
  listArtifacts:  vi.fn(),
  uploadArtifact: vi.fn(),
  getSavedFilters: vi.fn(), getLabels: vi.fn(), getIssuePeople: vi.fn(),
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
const names = () => rows().map((row) => within(row).getAllByRole('button')[0].textContent);
const field = () => screen.getByRole('searchbox');
const look = (query: string) => fireEvent.change(field(), { target: { value: query } });

describe('the library', () => {
  it('lists each file with its issue, its kind and size, who added it and when', async () => {
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(within(table()).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Issue', 'File', 'Added by', 'Added', 'Delete']);
    const [plan, report, wire] = rows();
    expect(plan).toHaveTextContent('HTML · 77 KB · 1 of 4 done');
    expect(plan).toHaveTextContent('Iris');
    expect([plan, report, wire].map((row) => within(row).getByRole('rowheader').textContent)).toEqual(['No issue', 'Base: artifacts del espacioART-1, Done', 'No issue']);
    expect(screen.getByTestId('artifacts-total')).toHaveTextContent('3 files · 164 KB');
  });

  it('shows one kind at a time, each chip saying how many there are', async () => {
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    const chips = screen.getByRole('group', { name: 'Show' });
    // Of the kinds there are: here, neither videos nor audio.
    expect(within(chips).getAllByRole('button').map((b) => b.textContent)).toEqual(['All3', 'Documents2', 'Images1']);

    fireEvent.click(screen.getByTestId('artifacts-filter-images'));
    expect(screen.getByTestId('artifacts-filter-images')).toHaveAttribute('aria-pressed', 'true');
    expect(names()).toEqual([WIREFRAME.name]);
    expect(screen.getByText('1 of 3 artifacts')).toHaveAttribute('role', 'status');
    fireEvent.click(screen.getByTestId('artifacts-filter-documents'));
    expect(names()).toEqual([PLAN.name, REPORT.name]);
  });

  it('has no chips when all are of a kind', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [PLAN, REPORT], used: 1, quota: 1 }));
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.queryByRole('group', { name: 'Show' })).not.toBeInTheDocument();
  });

  it.each(['images', 'documents'])('with only one kind left, is back to all of them, and stays there: %s', async (kind) => {
    vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact: REPORT, created: true, sameName: [] });
    // Uploading asks for the list again, with what others did since.
    const comesBack = (artifacts: typeof PLAN[]) => {
      vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts, used: 1, quota: 1 }));
      fireEvent.change(screen.getByTestId('artifacts-upload-input'), { target: { files: [new File(['#'], REPORT.name)] } });
      return waitFor(() => expect(names()).toEqual(artifacts.map((a) => a.name)));
    };
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    fireEvent.click(screen.getByTestId(`artifacts-filter-${kind}`));
    await comesBack([PLAN, REPORT]);
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Show' })).not.toBeInTheDocument());
    await comesBack([PLAN, REPORT, WIREFRAME]);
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

  it('on a phone, each file is an item with its name and its meta', async () => {
    render(<ArtifactsView />);
    const list = await screen.findByRole('list', { name: 'Artifacts' });
    const items = within(list).getAllByTestId('artifact-item');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('HTML · 77 KB · Iris');
    expect(items[0]).toHaveTextContent('1 of 4 done');
    expect(within(items[0]).getByTestId('progress-bar').children).toHaveLength(4);
    for (const [i, { id }] of [PLAN, REPORT, WIREFRAME].entries()) {
      fireEvent.click(items[i]);
      expect(useAppStore.getState().artifactPage?.id).toBe(id);
    }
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

describe('under their issue', () => {
  const made = (id: string, producer: ArtifactListItem['producer'], more: Partial<ArtifactListItem> = {}): ArtifactListItem => ({ ...REPORT, id, name: `${id}.md`, producer, ...more });
  const BASE = REPORT.producer!;
  const OTHER = { ...BASE, id: 'task-other', key: 'ART-9', title: 'Otra tarea' };
  const ALL = [made('one', BASE), made('two', OTHER), { ...WIREFRAME, id: 'loose', name: 'loose.png' }, made('three', BASE, { name: 'base.png', view: WIREFRAME.view, cards: PLAN.cards })];
  const show = async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: ALL, used: 1, quota: 1 }));
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(4));
  };
  const list = () => screen.getByRole('list', { name: 'Artifacts' });
  /** Each issue, with its files: as the table has them, and as the phone does. */
  const inTable = () => within(table()).getAllByRole('rowheader').map((head) => [head.textContent, ...within(head.closest('tbody')!).getAllByTestId('artifact-row').map((row) => row.dataset.id)]);
  const onPhone = () => [...list().children].map((item) => [item.querySelector('h2')?.textContent ?? null, ...[item, ...item.querySelectorAll('[data-id]')].flatMap((file) => (file as HTMLElement).dataset.id ?? [])]);

  it('puts those of an issue together, where its first one is, and leaves the others where they are', async () => {
    await show();
    expect(inTable()).toEqual([['Base: artifacts del espacioART-1, Done', 'one', 'three'], ['Otra tareaART-9, Done', 'two'], ['No issue', 'loose']]);
    expect(onPhone()).toEqual([['Base: artifacts del espacioART-1, Done', 'one', 'three'], ['Otra tareaART-9, Done', 'two'], [null, 'loose']]);
    expect(within(table()).getAllByRole('rowheader')[0]).toHaveAttribute('rowspan', '2');
  });

  it('does so too with what was found and with one kind, and marks the words in the issue', async () => {
    await show();
    look('base');
    expect(inTable()).toEqual([['Base: artifacts del espacioART-1, Done', 'three', 'one']]);
    expect(within(screen.getAllByRole('rowheader')[0]).getByText('Base').tagName).toBe('MARK');
    look('');
    fireEvent.click(screen.getByTestId('artifacts-filter-images'));
    expect(inTable()).toEqual([['No issue', 'loose'], ['Base: artifacts del espacioART-1, Done', 'three']]);
  });

  it('says how the issues of each file are going', async () => {
    await show();
    for (const file of screen.getAllByRole('button', { name: /^base\.png/ })) expect(file.closest('[data-id]')).toHaveTextContent('1 of 4 done');
  });

  it('keeps the place of what is being read when another issue gets a file and goes to the top', async () => {
    const ROW = 50;
    await show();
    const root = screen.getByTestId('artifacts-view');
    root.style.overflowY = 'auto';
    const layout = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const at = rows().indexOf(this);
      const top = at * ROW - root.scrollTop;
      return (this === root ? { top: 0, bottom: 2 * ROW, height: 2 * ROW } : at < 0 ? { top: 0, bottom: 0, height: 0 } : { top, bottom: top + ROW, height: ROW }) as DOMRect;
    });
    // The first in sight is the one of the other issue, in the third row.
    root.scrollTop = 2 * ROW;
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [made('new', OTHER), ...ALL], used: 1, quota: 1 }, '"two"'));
    vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact: REPORT, created: true, sameName: [] });
    fireEvent.change(screen.getByTestId('artifacts-upload-input'), { target: { files: [new File(['#'], 'new.md')] } });
    await waitFor(() => expect(rows().map((row) => row.dataset.id)).toEqual(['new', 'two', 'one', 'three', 'loose']));
    // «loose» was second in sight, and is where it was.
    expect(rows()[4].getBoundingClientRect().top).toBe(ROW);
    layout.mockRestore();
  });

  it.each(['one', 'three'])('a file left without its issue keeps the keyboard, whether first or not: %s', async (id) => {
    const PAIR = [made('one', BASE), made('three', BASE)];
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: PAIR, used: 1, quota: 1 }));
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(2));
    const name = () => within(table()).getByRole('button', { name: `${id}.md` });
    name().focus();
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: PAIR.map((a) => ({ ...a, producer: null })), used: 1, quota: 1 }, '"two"'));
    vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact: REPORT, created: true, sameName: [] });
    fireEvent.change(screen.getByTestId('artifacts-upload-input'), { target: { files: [new File(['#'], 'new.md')] } });
    await waitFor(() => expect(inTable()).toEqual([['No issue', 'one'], ['No issue', 'three']]));
    expect(name()).toHaveFocus();
  });

  it('opens nothing by a click on the issue', async () => {
    await show();
    fireEvent.click(screen.getByText('Otra tarea', { selector: 'th *' }));
    expect(useAppStore.getState().artifactPage).toBeNull();
  });
});

describe('finding one', () => {
  const show = async () => {
    render(<ArtifactsView />);
    await waitFor(() => expect(rows()).toHaveLength(3));
  };

  it('leaves the ones that have the words, marked where they are, and says how many', async () => {
    await show();
    look('espacio');
    expect(names()).toEqual([REPORT.name]);
    expect(within(rows()[0]).getByText('espacio').tagName).toBe('MARK');
    expect(screen.getByText('1 of 3 artifacts')).toHaveAttribute('role', 'status');
    expect(within(screen.getByRole('group', { name: 'Show' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['All1', 'Documents1', 'Images0']);
  });

  it('is cleared with its button, which leaves the keyboard in the field, or with Escape', async () => {
    await show();
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
    look('espacio');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(field()).toHaveValue('');
    expect(field()).toHaveFocus();
    expect(rows()).toHaveLength(3);
    look('espacio');
    fireEvent.keyDown(field(), { key: 'Escape', isComposing: true });
    expect(rows()).toHaveLength(1);
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(rows()).toHaveLength(3);
  });

  it('with none, says where it looked and looks in every space', async () => {
    await show();
    look(' zzz ');
    expect(screen.getByTestId('artifacts-none')).toHaveTextContent(`Nothing in ${SPACE.name} has “zzz”.`);
    fireEvent.click(screen.getByRole('button', { name: 'Search every space' }));
    const { isGlobalSearchOpen, globalSearchStart } = useAppStore.getState();
    expect({ isGlobalSearchOpen, globalSearchStart }).toEqual({ isGlobalSearchOpen: true, globalSearchStart: 'zzz' });
  });

  it('with none of the kind shown, offers the others', async () => {
    await show();
    fireEvent.click(screen.getByTestId('artifacts-filter-images'));
    look('espacio');
    expect(screen.getByTestId('artifacts-none')).toHaveTextContent('No images with “espacio”.');
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 of other kinds' }));
    expect(names()).toEqual([REPORT.name]);
    expect(screen.getByTestId('artifacts-filter-all')).toHaveFocus();
  });

  it('does not let it seem that it looked in those the list left out', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [PLAN, REPORT, WIREFRAME], used: 1, quota: 1, truncated: true }));
    await show();
    expect(screen.getByTestId('artifacts-total')).toHaveTextContent('3+ files');
    expect(screen.getByText('The newest 3. Older ones are not listed.')).toBeInTheDocument();
    look('zzz');
    expect(screen.getByText('Only the newest 3 were searched. Older ones are not listed.')).toBeInTheDocument();
  });

  it('starts at the top of the list', async () => {
    await show();
    const root = screen.getByTestId('artifacts-view');
    root.scrollTop = 500;
    look('a');
    expect(root.scrollTop).toBe(0);
  });

  it('starts over in another space', async () => {
    await show();
    look('espacio');
    fireEvent.click(screen.getByTestId('artifacts-filter-documents'));
    act(() => useAppStore.setState({ activeSpaceId: 'space-2' }));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(field()).toHaveValue('');
  });

  it('is not offered where there is nothing to find', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [], used: 0, quota: 1 }));
    render(<ArtifactsView />);
    await screen.findByTestId('artifacts-empty');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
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
