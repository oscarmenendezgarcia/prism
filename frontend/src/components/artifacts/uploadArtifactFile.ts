/**
 * Uploading a file as an artifact, from the library, from an issue or as a new version of another:
 * its kind and its size checked before sending it, and a toast that says what really happened.
 */

import * as api from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';
import { tooLarge, viewOf } from '@/utils/artifacts';
import { readerOfFile } from '@/utils/readBytes';
import { frameOfFile, type Frame } from '@/utils/videoFrame';
import { isWaveForHere, takeWave } from '@/utils/wave';
import type { Artifact, ArtifactLink, ArtifactUpload } from '@/types';

/** The picture of a video just uploaded. Without one, it is known by its icon. */
async function givePicture(spaceId: string, { id, picture }: Artifact, frame: Frame | null) {
  if (frame && !picture) await api.keepArtifactPicture(spaceId, id, frame).catch(() => {});
}

/** One at a time, however many are uploaded. */
let waves = Promise.resolve();

/** The wave of a sound, or of a video that has it. Nobody waits for it: without one, whoever opens it takes it. */
async function giveWave(spaceId: string, { id, mime, wave }: Artifact, file: File) {
  if (wave || !isWaveForHere(file.size, mime)) return;
  const taken = await takeWave(readerOfFile(file), file.size, mime);
  if (taken) await api.keepArtifactWave(spaceId, id, taken).catch(() => {});
}

/** @returns What the server answered, or null when nothing was uploaded. */
export async function uploadArtifactFile(
  spaceId: string,
  file: File,
  link?: ArtifactLink,
  onProgress?: (percent: number) => void,
): Promise<ArtifactUpload | null> {
  const { showToast } = useAppStore.getState();
  const problem = viewOf(file.name) ? tooLarge(file) : `Prism cannot keep ${file.name}. It takes documents (.md, .html, .pdf, .txt, .csv, .json), images, videos (.mp4, .mov, .webm), their subtitles (.vtt) and audio (.mp3, .m4a, .wav).`;
  if (problem) {
    showToast(problem, 'error');
    return null;
  }
  // While it goes up, so that nobody waits for it.
  const taken = viewOf(file.name) === 'video' ? frameOfFile(file) : null;
  try {
    const answer = await api.uploadArtifact(spaceId, file, link, onProgress);
    const { artifact, created, sameName, alreadyResultOf } = answer;
    await givePicture(spaceId, artifact, await taken);
    waves = waves.then(() => giveWave(spaceId, artifact, file)).catch(() => {});
    const note = !created
      ? ' The space already had it.'
      : sameName.length > 0 ? ' Another document has that name; its page can add a version.' : '';
    // The bytes may already be the result of another card: the artifact is that one, and this
    // card got nothing. Saying so beats a green tick over an empty list.
    const others = alreadyResultOf ? ' Already the result of another issue.' : '';
    const as = link && 'as' in link ? link.as : null;
    const verb = as === 'source' ? 'Linked' : as === 'result' ? 'Added' : 'Uploaded';
    const what = link && 'replaces' in link ? `version ${artifact.version} of this document` : artifact.name;
    showToast(`${verb} ${what}.${note}${others}`, created || !alreadyResultOf ? 'success' : 'error');
    return answer;
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'The upload failed.', 'error');
    return null;
  }
}
