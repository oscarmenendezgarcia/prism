/**
 * Asks before deleting a document, with all its versions: what goes, and which issues lose their
 * result. One that issues come from is not deleted, and this says which they are; each opens, to
 * be unlinked. It follows what others do meanwhile, so that what it says is what goes: also when
 * one of them adds a version, and it is no longer only of whoever was deleting it.
 */

import React, { useState } from 'react';
import * as api from '@/api/client';
import { IssueRow } from '@/components/artifacts/ArtifactLinks';
import { BAR_BUTTON, BAR_BUTTON_DANGER, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';
import { DeleteDialog } from '@/components/shared/DeleteDialog';
import { usePolled } from '@/hooks/usePolled';
import { useAppStore } from '@/stores/useAppStore';
import { taskOfCard } from '@/utils/artifacts';
import type { ArtifactDetail, ArtifactListItem } from '@/types';

interface DeleteArtifactButtonProps {
  name: string;
  onClick: React.MouseEventHandler;
  className?: string;
}

/** What opens the dialog, for whoever may delete. */
export function DeleteArtifactButton({ name, onClick, className = '' }: DeleteArtifactButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-label={`Delete ${name}`}
      title="Delete"
      data-testid="artifact-delete"
      className={`${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_DANGER} ${className}`}
    >
      <span className={BAR_ICON} aria-hidden="true">delete</span>
    </button>
  );
}

interface DeleteArtifactDialogProps {
  artifact: ArtifactListItem | ArtifactDetail;
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
}

/** «ART-1, ART-2, and ART-5». */
const inWords = new Intl.ListFormat('en');

/** What the issues that made any of its versions are left without. */
function resultNote({ versions }: ArtifactDetail): string | null {
  const keys = [...new Set(versions.flatMap(({ producer }) => (producer ? [producer.key ?? producer.title] : [])))];
  if (keys.length === 0) return null;
  return `Result of ${inWords.format(keys)}. The ${keys.length === 1 ? 'issue stays' : 'issues stay'}.`;
}

export function DeleteArtifactDialog({ artifact, open, onClose, onDeleted }: DeleteArtifactDialogProps) {
  const { spaceId, id, name } = artifact;
  const [deleting, setDeleting] = useState(false);
  const { data: detail, failed, gone, refresh } = usePolled(`${spaceId}/${id}`, (etag) => api.getArtifact(spaceId, id, etag), { paused: !open });

  const cannot = `“${name}” cannot be deleted`;
  const { canDelete, cards: { total } } = detail ?? artifact;
  if (!canDelete) {
    return <DeleteDialog open={open} onClose={onClose} title={cannot} description="Someone else uploaded some of its versions, so only an admin can delete it." onDelete={null} />;
  }
  if (total > 0) {
    return (
      <DeleteDialog
        open={open}
        onClose={onClose}
        title={cannot}
        description={total === 1 ? 'An issue comes from it. Open it and unlink its source first.' : `${total} issues come from it. Open each one and unlink its source first.`}
        onDelete={null}
      >
        {detail && (
          <ul className="w-full flex flex-col" aria-label="Issues from this document">
            {detail.cards.tasks.map((card) => (
              <li key={card.id}>
                <IssueRow card={card} cameFrom={false} onOpen={() => { onClose(); useAppStore.getState().openDetailPanel(taskOfCard(card)); }} />
              </li>
            ))}
          </ul>
        )}
      </DeleteDialog>
    );
  }

  const remove = async () => {
    if (!detail) return;
    setDeleting(true);
    try {
      await api.deleteArtifact(spaceId, detail.versions[0].id);
      useAppStore.getState().showToast(`${name} deleted`);
      onDeleted();
    } catch (err) {
      // An issue made from it, or a new version, since this last asked: what it says next has it.
      useAppStore.getState().showToast(err instanceof Error ? err.message : 'It could not be deleted.', 'error');
      setDeleting(false);
      refresh();
    }
  };

  const describe = (): string => {
    if (detail) {
      const what = detail.versions.length > 1 ? `the document with its ${detail.versions.length} versions` : 'the document';
      return `This will permanently delete ${what}. This action cannot be undone.`;
    }
    if (gone && !deleting) return 'Someone has already deleted it.';
    return failed && !deleting ? 'Prism could not check what uses it. Check the connection.' : 'Checking what uses it…';
  };

  return (
    <DeleteDialog
      open={open}
      onClose={onClose}
      title={`Delete “${name}”?`}
      description={describe()}
      note={detail && resultNote(detail)}
      onDelete={() => { void remove(); }}
      waits={!detail}
      deleting={deleting}
    />
  );
}
