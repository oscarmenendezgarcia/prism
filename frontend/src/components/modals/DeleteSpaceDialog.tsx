/**
 * Delete space confirmation dialog.
 * Fetches task count and shows danger-styled confirmation.
 * ADR-002: replaces #space-delete-overlay in legacy spaces.js.
 */

import React, { useState, useEffect } from 'react';
import { DeleteDialog } from '@/components/shared/DeleteDialog';
import { useAppStore } from '@/stores/useAppStore';
import * as api from '@/api/client';

export function DeleteSpaceDialog() {
  const dialog = useAppStore((s) => s.deleteSpaceDialog);
  const closeDialog = useAppStore((s) => s.closeDeleteSpaceDialog);
  const deleteSpace = useAppStore((s) => s.deleteSpace);
  const spaces = useAppStore((s) => s.spaces);

  const [taskCount, setTaskCount] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isOpen = dialog?.open ?? false;
  const spaceId = dialog?.spaceId ?? '';
  const space = spaces.find((s) => s.id === spaceId);

  // Fetch task count whenever dialog opens
  useEffect(() => {
    if (!isOpen || !spaceId) return;
    setTaskCount(null);
    setSubmitting(false);

    api.getColumnTotals(spaceId).then((totals) => {
      setTaskCount(Object.values(totals).reduce((sum, n) => sum + n, 0));
    }).catch(() => setTaskCount(null));
  }, [isOpen, spaceId]);

  async function handleConfirm() {
    if (!spaceId) return;
    setSubmitting(true);
    try {
      await deleteSpace(spaceId);
      closeDialog();
    } catch {
      // Error toast shown by store
      setSubmitting(false);
    }
  }

  return (
    <DeleteDialog
      open={isOpen}
      onClose={closeDialog}
      title={`Delete “${space?.name ?? ''}”?`}
      description="This will permanently delete the space with all its issues and documents. This action cannot be undone."
      note={taskCount ? `${taskCount} ${taskCount === 1 ? 'issue' : 'issues'} will be deleted.` : null}
      onDelete={() => { void handleConfirm(); }}
      deleting={submitting}
    />
  );
}
