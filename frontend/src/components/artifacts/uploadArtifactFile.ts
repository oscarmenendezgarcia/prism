/**
 * Uploading a file as an artifact, from the library, from an issue or as a new version of another: the size checked before
 * sending it, and a toast that says what really happened.
 */

import * as api from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';
import { formatBytes } from '@/utils/artifacts';
import type { ArtifactLink, ArtifactUpload } from '@/types';

export const ARTIFACT_MAX_BYTES = 5 * 1024 * 1024;

/** @returns What the server answered, or null when nothing was uploaded. */
export async function uploadArtifactFile(
  spaceId: string,
  file: File,
  link?: ArtifactLink,
): Promise<ArtifactUpload | null> {
  const { showToast } = useAppStore.getState();
  if (file.size > ARTIFACT_MAX_BYTES) {
    showToast(`${file.name} is ${formatBytes(file.size)}. An artifact can be 5 MB at most.`, 'error');
    return null;
  }
  try {
    const answer = await api.uploadArtifact(spaceId, file, link);
    const { artifact, created, sameName, alreadyResultOf } = answer;
    const note = !created
      ? ' The space already had it.'
      : sameName.length > 0 ? ' Another document has that name; its page can add a version.' : '';
    // The bytes may already be the result of another card: the artifact is that one, and this
    // card got nothing. Saying so beats a green tick over an empty list.
    const taken = alreadyResultOf ? ' Already the result of another issue.' : '';
    const as = link && 'as' in link ? link.as : null;
    const verb = as === 'source' ? 'Linked' : as === 'result' ? 'Added' : 'Uploaded';
    const what = link && 'replaces' in link ? `version ${artifact.version} of this document` : artifact.name;
    showToast(`${verb} ${what}.${note}${taken}`, created || !alreadyResultOf ? 'success' : 'error');
    return answer;
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'The upload failed.', 'error');
    return null;
  }
}
