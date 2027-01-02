/**
 * The «…» of an artifact, in the bar of its page: a new issue from it, its next version and, last, deleting
 * it. While a version goes up, how far it has got is beside it.
 */

import { useRef, useState } from 'react';
import { UploadButton } from '@/components/artifacts/UploadButton';
import { uploadArtifactFile } from '@/components/artifacts/uploadArtifactFile';
import type { ContextMenuItem } from '@/components/shared/ContextMenu';
import { MoreMenu } from '@/components/shared/MoreMenu';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import type { ArtifactDetail } from '@/types';

interface ArtifactMenuProps {
  artifact: ArtifactDetail;
  onNewIssue: () => void;
  onDelete: () => void;
  onOpenVersion: (id: string) => void;
  /** The upload was refused: maybe someone replaced this version meanwhile. */
  onRefused: () => void;
}

const kindOf = ({ view }: ArtifactDetail) => (view === 'video' || view === 'audio' ? view : 'document');

export function ArtifactMenu({ artifact, onNewIssue, onDelete, onOpenVersion, onRefused }: ArtifactMenuProps) {
  const canEdit = useCanEdit();
  const [progress, setProgress] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const items: ContextMenuItem[] = [
    ...(canEdit ? [{ id: 'issue', label: 'New issue from this', icon: 'add' }] : []),
    // A new version follows the last one.
    ...(canEdit && !artifact.replacedBy ? [{ id: 'version', label: 'Upload new version', icon: 'upload', disabled: progress !== null }] : []),
    ...(artifact.canDelete ? [{ id: 'delete', label: `Delete ${kindOf(artifact)}`, icon: 'delete', danger: true, separated: canEdit }] : []),
  ];
  if (items.length === 0) return null;

  const onSelect = (id: string) => {
    if (id === 'issue') onNewIssue();
    else if (id === 'version') input.current?.click();
    else if (id === 'delete') onDelete();
  };

  const upload = async (file: File) => {
    setProgress(0);
    try {
      const answer = await uploadArtifactFile(artifact.spaceId, file, { replaces: artifact.id }, setProgress);
      // Whoever left the page while it uploaded is not brought back.
      if (useAppStore.getState().artifactPage?.id !== artifact.id) return;
      if (answer) onOpenVersion(answer.artifact.id);
      else onRefused();
    } finally {
      setProgress(null);
    }
  };

  return (
    <>
      {canEdit && (
        <>
          <p role="status" className="sr-only">{progress !== null ? 'Uploading a new version…' : ''}</p>
          {/* Also once it is replaced: whoever was choosing a file is told, instead of losing it. */}
          <UploadButton
            offered={progress !== null}
            label="Upload new version"
            variant="ghost"
            inputLabel="Upload a new version of this document"
            inputTestId="artifact-version-input"
            inputRef={input}
            progress={progress}
            short
            className="max-sm:px-1"
            onFile={(file) => { void upload(file); }}
          />
        </>
      )}
      <MoreMenu label={`More for ${artifact.name}`} items={items} onSelect={onSelect} />
    </>
  );
}
