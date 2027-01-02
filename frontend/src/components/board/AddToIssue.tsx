/**
 * What an issue can have and does not, each offered where it will appear: what belongs to its text under
 * the description, and its fields after the last one. Nothing empty takes more room than its name.
 */

import { SMALL_ACTION } from '@/components/shared/smallAction';
import { useNoStrayTaps } from '@/hooks/useNoStrayTaps';
import { useAppStore } from '@/stores/useAppStore';
import type { Task } from '@/types';
import { parentIssueOf } from '@/utils/issues';

/** What an issue shows only when it has it, or while someone uses it: what they ask for here, or just cleared. */
export type IssuePart = 'child' | 'epic' | 'dependencies' | 'source' | 'agents';

interface Offer<T extends string> {
  id: T;
  label: string;
  offered: boolean;
}

interface AddRowProps<T extends string> {
  /** What the row is for, to whoever hears it. */
  label: string;
  offers: Offer<T>[];
  /** The one that was left with nothing in it: back in its place, with the keyboard. */
  returned: IssuePart | null;
  disabled?: boolean;
  className: string;
  onAdd: (id: T) => void;
}

function AddRow<T extends string>({ label, offers, returned, disabled, className, onAdd }: AddRowProps<T>) {
  const shown = offers.filter(({ offered }) => offered);
  // The one pressed goes, and the next takes its place under the finger: it neither counts nor takes the keyboard.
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

interface AddProps {
  task: Task;
  /** In sight already, though there is nothing in them yet. */
  asked: IssuePart[];
  returned: IssuePart | null;
  onAdd: (part: IssuePart) => void;
}

/** Under the description: what it is made of, what it produced and where it came from. */
export function AddContent({ task, asked, returned, disabled, onAdd, onAddResult }: AddProps & { disabled: boolean; onAddResult: () => void }) {
  return (
    <AddRow
      label="Add to this issue"
      offers={[
        // A sub-task has none of its own.
        { id: 'child', label: task.type === 'epic' ? 'Issue' : 'Sub-task', offered: parentIssueOf(task) === null && !asked.includes('child') },
        { id: 'result', label: 'Result', offered: true },
        { id: 'source', label: 'Source document', offered: !task.source && !asked.includes('source') },
      ]}
      returned={returned}
      disabled={disabled}
      className="mt-1"
      onAdd={(id) => (id === 'result' ? onAddResult() : onAdd(id))}
    />
  );
}

/** After its fields: the ones it has nothing in. */
export function AddFields({ task, asked, returned, onAdd }: AddProps) {
  const hasEpics = useAppStore((s) => s.epics.length > 0);
  return (
    <AddRow
      label="More fields"
      offers={[
        { id: 'epic', label: 'Epic', offered: task.type !== 'epic' && !task.parentId && hasEpics && !asked.includes('epic') },
        // What is done waits for nobody.
        { id: 'dependencies', label: 'Depends on', offered: !task.dependsOn?.length && task.category !== 'done' && !asked.includes('dependencies') },
      ]}
      returned={returned}
      className="col-span-2"
      onAdd={onAdd}
    />
  );
}
