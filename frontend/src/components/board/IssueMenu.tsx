/** The «…» of an open issue: its link, its key, whether agents may take it, and deleting it. */

import type { ContextMenuItem } from '@/components/shared/ContextMenu';
import { MoreMenu } from '@/components/shared/MoreMenu';
import { useAppStore } from '@/stores/useAppStore';
import { useCanDelete } from '@/stores/useAuthStore';
import type { Task } from '@/types';
import { copyAndSay } from '@/utils/clipboard';
import { issueLink } from '@/utils/issues';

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
