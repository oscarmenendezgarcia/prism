/** That a video or an audio has a newer version, with the way to it. It goes over the page: what is under it stays where it is. */

import { Button } from '@/components/shared/Button';
import type { ArtifactDetail } from '@/types';

interface VersionNewsProps {
  artifact: ArtifactDetail;
  /** Whether it already had it when it was opened. */
  wasOld: boolean;
  onOpen: (id: string) => void;
  className: string;
}

/** Under the bar at the top, in the middle. */
export const NEWS_PLACE = 'absolute left-1/2 top-2 -translate-x-1/2 z-10';
export const NEWS_LOOK = 'rounded-full bg-surface-elevated shadow-lg p-1.5 pl-4 animate-fade-in-up';

export function VersionNews({ artifact: { version, replacedBy }, wasOld, onOpen, className }: VersionNewsProps) {
  if (!replacedBy) return null;
  return (
    <div data-testid="artifact-replaced" className={`flex items-center gap-3 text-[13px] font-medium text-text-primary whitespace-nowrap ${className}`}>
      {wasOld ? `This is version ${version}` : `Version ${replacedBy.version} is here`}
      <Button variant="secondary" size="sm" className="pointer-coarse:touch-hit" onClick={() => onOpen(replacedBy.id)}>Open<span className="sr-only"> version {replacedBy.version}</span></Button>
    </div>
  );
}
