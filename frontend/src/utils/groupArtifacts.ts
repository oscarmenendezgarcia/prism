/** The artifacts of a list under the issue that made them. */

import type { ArtifactIssue, ArtifactListItem } from '@/types';

export interface ArtifactGroup {
  id: string;
  /** Null for an artifact that no issue made, which is on its own. */
  issue: ArtifactIssue | null;
  artifacts: ArtifactListItem[];
}

/** Each issue where its first artifact is, and its artifacts in the order they came. */
export function groupArtifacts(artifacts: ArtifactListItem[]): ArtifactGroup[] {
  const groups = new Map<string, ArtifactGroup>();
  for (const artifact of artifacts) {
    const id = artifact.producer?.id ?? artifact.id;
    const group = groups.get(id);
    if (group) group.artifacts.push(artifact);
    else groups.set(id, { id, issue: artifact.producer, artifacts: [artifact] });
  }
  return [...groups.values()];
}
