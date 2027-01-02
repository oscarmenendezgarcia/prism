/**
 * The two menus of an open issue. «Add» has what it can have and does not, so that nothing empty takes
 * room; its «…», what can be done to it: its link, its key, whether agents may take it, and deleting it.
 */

import type { Ref } from 'react';
import { BAR_BUTTON, BAR_BUTTON_IDLE, BAR_ICON } from '@/components/shared/barButton';
import type { ContextMenuItem } from '@/components/shared/ContextMenu';
import { MenuButton, MoreMenu } from '@/components/shared/MoreMenu';
import { useAppStore } from '@/stores/useAppStore';
import { useCanDelete } from '@/stores/useAuthStore';
import type { Task } from '@/types';
import { copyAndSay } from '@/utils/clipboard';
import { issueLink, parentIssueOf } from '@/utils/issues';

/** What an issue shows only when it has it, or while someone uses it: what they ask for here, or just cleared. */
export type IssuePart = 'child' | 'epic' | 'dependencies' | 'source' | 'agents';

interface AddMenuProps {
  ref: Ref<HTMLButtonElement>;
  task: Task;
  /** In sight already, though there is nothing in them yet. */
  asked: IssuePart[];
  /** The whole issue is not here yet, nor is what it has known. */
  disabled: boolean;
  onAdd: (part: IssuePart) => void;
  onAddResult: () => void;
}

export function AddMenu({ ref, task, asked, disabled, onAdd, onAddResult }: AddMenuProps) {
  const hasEpics = useAppStore((s) => s.epics.length > 0);
  const isEpic = task.type === 'epic';
  const fields: (ContextMenuItem & { id: IssuePart; offered: boolean })[] = [
    { id: 'epic', label: 'Epic', icon: 'flag', offered: !isEpic && !task.parentId && hasEpics },
    // What is done waits for nobody.
    { id: 'dependencies', label: 'Depends on', icon: 'lock', offered: !task.dependsOn?.length && task.category !== 'done' },
    { id: 'source', label: 'Source document', icon: 'description', offered: !task.source },
  ];
  const items: ContextMenuItem[] = [
    // A sub-task has none of its own.
    ...(parentIssueOf(task) === null && !asked.includes('child') ? [{ id: 'child', label: isEpic ? 'Issue' : 'Sub-task', icon: 'checklist' }] : []),
    { id: 'result', label: 'Result', icon: 'upload_file' },
    ...fields
      .filter(({ id, offered }) => offered && !asked.includes(id))
      .map(({ id, label, icon }, i) => ({ id, label, icon, separated: i === 0 })),
  ];

  return (
    <MenuButton
      ref={ref}
      label="Add to this issue"
      items={items}
      onSelect={(id) => (id === 'result' ? onAddResult() : onAdd(id as IssuePart))}
      disabled={disabled}
      testId="add-to-issue"
      className={`${BAR_BUTTON} ${BAR_BUTTON_IDLE} px-3 aria-expanded:bg-surface-variant disabled:opacity-40 disabled:cursor-not-allowed`}
    >
      <span className={BAR_ICON} aria-hidden="true">add</span>
      Add
    </MenuButton>
  );
}

/** @param canEdit - It is here whole, and whoever looks may change it. */
export function IssueMenu({ task, canEdit }: { task: Task; canEdit: boolean }) {
  const updateTask = useAppStore((s) => s.updateTask);
  const openDeleteTaskDialog = useAppStore((s) => s.openDeleteTaskDialog);
  const canDelete = useCanDelete(task);
  const mayAgents = task.agentsAllowed !== false;
  const key = task.key!;

  const items: ContextMenuItem[] = [
    { id: 'link', label: 'Copy link', icon: 'link' },
    { id: 'key', label: `Copy key ${key}`, icon: 'content_copy' },
    ...(canEdit ? [{ id: 'agents', label: mayAgents ? 'Keep agents away' : 'Let agents take it', icon: 'smart_toy' }] : []),
    ...(canDelete ? [{ id: 'delete', label: 'Delete issue', icon: 'delete', danger: true, separated: true }] : []),
  ];

  const onSelect = (id: string) => {
    if (id === 'link') void copyAndSay(issueLink(key), 'Link');
    else if (id === 'key') void copyAndSay(key, key);
    else if (id === 'agents') void updateTask(task.id, { agentsAllowed: !mayAgents });
    else if (id === 'delete') openDeleteTaskDialog(task);
  };

  return <MoreMenu label={`More for ${key}`} items={items} onSelect={onSelect} />;
}
