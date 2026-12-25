/**
 * Uploading a file as an artifact, from the library, from an issue or as a new version of another:
 * its kind and its size checked before sending it, and a toast that says what really happened.
 */

import * as api from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';
import { tooLarge, viewOf } from '@/utils/artifacts';
import { frameOfFile } from '@/utils/videoFrame';
import type { Artifact, ArtifactLink, ArtifactUpload } from '@/types';

/** The picture of a video just uploaded, from the file that is here. Without one, it is known by its icon. */
async function givePicture(spaceId: string, { id, view, picture }: Artifact, file: File) {
  if (view !== 'video' || picture) return;
  const frame = await frameOfFile(file);
  if (frame) await api.keepArtifactPicture(spaceId, id, frame).catch(() => {});
}

/** @returns What the server answered, or null when nothing was uploaded. */
export async function uploadArtifactFile(
  spaceId: string,
  file: File,
  link?: ArtifactLink,
  onProgress?: (percent: number) => void,
): Promise<ArtifactUpload | null> {
  const { showToast } = useAppStore.getState();
  const problem = viewOf(file.name) ? tooLarge(file) : `Prism does not keep files such as ${file.name}. A video has to be .mp4, .mov or .webm.`;
  if (problem) {
    showToast(problem, 'error');
    return null;
  }
  try {
    const answer = await api.uploadArtifact(spaceId, file, link, onProgress);
    const { artifact, created, sameName, alreadyResultOf } = answer;
    await givePicture(spaceId, artifact, file);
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
