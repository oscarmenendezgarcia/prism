/**
 * Space settings: the statuses of its board. Saved with the rest by the modal's Save button.
 */

import { own } from '@/utils/issues';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/shared/Button';
import { MoreMenu } from '@/components/shared/MoreMenu';
import { Select } from '@/components/shared/Select';
import type { Status, StatusCategory } from '@/types';

export interface StatusRow {
  /** Stable across edits, for React. */
  rowKey: string;
  /** Absent in a status not saved yet. */
  id?: string;
  name: string;
  category: StatusCategory;
}

const CATEGORY_LABELS: { id: StatusCategory; label: string }[] = [
  { id: 'todo', label: 'To do' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
];

const STATUSES_MAX = 12;
const fieldClass = 'bg-surface border border-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-ui duration-fast';

export function toStatusRows(statuses: Status[] | undefined): StatusRow[] {
  return (statuses ?? []).map((s) => ({ ...s, rowKey: s.id }));
}

interface StatusesEditorProps {
  rows: StatusRow[];
  onChange: (rows: StatusRow[]) => void;
  /** How many issues each saved status has now. */
  counts: Record<string, number>;
  /** Statuses removed in this edit, with where their issues go. */
  removed: Status[];
  moves: Record<string, string>;
  onRemove: (row: StatusRow) => void;
  onMoveChange: (statusId: string, targetId: string) => void;
}

export function StatusesEditor({ rows, onChange, counts, removed, moves, onRemove, onMoveChange }: StatusesEditorProps) {
  const nextKey = useRef(0);
  const root = useRef<HTMLFieldSetElement>(null);
  const removedAt = useRef<number | null>(null);

  // A row goes with the «…» it was removed from: the keyboard goes to the one in its place.
  useEffect(() => {
    if (removedAt.current === null) return;
    const left = root.current!.querySelectorAll<HTMLElement>('[aria-haspopup="menu"]');
    left[Math.min(removedAt.current, left.length - 1)]?.focus();
    removedAt.current = null;
  }, [rows.length]);

  const update = (rowKey: string, patch: Partial<StatusRow>) =>
    onChange(rows.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r)));

  const moveRow = (from: number, to: number) => {
    const next = [...rows];
    const [row] = next.splice(from, 1);
    next.splice(to, 0, row);
    onChange(next);
  };

  const act = (action: string, at: number) => {
    if (action === 'up') moveRow(at, at - 1);
    else if (action === 'down') moveRow(at, at + 1);
    else if (action === 'remove') {
      removedAt.current = at;
      onRemove(rows[at]);
    }
  };

  const saved = rows.filter((r) => r.id);

  return (
    <fieldset ref={root} className="flex flex-col gap-1.5 min-w-0" data-testid="statuses-editor">
      <legend className="block text-sm font-medium text-text-primary mb-0.5">Statuses</legend>
      <p className="text-xs text-text-tertiary mb-1">
        The category says what a status means for dependencies and agents.
      </p>

      {rows.map((row, i) => (
        <div
          key={row.rowKey}
          className="flex items-center gap-1.5 px-2 py-1.5 border border-border rounded-lg bg-surface"
          data-testid="status-row"
        >
          <input
            type="text"
            value={row.name}
            maxLength={30}
            aria-label={`Status name ${i + 1}`}
            onChange={(e) => update(row.rowKey, { name: e.target.value })}
            className={`${fieldClass} flex-1 min-w-0`}
          />
          <Select
            inset={2}
            value={row.category}
            aria-label={`Category of ${row.name || 'this status'}`}
            onChange={(e) => update(row.rowKey, { category: e.target.value as StatusCategory })}
            className={`${fieldClass} w-full`}
            wrapperClassName="w-[118px] flex-shrink-0"
          >
            {CATEGORY_LABELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
          <MoreMenu
            label={`More for ${row.name || 'this status'}`}
            items={[
              { id: 'up', label: 'Move up', icon: 'arrow_upward', disabled: i === 0 },
              { id: 'down', label: 'Move down', icon: 'arrow_downward', disabled: i === rows.length - 1 },
              { id: 'remove', label: 'Remove status', icon: 'delete', danger: true, separated: true, disabled: rows.length === 1 },
            ]}
            onSelect={(action) => act(action, i)}
          />
        </div>
      ))}

      {removed.filter((s) => (own(counts, s.id) ?? 0) > 0).map((status) => (
        <label key={status.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-warning/10 text-xs text-text-primary" data-testid="status-move">
          <span className="flex-1">
            «{status.name}» is being removed. Move its {own(counts, status.id)} issue{counts[status.id] === 1 ? '' : 's'} to
          </span>
          <Select
            inset={2}
            value={moves[status.id] ?? ''}
            onChange={(e) => onMoveChange(status.id, e.target.value)}
            aria-label={`Where the issues of ${status.name} go`}
            className={fieldClass}
          >
            <option value="" disabled>Choose…</option>
            {saved.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </label>
      ))}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={rows.length >= STATUSES_MAX}
        onClick={() => onChange([...rows, { rowKey: `new-${nextKey.current++}`, name: '', category: 'in-progress' }])}
        data-testid="add-status"
        className="self-start"
      >
        <span className="material-symbols-outlined text-sm leading-none" aria-hidden="true">add</span>
        Add status
      </Button>
    </fieldset>
  );
}
