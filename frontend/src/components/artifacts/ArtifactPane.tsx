/**
 * The main pane of an issue that has a document: the document itself, with a slim bar that
 * says what it is to the issue. «Document first»: the fields of the issue go beside it.
 */

import React, { useRef } from 'react';
import { artifactContentUrl } from '@/api/client';
import { ArtifactViewer } from '@/components/artifacts/ArtifactViewer';
import { artifactIcon, formatBytes } from '@/utils/artifacts';
import type { ArtifactRef } from '@/types';
import type { ArtifactRole } from '@/components/artifacts/ArtifactFields';

interface ArtifactPaneProps {
  spaceId: string;
  artifact: ArtifactRef;
  role: ArtifactRole;
  /** Back from a result to the source, or close the pane when the issue has no source. */
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
}

// 36px to the thumb on a phone, the density of the panel's own 28px buttons on a desktop.
const ICON_BUTTON = 'h-9 w-9 md:h-7 md:w-7 flex items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant hover:text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-fast flex-shrink-0';

export function ArtifactPane({ spaceId, artifact, role, onClose, closeLabel, className = '' }: ArtifactPaneProps) {
  const section = useRef<HTMLElement>(null);
  /**
   * The frame is deliberately out of the tab order — a document that takes the main pane would
   * otherwise swallow the keyboard. Reading it stays one explicit step.
   */
  const readDocument = () => {
    section.current?.querySelector<HTMLIFrameElement>('iframe[data-testid="artifact-frame"]')?.focus();
  };

  return (
    <section ref={section} className={`min-w-0 min-h-0 flex-col ${className}`} aria-label={`${role === 'source' ? 'Source' : 'Result'}: ${artifact.name}`} data-testid="artifact-pane">
      <div className="flex items-center gap-2 h-10 px-2 md:px-4 border-b border-border/40 flex-shrink-0">
        <span className="material-symbols-outlined text-[16px] leading-none text-primary flex-shrink-0 md:ml-2" aria-hidden="true">{artifactIcon(artifact.name)}</span>
        <span className="text-[11px] font-medium text-text-tertiary flex-shrink-0">{role === 'source' ? 'Source' : 'Result'}</span>
        <span className="text-xs text-text-primary truncate min-w-0" title={artifact.name}>{artifact.name}</span>
        {artifact.size != null && <span className="text-[11px] text-text-tertiary flex-shrink-0">{formatBytes(artifact.size)}</span>}
        <div className="flex-1" />
        <button
          type="button"
          onClick={readDocument}
          aria-label="Read the document"
          title="Read the document"
          className={`${ICON_BUTTON} gap-1 w-auto px-2 md:px-1.5 text-[11px] text-text-secondary`}
        >
          <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">visibility</span>
          <span className="hidden md:inline" aria-hidden="true">Read</span>
        </button>
        <a
          href={artifactContentUrl(spaceId, artifact.id, { download: true })}
          download={artifact.name}
          aria-label={`Download ${artifact.name}`}
          title="Download"
          className={ICON_BUTTON}
        >
          <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">download</span>
        </a>
        {onClose && (
          <button type="button" onClick={onClose} aria-label={closeLabel ?? 'Close document'} title={closeLabel ?? 'Close document'} className={ICON_BUTTON}>
            <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">{role === 'result' ? 'undo' : 'close'}</span>
          </button>
        )}
      </div>
      <div className="flex-1 min-h-0">
        <ArtifactViewer spaceId={spaceId} artifact={artifact} />
      </div>
    </section>
  );
}
