/** What the pages of the artifacts say in the place of one that is not seen: that it loads, that it could not, or that Prism does not open it. */

import type { ReactNode } from 'react';
import { artifactContentUrl } from '@/api/client';
import type { ArtifactRef } from '@/types';

interface ArtifactViewerProps {
  spaceId: string;
  artifact: ArtifactRef;
}

const TONAL = 'inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-medium bg-primary/[0.12] text-primary hover:bg-primary/[0.20] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press';

export function Placeholder({ icon, children, role }: { icon: string; children: ReactNode; role?: 'status' | 'alert' }) {
  return (
    <div role={role} className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="material-symbols-outlined text-[32px] leading-none text-text-tertiary" aria-hidden="true">{icon}</span>
      <div className="text-sm text-text-secondary max-w-[40ch]">{children}</div>
    </div>
  );
}

export function DownloadLink({ spaceId, artifact, label }: ArtifactViewerProps & { label: string }) {
  return (
    <a href={artifactContentUrl(spaceId, artifact.id)} download={artifact.name} className={TONAL}>
      <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">download</span>
      {label}
    </a>
  );
}

export function RetryButton({ onRetry }: { onRetry: () => void }) {
  return (
    <button type="button" onClick={onRetry} className={TONAL}>
      <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">refresh</span>
      Try again
    </button>
  );
}

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <Placeholder icon="error" role="alert">
      <p>This document could not be loaded.</p>
      <div className="mt-3"><RetryButton onRetry={onRetry} /></div>
    </Placeholder>
  );
}

export function Loading() {
  return <div role="status" className="h-full animate-pulse bg-surface-variant/60"><span className="sr-only">Loading document</span></div>;
}

/** One with no page of its own, as a PDF. */
export function ArtifactViewer({ spaceId, artifact }: ArtifactViewerProps) {
  return (
    <Placeholder icon="picture_as_pdf">
      <p>Prism does not open this kind of document here.</p>
      <div className="mt-3"><DownloadLink spaceId={spaceId} artifact={artifact} label={`Download ${artifact.name}`} /></div>
    </Placeholder>
  );
}
