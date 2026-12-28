/**
 * The browser's Back and Forward: what is open closes, and no step is left that does nothing.
 */

import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as api from '../../src/api/client';
import { DiscardDialog } from '../../src/components/modals/DiscardDialog';
import { Modal } from '../../src/components/shared/Modal';
import { useBackHistory } from '../../src/hooks/useBackHistory';
import { useAppStore } from '../../src/stores/useAppStore';
import type { Task } from '../../src/types';
import { unsent } from '../../src/utils/unsent';

vi.mock('../../src/api/client', async (original) => ({
  ...await original<typeof import('../../src/api/client')>(),
  getSpaces: vi.fn(), getBoard: vi.fn(), getIssue: vi.fn(), getTaskForPanel: vi.fn(), getColumnTotals: vi.fn(),
}));

const issue = (n: number): Task => ({ id: `t${n}`, key: `BIKE-${n}`, title: `Issue ${n}`, type: 'chore', createdAt: '', updatedAt: '' });
const app = () => useAppStore.getState();
const at = () => window.history.state?.prism?.at as number;
const isOpen = () => app().detailTask?.id ?? app().artifactPage?.id ?? null;

/** Lets the history follow the screen, and the other way round. */
const settle = () => act(() => new Promise<void>((done) => { setTimeout(done, 60); }));
const does = async (change: () => void) => { act(change); await settle(); };
const back = () => does(() => window.history.back());
const forward = () => does(() => window.history.forward());

let wrote = '';
function Prism() {
  useBackHistory();
  const open = useAppStore((s) => s.createModalOpen);
  return (
    <>
      <Modal open={open} onClose={app().closeCreateModal} instant><form {...unsent(wrote !== '')}><button type="button">Field</button></form></Modal>
      <DiscardDialog />
    </>
  );
}

/** Opens Prism at an address, as a new page would, after whatever was open before. */
async function start(address = '/', state: unknown = null) {
  window.history.pushState(state, '', address);
  const shown = render(<Prism />);
  await settle();
  return shown;
}

beforeEach(() => {
  wrote = '';
  localStorage.clear();
  vi.mocked(api.getSpaces).mockResolvedValue([{ id: 'default', name: 'General' }, { id: 'bikes', name: 'Bikes' }] as never);
  vi.mocked(api.getBoard).mockResolvedValue(null as never);
  vi.mocked(api.getColumnTotals).mockResolvedValue({});
  vi.mocked(api.getIssue).mockImplementation(async (key) => {
    if (key === 'BIKE-404') throw new Error('Not found');
    return { ...issue(1), spaceId: 'bikes' } as never;
  });
  vi.mocked(api.getTaskForPanel).mockImplementation(async (_, id) => ({ data: issue(Number(id.slice(1))), etag: '' }) as never);
  useAppStore.setState({ spaces: [], activeSpaceId: 'default', view: 'board', filters: {}, detailTask: null, artifactPage: null, detailFromArtifact: null, createModalOpen: false, discard: null });
});
afterEach(settle);

describe('an open issue', () => {
  it('closes with Back, on the board as it was, and opens again with Forward', async () => {
    await start('/?space=bikes&priority=high');
    await does(() => app().openDetailPanel(issue(1)));
    expect(window.location.search).toBe('?space=bikes&priority=high&issue=BIKE-1');
    await back();
    expect(isOpen()).toBeNull();
    expect(app()).toMatchObject({ activeSpaceId: 'bikes', filters: { priority: ['high'] } });
    expect(window.location.search).toBe('?space=bikes&priority=high');
    await forward();
    expect(isOpen()).toBe('t1');
  });

  it('closed by its X, leaves no step', async () => {
    await start();
    for (let n = 1; n <= 3; n++) {
      await does(() => app().openDetailPanel(issue(n)));
      expect(at()).toBe(1);
      await does(app().closeDetailPanel);
      expect(at()).toBe(0);
    }
  });

  it('opened from another, goes back to it, and its X to the board', async () => {
    await start();
    await does(() => app().openDetailPanel(issue(1)));
    await does(() => app().openDetailPanel(issue(2)));
    await back();
    expect(isOpen()).toBe('t1');
    await forward();
    expect(isOpen()).toBe('t2');
    await does(app().closeDetailPanel);
    expect(isOpen()).toBeNull();
    expect(at()).toBe(0);
  });

  it('opened by a link, has the board under it', async () => {
    await start('/?issue=BIKE-1');
    expect(isOpen()).toBe('t1');
    await back();
    expect(isOpen()).toBeNull();
    expect(app().activeSpaceId).toBe('bikes');
    expect(window.location.search).toBe('');
  });

  it('that does not exist leaves the board, and no step', async () => {
    await start('/?issue=BIKE-404');
    expect(at()).toBe(0);
    expect(window.location.search).toBe('');
  });

  it.each([
    ['t1', () => app().openDetailPanel(issue(1))],
    ['plan', () => app().openArtifact('plan', { kind: 'board', taskId: 't1' })],
  ])('or a document (%s) stays open in a reload, and Back closes it then too', async (id, open) => {
    const before = await start();
    await does(open);
    before.unmount();
    act(() => useAppStore.setState({ detailTask: null, artifactPage: null }));
    render(<Prism />);
    await settle();
    expect(isOpen()).toBe(id);
    expect(at()).toBe(1);
    await back();
    expect(isOpen()).toBeNull();
  });

  it('deleted meanwhile, Forward says so and goes back to the board', async () => {
    await start();
    await does(() => app().openDetailPanel(issue(1)));
    await back();
    vi.mocked(api.getTaskForPanel).mockRejectedValue(Object.assign(new Error('gone'), { code: 'TASK_NOT_FOUND' }));
    await forward();
    expect(isOpen()).toBeNull();
    expect(app().toast?.message).toBe('BIKE-1 was deleted');
    expect(at()).toBe(0);
  });

  it('of another space has the board of that space under it, however fast it opens', async () => {
    await start('/?space=default');
    await does(() => { app().setActiveSpace('bikes'); app().openDetailPanel(issue(1)); });
    expect(at()).toBe(2);
    await back();
    expect([isOpen(), app().activeSpaceId]).toEqual([null, 'bikes']);
    await back();
    expect(app().activeSpaceId).toBe('default');
  });
});

describe('a document', () => {
  it('goes back to the issue it was opened from, and then to the board', async () => {
    await start();
    await does(() => app().openDetailPanel(issue(1)));
    await does(() => app().openArtifact('plan', { kind: 'issue', task: issue(1) }));
    expect(at()).toBe(2);
    await back();
    expect(isOpen()).toBe('t1');
    await forward();
    expect(isOpen()).toBe('plan');
    // Its own button does the same.
    await does(app().closeArtifact);
    expect([isOpen(), at()]).toEqual(['t1', 1]);
  });

  it('takes with it the links to its sections that were followed, of which nobody tells', async () => {
    await start();
    await does(() => app().openArtifact('plan', { kind: 'artifacts' }));
    // What a frame does: a step more, and going back over it does not tell the page.
    const go = vi.spyOn(window.history, 'go').mockImplementationOnce(() => {});
    act(app().closeArtifact);
    await waitFor(() => expect(at()).toBe(0), { timeout: 2000 });
    expect(go).toHaveBeenCalledTimes(2);
    go.mockRestore();
  });
});

describe('a dialog', () => {
  it('is gone after a reload, with its step, also where React runs each effect twice', async () => {
    const before = await start();
    await does(() => app().openDetailPanel(issue(1)));
    await does(app().openCreateModal);
    expect(at()).toBe(2);
    before.unmount();
    act(() => useAppStore.setState({ detailTask: null, createModalOpen: false }));
    render(<StrictMode><Prism /></StrictMode>);
    await settle();
    expect([isOpen(), at()]).toEqual(['t1', 1]);
  });

  it('closes with Back, and Forward does not leave a step that does nothing', async () => {
    await start();
    await does(app().openCreateModal);
    expect(at()).toBe(1);
    await back();
    expect(app().createModalOpen).toBe(false);
    await forward();
    expect(at()).toBe(0);
  });

  it('over an issue closes first', async () => {
    await start();
    await does(() => app().openDetailPanel(issue(1)));
    await does(app().openCreateModal);
    await back();
    expect([app().createModalOpen, isOpen()]).toEqual([false, 't1']);
  });

  it('that gives way to an issue leaves it its step', async () => {
    await start();
    await does(app().openCreateModal);
    await does(() => { app().closeCreateModal(); app().openDetailPanel(issue(1)); });
    expect(at()).toBe(1);
    await back();
    expect(isOpen()).toBeNull();
  });

  it('that comes back when an issue closes takes its step, however many times', async () => {
    await start();
    await does(app().openCreateModal);
    for (let n = 1; n <= 2; n++) {
      await does(() => { app().closeCreateModal(); app().openDetailPanel(issue(n)); });
      await does(() => { app().closeDetailPanel(); app().openCreateModal(); });
      expect(at()).toBe(1);
    }
    await back();
    expect([app().createModalOpen, isOpen(), at()]).toEqual([false, null, 0]);
  });

  it('with something written asks first, with Back as with Escape', async () => {
    wrote = 'half';
    await start();
    await does(app().openCreateModal);
    await back();
    expect(app().createModalOpen).toBe(true);
    await does(() => fireEvent.click(screen.getByRole('button', { name: 'Keep writing' })));
    expect([app().createModalOpen, at()]).toEqual([true, 1]);

    await does(() => fireEvent.keyDown(document, { key: 'Escape' }));
    expect(app().createModalOpen).toBe(true);
    await does(() => fireEvent.click(screen.getByRole('button', { name: 'Discard' })));
    expect([app().createModalOpen, at()]).toEqual([false, 0]);
  });

  it('with something written, discarded after Back, goes where Back was going', async () => {
    wrote = 'half';
    await start();
    await does(app().openCreateModal);
    await back();
    await does(() => fireEvent.click(screen.getByRole('button', { name: 'Discard' })));
    expect([app().createModalOpen, at()]).toEqual([false, 0]);
  });
});

describe('the space and the view', () => {
  it('are steps, and the filters are not', async () => {
    await start('/?space=bikes&priority=high');
    await does(() => app().setView('list'));
    await does(() => app().setFilters({ priority: ['low'] }));
    await does(() => { app().setActiveSpace('default'); });
    expect(at()).toBe(2);
    await back();
    expect(app()).toMatchObject({ activeSpaceId: 'bikes', view: 'list', filters: { priority: ['low'] } });
    await back();
    expect(app()).toMatchObject({ view: 'board', filters: { priority: ['high'] } });
  });

  it('of a deleted space is passed over', async () => {
    await start('/?space=default');
    await does(() => app().setActiveSpace('bikes'));
    await does(() => { useAppStore.setState({ spaces: [{ id: 'default', name: 'General' }, { id: 'news', name: 'News' }] as never }); app().setActiveSpace('news'); });
    await back();
    expect([app().activeSpaceId, at()]).toEqual(['default', 0]);
  });
});
