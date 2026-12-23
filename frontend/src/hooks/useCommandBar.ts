/**
 * useCommandBar — a phrase for the ⌘K bar's model, what it suggests, and what becomes of it.
 *
 * Asking changes nothing. A search shows what it finds; anything else waits for accept().
 * Leaving a suggestion, by any way other than accepting it, rejects it.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { acceptSuggestion, interpretPhrase, rejectSuggestion } from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useListStore } from '@/stores/useListStore';
import { describeChange, explainAcceptError, explainAskError } from '@/utils/commandBar';
import { filterTokens } from '@/utils/filterTokens';
import { DEFAULT_SORT, cleanFilters } from '@/utils/issueFilters';
import type { BarAnswer, BarIssue, ChangeAction, FindAction, Task } from '@/types';

/** A change the model suggests, which nobody has accepted yet. */
export interface Suggestion {
  id: string;
  action: ChangeAction;
  issue: BarIssue | null;
}

export type BarState =
  | { step: 'idle' }
  /** No space is open: it has to be chosen first. */
  | { step: 'space'; phrase: string }
  | { step: 'thinking'; phrase: string; spaceId: string }
  | { step: 'failed'; phrase: string; spaceId: string; message: string }
  /** The model answered, and there is nothing to accept. */
  | { step: 'unclear'; phrase: string; spaceId: string; answer: BarAnswer }
  | { step: 'suggested'; phrase: string; spaceId: string; suggestion: Suggestion; accepting: boolean; error: { message: string; over: boolean } | null };

const IDLE: BarState = { step: 'idle' };

/** Show what a search of the bar finds: the list of its space, with its filters. */
function showFound({ args: { spaceId, sort, dir, ...filters } }: FindAction) {
  const app = useAppStore.getState();
  app.closeDetailPanel();
  app.setActiveSpace(spaceId);
  app.setFilters(filters);
  app.setListSort(sort ? { field: sort, dir: dir ?? DEFAULT_SORT.dir } : DEFAULT_SORT);
  app.setView('list');
  const space = app.spaces.find((s) => s.id === spaceId);
  const tokens = filterTokens(cleanFilters(filters), { statuses: space?.statuses ?? [], epics: [], people: useAuthStore.getState().people });
  const found = tokens.map(({ name, value }) => `${name}: ${value}`).join(' · ') || 'All issues';
  app.showToast(`${found}, in ${space?.name}`, 'info');
}

/** Say that it was done, and show it. */
function showDone(action: ChangeAction, issue: BarIssue | null, result: unknown) {
  const { activeSpaceId, spaces, view, keepOnBoard, loadBoard, setActiveSpace, openDetailPanel, showToast } = useAppStore.getState();
  const { spaceId } = action.args;
  const space = spaces.find((s) => s.id === spaceId);
  const where = spaceId === activeSpaceId ? '' : `, in ${space?.name}`;
  if (action.tool === 'kanban_create_task') {
    const created = result as Task;
    showToast(`${created.key ?? 'Issue'} created${where}`, 'success', { label: 'Open', onClick: () => { setActiveSpace(spaceId); void loadBoard().then(() => openDetailPanel(created)); } });
  } else {
    showToast(`${describeChange(action, issue, space?.statuses ?? []).done}${where}`);
  }
  if (spaceId !== activeSpaceId) return;
  const changed = action.tool === 'kanban_create_task' ? (result as Task).id : issue?.id;
  if (changed) keepOnBoard(changed);
  void loadBoard();
  if (view === 'list') void useListStore.getState().refresh();
}

/** @param onDone - The bar has nothing else to show: a search is on screen, or a change is done. */
export function useCommandBar(onDone: () => void) {
  const [state, setState] = useState<BarState>(IDLE);
  /** The question on its way or on screen. */
  const asking = useRef<AbortController | null>(null);
  /** The suggestion on screen, until it is accepted or rejected. */
  const open = useRef<string | null>(null);

  const drop = useCallback(() => {
    asking.current?.abort();
    asking.current = null;
    // Only for the record: if it does not arrive, the suggestion is left with no verdict.
    if (open.current) rejectSuggestion(open.current).catch(() => {});
    open.current = null;
  }, []);

  /** Back to searching. */
  const leave = useCallback(() => { drop(); setState(IDLE); }, [drop]);
  useEffect(() => drop, [drop]);

  const ask = useCallback(async (phrase: string, spaceId: string | undefined, taskId?: string) => {
    drop();
    if (!spaceId) return setState({ step: 'space', phrase });
    const controller = new AbortController();
    asking.current = controller;
    const asked = { phrase, spaceId };
    setState({ step: 'thinking', ...asked });
    try {
      const answer = await interpretPhrase({ spaceId, text: phrase, taskId }, controller.signal);
      if (controller.signal.aborted) return;
      const { id, action, issue } = answer;
      if (!action) return setState({ step: 'unclear', ...asked, answer });
      if (action.tool === 'kanban_find_issues') {
        showFound(action);
        return onDone();
      }
      open.current = id;
      setState({ step: 'suggested', ...asked, suggestion: { id, action, issue }, accepting: false, error: null });
    } catch (err) {
      if (!controller.signal.aborted) setState({ step: 'failed', ...asked, message: explainAskError(err) });
    }
  }, [drop, onDone]);

  /** Do it. action: the suggested one, or a new issue with what the person corrected. */
  const accept = useCallback(async (suggestion: Suggestion, action: ChangeAction) => {
    // Already on its way, or no longer the one on screen.
    if (open.current !== suggestion.id) return;
    open.current = null;
    // Whoever closes the bar meanwhile still hears how it went.
    const question = asking.current;
    const update = (change: Partial<Extract<BarState, { step: 'suggested' }>>) => setState((now) => (
      now.step === 'suggested' && now.suggestion.id === suggestion.id ? { ...now, ...change } : now));
    update({ accepting: true, error: null });
    try {
      const result = await acceptSuggestion(suggestion.id, action);
      showDone(action, suggestion.issue, result);
      if (asking.current === question) onDone();
    } catch (err) {
      const error = explainAcceptError(err);
      // Still there to be rejected. If it was done after all, the server refuses, and that is right.
      if (asking.current !== question) {
        rejectSuggestion(suggestion.id).catch(() => {});
        return useAppStore.getState().showToast(error.message, 'error');
      }
      open.current = suggestion.id;
      update({ accepting: false, error });
    }
  }, [onDone]);

  return { state, ask, accept, leave };
}
