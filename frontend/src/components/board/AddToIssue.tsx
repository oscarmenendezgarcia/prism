/**
 * What can be added to an issue, each thing offered where it will appear: under the description, what goes
 * with it; after the last field, the other ones. Nothing empty takes more room than its name.
 */

import { SMALL_ACTION } from '@/components/shared/smallAction';
import { useNoStrayTaps } from '@/hooks/useNoStrayTaps';
import { useAppStore } from '@/stores/useAppStore';
import type { Task } from '@/types';
import { parentIssueOf } from '@/utils/issues';

/** What an issue shows only when it has it, or while someone uses it: what they ask for here, or just cleared. */
export type IssuePart = 'child' | 'epic' | 'dependencies' | 'source' | 'agents';

/** A result takes no field: its file is chosen at once. */
export type Addable = IssuePart | 'result';

interface AddProps {
  task: Task;
  /** In sight already, though there is nothing in them yet. */
  asked: IssuePart[];
  /** The one that was left with nothing in it: back in its place, with the keyboard. */
  returned: IssuePart | null;
  disabled?: boolean;
  onAdd: (what: Addable) => void;
}

interface AddRowProps extends Omit<AddProps, 'task'> {
  /** What the row is for, to whoever hears it. */
  label: string;
  offers: { id: Addable; label: string; offered: boolean }[];
  className: string;
}

function AddRow({ label, offers, asked, returned, disabled, onAdd, className }: AddRowProps) {
  const shown = offers.filter(({ id, offered }) => offered && !asked.some((part) => part === id));
  // The one pressed goes, and the next takes its place under the finger: a second press neither adds it nor
  // takes the keyboard.
  const ignoreStrayTaps = useNoStrayTaps(shown.map(({ id }) => id).join());
  if (shown.length === 0) return null;

  return (
    <div role="group" aria-label={label} onMouseDownCapture={ignoreStrayTaps} onClickCapture={ignoreStrayTaps} className={`flex flex-wrap gap-y-4 -ml-2.5 ${className}`}>
      {shown.map(({ id, label: what }) => (
        <button
          key={id}
          type="button"
          aria-label={`Add: ${what}`}
          autoFocus={id === returned}
          disabled={disabled}
          onClick={() => onAdd(id)}
          className={`${SMALL_ACTION} disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <span className="material-symbols-outlined text-sm leading-none" aria-hidden="true">add</span>
          {what}
        </button>
      ))}
    </div>
  );
}

/** Under the description: what it is made of, what it produced and where it came from. */
export function AddContent({ task, ...row }: AddProps) {
  return (
    <AddRow
      {...row}
      label="Add to this issue"
      offers={[
        // A sub-task has none of its own.
        { id: 'child', label: task.type === 'epic' ? 'Issue' : 'Sub-task', offered: parentIssueOf(task) === null },
        { id: 'result', label: 'Result', offered: true },
        { id: 'source', label: 'Source document', offered: !task.source },
      ]}
      className="mt-1"
    />
  );
}

/** After its fields: the ones it has nothing in. */
export function AddFields({ task, ...row }: AddProps) {
  const hasEpics = useAppStore((s) => s.epics.length > 0);
  return (
    <AddRow
      {...row}
      label="More fields"
      offers={[
        { id: 'epic', label: 'Epic', offered: task.type !== 'epic' && !task.parentId && hasEpics },
        // What is done waits for nobody.
        { id: 'dependencies', label: 'Depends on', offered: !task.dependsOn?.length && task.category !== 'done' },
      ]}
      className="col-span-2"
    />
  );
}
