/**
 * What can be added to an issue, each thing offered where it will appear. Nothing empty takes more room
 * than its name.
 */

import { SMALL_ACTION } from '@/components/shared/smallAction';
import { useNoStrayTaps } from '@/hooks/useNoStrayTaps';
import type { Task } from '@/types';
import { parentIssueOf } from '@/utils/issues';

/** What an issue shows only when it has it, or while someone uses it: what they ask for here, or just cleared. */
export type IssuePart = 'child' | 'dependencies' | 'source' | 'agents';

/** A result takes no field: its file is chosen at once. */
export type Addable = IssuePart | 'result';

interface AddButtonProps {
  label: string;
  /** What it offers was left with nothing in it: the button is back, with the keyboard. */
  returned: boolean;
  disabled?: boolean;
  className?: string;
  onAdd: () => void;
}

export function AddButton({ label, returned, disabled, className = '', onAdd }: AddButtonProps) {
  return (
    <button
      type="button"
      aria-label={`Add: ${label}`}
      autoFocus={returned}
      disabled={disabled}
      onClick={onAdd}
      className={`${SMALL_ACTION} disabled:opacity-40 disabled:cursor-not-allowed ${className}`}
    >
      <span className="material-symbols-outlined text-sm leading-none" aria-hidden="true">add</span>
      {label}
    </button>
  );
}

interface AddContentProps {
  task: Task;
  /** In sight already, though there is nothing in them yet. */
  asked: IssuePart[];
  /** The one that was left with nothing in it. */
  returned: IssuePart | null;
  disabled: boolean;
  onAdd: (what: Addable) => void;
}

/** Under the description: what it is made of, what it produced and where it came from. */
export function AddContent({ task, asked, returned, disabled, onAdd }: AddContentProps) {
  const offers: { id: Addable; label: string; offered: boolean }[] = [
    // A sub-task has none of its own.
    { id: 'child', label: task.type === 'epic' ? 'Issue' : 'Sub-task', offered: parentIssueOf(task) === null && !asked.includes('child') },
    { id: 'result', label: 'Result', offered: true },
    { id: 'source', label: 'Source document', offered: !task.source && !asked.includes('source') },
  ];
  const shown = offers.filter(({ offered }) => offered);
  // The one pressed goes, and the next takes its place under the finger: a second press neither adds it nor
  // takes the keyboard.
  const ignoreStrayTaps = useNoStrayTaps(shown.map(({ id }) => id).join());

  return (
    <div role="group" aria-label="Add to this issue" onMouseDownCapture={ignoreStrayTaps} onClickCapture={ignoreStrayTaps} className="flex flex-wrap gap-y-4 mt-1 -ml-2.5">
      {shown.map(({ id, label }) => (
        <AddButton key={id} label={label} returned={id === returned} disabled={disabled} onAdd={() => onAdd(id)} />
      ))}
    </div>
  );
}
