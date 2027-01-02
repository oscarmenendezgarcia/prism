/**
 * The «…» of a card: to any status at once, up or down in its column, its link, and deleting it.
 * Whoever can only read finds its link. Moving up and down is also the way to order cards without
 * dragging them, by touch or by keyboard (WCAG 2.5.7), as Alt+↑ and Alt+↓ on the card are.
 */

import { useSpaceStatuses } from '@/components/artifacts/ArtifactProgress';
import type { ContextMenuItem } from '@/components/shared/ContextMenu';
import { MoreMenu } from '@/components/shared/MoreMenu';
import { useAppStore } from '@/stores/useAppStore';
import { useCanDelete, useCanEdit } from '@/stores/useAuthStore';
import type { Task } from '@/types';
import { copyText } from '@/utils/clipboard';
import { issueLink, statusDotClass } from '@/utils/issues';

const MOVE_TO = 'to:';

interface CardMenuProps {
  task: Task;
  /** Left out for the first of its column. */
  onMoveUp?: () => void;
  /** Left out for the last one. */
  onMoveDown?: () => void;
}

/** In its new column it is another element: whoever moved it with the keyboard goes with it. */
function focusAfterMove(taskId: string) {
  if (!document.activeElement?.matches(':focus-visible')) return;
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="task-card"][data-id="${taskId}"]`)?.focus());
}

export function CardMenu({ task, onMoveUp, onMoveDown }: CardMenuProps) {
  const statuses = useSpaceStatuses();
  // While this card moves or goes, and only this one: the rest of the board stays as it is.
  const busy = useAppStore((s) => s.mutatingTaskIds.has(task.id));
  const moveTask = useAppStore((s) => s.moveTask);
  const openDeleteTaskDialog = useAppStore((s) => s.openDeleteTaskDialog);
  const showToast = useAppStore((s) => s.showToast);
  const canEdit = useCanEdit();
  const canDelete = useCanDelete(task);

  const copyLink = async () => {
    if (await copyText(issueLink(task.key!))) showToast('Link copied to clipboard', 'success');
  };

  const items: ContextMenuItem[] = [
    ...(canEdit ? [
      ...statuses.map((status, i) => ({
        id: `${MOVE_TO}${status.id}`,
        label: status.name,
        name: `Move to ${status.name}`,
        group: i === 0 ? 'Move to' : undefined,
        dot: statusDotClass(status, statuses),
        checked: status.id === task.statusId,
        disabled: busy,
      })),
      { id: 'up', label: 'Move up', icon: 'arrow_upward', separated: true, disabled: busy || !onMoveUp },
      { id: 'down', label: 'Move down', icon: 'arrow_downward', disabled: busy || !onMoveDown },
    ] : []),
    { id: 'link', label: 'Copy link', icon: 'link', separated: canEdit },
    ...(canDelete ? [{ id: 'delete', label: 'Delete issue', icon: 'delete', danger: true, separated: true, disabled: busy }] : []),
  ];

  const onSelect = (id: string) => {
    if (id === 'up') onMoveUp?.();
    else if (id === 'down') onMoveDown?.();
    else if (id === 'link') void copyLink();
    else if (id === 'delete') openDeleteTaskDialog(task);
    else if (id !== `${MOVE_TO}${task.statusId}`) {
      focusAfterMove(task.id);
      void moveTask(task.id, id.slice(MOVE_TO.length));
    }
  };

  return <MoreMenu label={`More for ${task.key}`} items={items} onSelect={onSelect} />;
}
