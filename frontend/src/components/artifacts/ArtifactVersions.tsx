/**
 * The versions of a document, beside it on its page, once there are two: each opens. By an old version,
 * a line that says so and goes to the last.
 */

import { Button } from '@/components/shared/Button';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { formatTimestamp } from '@/utils/formatTimestamp';
import type { ArtifactDetail } from '@/types';

interface ReplacedNoticeProps {
  artifact: ArtifactDetail;
  /** The new version came with this one open: news for whoever is reading it. */
  arrived?: boolean;
  onOpen: (id: string) => void;
}

/**
 * That what is on screen is not the last version, and the way to it: over the document, or under
 * it when the new one arrives, so that what is being read does not move. The region is there
 * before the notice, or a screen reader would not say it.
 */
export function ReplacedNotice({ artifact, arrived = false, onOpen }: ReplacedNoticeProps) {
  const { replacedBy } = artifact;
  return (
    <div role="status" className="flex-shrink-0">
      {replacedBy && (
        <div data-testid="artifact-replaced" className={`flex items-center gap-2.5 px-4 md:px-5 py-2 border-border-subtle bg-surface-elevated ${arrived ? 'border-t animate-fade-in-up' : 'border-b'}`}>
          <span className="material-symbols-outlined text-[18px] leading-none text-text-secondary flex-shrink-0" aria-hidden="true">{arrived ? 'update' : 'history'}</span>
          <p className="min-w-0 flex-1 text-[13px] text-text-primary">
            {arrived
              ? `Version ${replacedBy.version} is here. This is still version ${artifact.version}.`
              : `This is version ${artifact.version}. The last one is version ${replacedBy.version}.`}
          </p>
          <Button variant="secondary" size="sm" className="max-sm:touch-hit flex-shrink-0" onClick={() => onOpen(replacedBy.id)}>Open version {replacedBy.version}</Button>
        </div>
      )}
    </div>
  );
}

interface ArtifactVersionsProps {
  artifact: ArtifactDetail;
  onOpen: (id: string) => void;
}

export function ArtifactVersions({ artifact, onOpen }: ArtifactVersionsProps) {
  const { versions } = artifact;
  if (versions.length < 2) return null;

  return (
    <section className="flex flex-col gap-1.5" aria-labelledby="artifact-versions-label" data-testid="artifact-versions">
      <h2 id="artifact-versions-label" className="flex items-center min-h-8 text-xs font-medium text-text-secondary">Versions</h2>
      <ul className="flex flex-col">
        {versions.map((v) => {
          const current = v.id === artifact.id;
          return (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => { if (!current) onOpen(v.id); }}
                aria-current={current || undefined}
                className={`w-full flex items-baseline gap-2.5 min-h-9 max-sm:touch-hit px-2.5 py-2 rounded-xl text-left focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-fast ${current ? 'bg-surface-variant' : 'hover:bg-surface-variant'}`}
              >
                <span className="text-sm font-semibold text-text-primary tabular-nums min-w-6 flex-shrink-0">v{v.version}</span>
                <span className="min-w-0 flex-1 text-xs text-text-secondary truncate">
                  {v.createdBy}, <time dateTime={v.createdAt} title={formatTimestamp(v.createdAt)}>{formatRelativeTime(v.createdAt)}</time>
                </span>
                {v.id === versions[0].id && <span className="text-xs font-medium text-text-secondary flex-shrink-0">Last</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
