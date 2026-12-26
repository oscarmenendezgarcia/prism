/**
 * Asks before deleting an issue from its card, and says what stays: its sub-tasks, or the issues of an epic.
 */

import { useEffect, useState } from 'react';
import { DeleteDialog } from '@/components/shared/DeleteDialog';
import { useAppStore } from '@/stores/useAppStore';
import type { Task } from '@/types';

/** What was under it, which the server keeps without a parent. */
function staysNote({ type, progress }: Task): string | null {
  const count = progress?.total ?? 0;
  if (count === 0) return null;
  const what = type === 'epic' ? 'issue' : 'sub-task';
  return count === 1 ? `Its ${what} stays.` : `Its ${count} ${what}s stay.`;
}

export function DeleteTaskDialog() {
  const dialog = useAppStore((s) => s.deleteTaskDialog);
  const closeDialog = useAppStore((s) => s.closeDeleteTaskDialog);
  const deleteTask = useAppStore((s) => s.deleteTask);
  const [deleting, setDeleting] = useState(false);
  const open = dialog?.open ?? false;
  // Not once it is deleted: the button is still there while the dialog goes away.
  useEffect(() => { if (open) setDeleting(false); }, [open]);
  if (!dialog) return null;
  const { task } = dialog;

  const remove = async () => {
    setDeleting(true);
    // It says itself what happened, also when it could not.
    await deleteTask(task.id);
    closeDialog();
  };

  return (
    <DeleteDialog
      open={open}
      onClose={closeDialog}
      title={`Delete “${task.title}”?`}
      description="This will permanently delete the issue with its comments and its history. This action cannot be undone."
      note={staysNote(task)}
      onDelete={() => { void remove(); }}
      deleting={deleting}
    />
  );
}
