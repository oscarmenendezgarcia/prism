/**
 * What Prism opens with, and what its address and the browser's Back follow from then on
 * (utils/backHistory has the how).
 */

import { useEffect } from 'react';
import { getIssue } from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';
import { useForYou } from '@/stores/useForYou';
import { backHistoryReady, screenChanged, startBackHistory, stopBackHistory, type Layer, type Screen } from '@/utils/backHistory';
import { hasFilters, readLocation, writeLocation } from '@/utils/issueFilters';
import { hasUnsent, saveWritten } from '@/utils/unsent';
import type { ArtifactPageState, IssueFilters, ListSort, Task, ViewName } from '@/types';

/** What an issue is opened with, until all of it arrives. */
type IssueStart = Pick<Task, 'id' | 'key' | 'title' | 'type' | 'createdAt' | 'updatedAt'>;

interface PrismLayer extends Layer {
  under: PrismLayer | null;
  /** Of an issue. */
  task?: IssueStart;
  /** Of an artifact opened from a card, or from «For you»: its issue. */
  taskId?: string;
}

interface PrismScreen extends Screen<PrismLayer> {
  space: string;
  view: ViewName;
  filters: IssueFilters;
  sort: ListSort;
}

function issueLayer({ id, key, title, type, createdAt, updatedAt }: Task, from: ArtifactPageState | null): PrismLayer {
  return { kind: 'issue', id, task: { id, key, title, type, createdAt, updatedAt }, under: from && artifactLayer(from) };
}

function artifactLayer({ id, origin }: ArtifactPageState): PrismLayer {
  return {
    kind: 'artifact',
    id,
    under: origin.kind === 'issue' ? issueLayer(origin.task, null) : null,
    ...('taskId' in origin && { taskId: origin.taskId }),
  };
}

function read(): PrismScreen {
  const { activeSpaceId: space, view, filters, listSort: sort, detailTask, detailFromArtifact, artifactPage } = useAppStore.getState();
  const layer = detailTask ? issueLayer(detailTask, detailFromArtifact) : artifactPage && artifactLayer(artifactPage);
  return { place: `${space}/${view}`, space, view, filters, sort, layer };
}

/** The issue as it is known here, which says more than what the step keeps. */
function knownIssue(start: IssueStart): Task {
  const { artifactPage, tasks } = useAppStore.getState();
  if (artifactPage?.origin.kind === 'issue' && artifactPage.origin.task.id === start.id) return artifactPage.origin.task;
  return Object.values(tasks).flat().find((t) => t.id === start.id) ?? start;
}

function pageOf({ id, taskId, under }: PrismLayer): ArtifactPageState {
  if (under?.task) return { id, origin: { kind: 'issue', task: knownIssue(under.task) } };
  // «For you» is under it while it is open, which it is not after a reload.
  return { id, origin: taskId ? { kind: useForYou.getState().isOpen ? 'for-you' : 'board', taskId } : { kind: 'artifacts' } };
}

function show({ space, view, filters, sort, layer }: PrismScreen): boolean {
  const app = useAppStore.getState();
  if (!app.spaces.some((s) => s.id === space)) return false;
  // Of the same place, the filters stay as they are now: they may have changed since.
  if (space !== app.activeSpaceId || view !== app.view) {
    app.setActiveSpace(space);
    useAppStore.setState({ view, listSort: sort });
    app.setFilters(filters);
    if (space !== app.activeSpaceId && !hasFilters(filters)) void app.loadBoard();
  }
  if (layer?.task) {
    const task = knownIssue(layer.task);
    useAppStore.setState({ artifactPage: layer.under && pageOf(layer.under), detailFromArtifact: null });
    app.openDetailPanel(task);
    return true;
  }
  const page = layer && pageOf(layer);
  useAppStore.setState({ artifactPage: null, detailFromArtifact: null });
  if (page) app.openArtifact(page.id, page.origin);
  else app.closeDetailPanel();
  return true;
}

function address({ space, view, filters, sort, layer }: PrismScreen): string {
  const params = new URLSearchParams(writeLocation(window.location.search, { space, view, filters, sort }));
  params.delete('issue');
  if (layer?.task?.key) params.set('issue', layer.task.key);
  return `${window.location.pathname}${params.size > 0 ? `?${params}` : ''}`;
}

export function useBackHistory(): void {
  const loadSpaces = useAppStore((s) => s.loadSpaces);

  useEffect(() => {
    // A link keeps the space, the view, the filters and the order. A reload, all that was open.
    const isPlain = window.location.search === '';
    const link = readLocation(window.location.search);
    const issueKey = new URLSearchParams(window.location.search).get('issue');
    let gone = false;

    const kept = startBackHistory({
      read,
      show: (screen) => show(screen as PrismScreen),
      address: (screen) => address(screen as PrismScreen),
      save: saveWritten,
      hasUnsent,
      askDiscard: useAppStore.getState().askDiscard,
    }) as PrismScreen | null;
    const space = link.space ?? kept?.space;
    // Not kept as the last space used until it is known to exist.
    useAppStore.setState({ ...(space && { activeSpaceId: space }), view: link.view, filters: link.filters, listSort: link.sort });

    void (async () => {
      await loadSpaces({ pickStart: isPlain && !kept });
      if (gone) return;
      const now = useAppStore.getState();
      if (link.space && now.spaces.length > 0 && !now.spaces.some((s) => s.id === link.space)) now.showToast('The space in that link does not exist', 'error');
      if (kept) {
        show(kept);
        backHistoryReady();
        return;
      }
      // A link to an issue, such as /?issue=WEB-142. Old keys keep working.
      if (issueKey) {
        try {
          const { spaceId, ...task } = await getIssue(issueKey);
          if (gone) return;
          now.setActiveSpace(spaceId);
          await now.loadBoard();
          // The board is the step under it, so that Back closes it here too.
          backHistoryReady();
          now.openDetailPanel(task);
          return;
        } catch {
          now.showToast(`Issue ${issueKey} not found`, 'error');
        }
      }
      if (!gone) backHistoryReady();
    })();

    const unsubscribe = useAppStore.subscribe((s, before) => {
      if (s.activeSpaceId !== before.activeSpaceId || s.view !== before.view || s.filters !== before.filters || s.listSort !== before.listSort
        || s.detailTask !== before.detailTask || s.artifactPage !== before.artifactPage || s.detailFromArtifact !== before.detailFromArtifact) screenChanged();
    });
    return () => {
      gone = true;
      unsubscribe();
      stopBackHistory();
    };
  }, [loadSpaces]);
}
