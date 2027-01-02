/**
 * The issues under this one: an epic's issues, or an issue's sub-tasks.
 */

import React, { useEffect, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import { parentIssueOf, statusDotClass } from '@/utils/issues';
import type { Task } from '@/types';
import { keepFieldFocus } from '@/utils/touch';
import { unsent } from '@/utils/unsent';

/** How many of them show, and how many more each "Show more" brings: an epic can have thousands. */
const CHILDREN_STEP = 200;
/** The most the server gives at once. */
const CHILDREN_MAX = 1000;

interface ChildIssuesProps {
  task: Task;
  spaceId: string;
  /** One is being added, which begins under the description. */
  adding?: boolean;
  /** No more are wanted. */
  onLeave?: () => void;
}

export function ChildIssues({ task, spaceId, adding = false, onLeave }: ChildIssuesProps) {
  const boardVersion = useAppStore((s) => s.boardVersion);
  const openDetailPanel = useAppStore((s) => s.openDetailPanel);
  const loadBoard = useAppStore((s) => s.loadBoard);
  const keepOnBoard = useAppStore((s) => s.keepOnBoard);
  const showToast = useAppStore((s) => s.showToast);
  const statuses = useAppStore((s) => s.spaces.find((sp) => sp.id === spaceId)?.statuses) ?? [];

  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [limit, setLimit] = useState(CHILDREN_STEP);
  const [added, setAdded] = useState(0);
  /** What a screen reader says of the last one added, since they began to be added. */
  const [news, setNews] = useState('');
  const [list, setList] = useState<{ tasks: Task[]; done: number; total: number } | null>(null);

  // Here and not on leaving: one may still be on its way then.
  useEffect(() => { if (adding) setNews(''); }, [adding]);

  // A sub-task cannot have sub-tasks of its own. Nor something not known to be anything else.
  const canHaveChildren = parentIssueOf(task) === null;

  // Again whenever the board changes, which is how a child's change gets here.
  useEffect(() => {
    if (!canHaveChildren) return undefined;
    let current = true;
    void (async () => {
      try {
        const page = await api.getChildren(spaceId, task.id, limit);
        if (current && page) setList(page);
      } catch {
        // The next change of the board tries again.
      }
    })();
    return () => { current = false; };
  }, [canHaveChildren, spaceId, task.id, limit, boardVersion, added]);

  if (!canHaveChildren) return null;

  const isEpic = task.type === 'epic';
  const children = list?.tasks ?? [];
  const done = list?.done ?? 0;
  const total = list?.total ?? 0;
  if (!adding && children.length === 0) return null;

  const add = async () => {
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const created = await api.createTask(spaceId, { title: trimmed, type: isEpic ? 'feature' : 'chore', parentId: task.id });
      keepOnBoard(created.id);
      setTitle('');
      setNews(`${created.key ?? 'Issue'} added`);
      setAdded((n) => n + 1);
      await loadBoard();
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const leave = () => {
    setTitle('');
    onLeave?.();
  };

  return (
    <div className="flex flex-col gap-1.5" data-testid="child-issues">
      <span className="text-[13px] font-bold text-text-primary">
        {isEpic ? 'Issues in this epic' : 'Sub-tasks'}{total > 0 && ` · ${done} of ${total}${isEpic ? ' done' : ''}`}
      </span>
      {isEpic && total > 0 && (
        <progress
          className="block w-full h-1 rounded-full overflow-hidden appearance-none [&::-webkit-progress-bar]:bg-surface-variant [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary"
          max={total}
          value={done}
          aria-label="Issues done"
        />
      )}
      {children.map((child) => {
        const status = statuses.find((s) => s.id === child.statusId);
        return (
          <button
            key={child.id}
            type="button"
            onClick={() => openDetailPanel(child)}
            data-testid="child-issue"
            className="flex items-center gap-2 max-sm:touch-hit px-2.5 py-2 rounded-lg border border-border/40 text-left hover:border-primary/40 hover:bg-surface-variant/50 focus:outline-hidden focus:ring-2 focus:ring-primary transition-colors duration-fast"
          >
            {status && <span className={`w-2 h-2 rounded-full flex-shrink-0 ${statusDotClass(status, statuses)}`} title={status.name} aria-label={status.name} />}
            <span className="font-mono text-[11px] font-semibold text-text-secondary flex-shrink-0">{child.key}</span>
            <span className={`text-sm truncate ${child.category === 'done' ? 'line-through text-text-disabled' : 'text-text-primary'}`}>{child.title}</span>
          </button>
        );
      })}
      {children.length < total && limit < CHILDREN_MAX && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setLimit((n) => n + CHILDREN_STEP)}
          data-testid="show-more-children"
          className="self-start -ml-2 max-sm:touch-hit"
        >
          Show more
        </Button>
      )}
      {adding && (
        <div data-escape-local onKeyDown={(e) => { if (e.key === 'Escape') leave(); }} className="flex flex-col gap-1.5">
          <label className="flex max-sm:touch-hit" onMouseDown={keepFieldFocus}>
            <input
              type="text"
              autoFocus
              {...unsent(title.trim() !== '' && !saving)}
              value={title}
              maxLength={200}
              // Not disabled, which would throw the focus away: the next one is written right after.
              readOnly={saving}
              placeholder={isEpic ? 'Title of the new issue' : 'Title of the sub-task'}
              aria-label={isEpic ? 'New issue title' : 'New sub-task title'}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }}
              className="w-full px-3 py-2 rounded-lg bg-surface/60 border border-border/40 text-sm text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/60"
            />
          </label>
          <p role="status" className="sr-only">{news}</p>
          <Button type="button" variant="ghost" size="sm" onClick={leave} className="self-start -ml-2 max-sm:touch-hit">
            {news && !title.trim() ? 'Done' : 'Cancel'}
          </Button>
        </div>
      )}
    </div>
  );
}
