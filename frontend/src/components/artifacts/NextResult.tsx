/** The other videos and audio of the issue, reviewed with this one: each press goes to the next. */

import { BAR_BUTTON, BAR_BUTTON_IDLE, BAR_ICON } from '@/components/shared/barButton';
import { artifactDisplayName, viewOf } from '@/utils/artifacts';
import type { ArtifactDetail } from '@/types';

const WHAT: Partial<Record<string, string>> = { video: 'Video', audio: 'Audio' };

export function NextResult({ artifact: { id, producer }, onOpen }: { artifact: ArtifactDetail; onOpen: (id: string) => void }) {
  const results = (producer?.results ?? []).filter(({ name }) => WHAT[viewOf(name) ?? '']);
  const at = results.findIndex((result) => result.id === id);
  if (at < 0 || results.length < 2) return null;
  const next = results[(at + 1) % results.length];
  const kinds = new Set(results.map(({ name }) => WHAT[viewOf(name)!]));
  return (
    <button type="button" onClick={() => onOpen(next.id)} aria-label={`${kinds.size === 1 ? [...kinds][0] : 'Result'} ${at + 1} of ${results.length}. Next: ${artifactDisplayName(next.name)}`} title={`Next: ${artifactDisplayName(next.name)}`} data-testid="next-video" className={`${BAR_BUTTON} ${BAR_BUTTON_IDLE} gap-1 pl-3 pr-1.5`}>
      {at + 1} of {results.length}
      <span className={BAR_ICON} aria-hidden="true">chevron_right</span>
    </button>
  );
}
