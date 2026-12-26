/**
 * A frame of a video to know it by, taken by the browser: the server cannot open one. Black, white or
 * anything as plain says nothing of a video, so it is not taken: another moment may have a better one.
 */

/** A frame, and how long its video lasts: null for a recording that does not say it. */
export interface Frame {
  jpeg: Blob;
  seconds: number | null;
}

/** Of the longest side: twice what a card of the board measures, for a dense screen. */
const LONGEST = 640;
const QUALITY = 0.8;
/** It is judged by this many pixels a side. */
const SAMPLE = 32;
/** How much the light of a frame has to vary, of 255, to show something. */
const LEAST_VARIATION = 10;
/** Where to look in a file, as parts of it: past the title or the fade it may begin with, first. */
const MOMENTS = [0.1, 0.3, 0.6, 0];
/** An upload does not wait longer for its picture. */
const PATIENCE_MS = 5000;

/** Whether some pixels, as a canvas gives them, are all much the same. */
export function isPlain(pixels: Uint8ClampedArray): boolean {
  const light: number[] = [];
  for (let i = 0; i < pixels.length; i += 4) light.push(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
  const mean = light.reduce((sum, l) => sum + l, 0) / light.length;
  return Math.sqrt(light.reduce((sum, l) => sum + (l - mean) ** 2, 0) / light.length) < LEAST_VARIATION;
}

export function draw(video: HTMLVideoElement, width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  pen?.drawImage(video, 0, 0, width, height);
  return { canvas, pen };
}

/** The frame a video is at, or null when it has none yet or it is plain. */
export async function frameOf(video: HTMLVideoElement): Promise<Frame | null> {
  const { videoWidth, videoHeight, duration } = video;
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !videoWidth || !videoHeight) return null;
  const { pen } = draw(video, SAMPLE, SAMPLE);
  if (!pen || isPlain(pen.getImageData(0, 0, SAMPLE, SAMPLE).data)) return null;
  const scale = Math.min(1, LONGEST / Math.max(videoWidth, videoHeight));
  const { canvas } = draw(video, Math.max(1, Math.round(videoWidth * scale)), Math.max(1, Math.round(videoHeight * scale)));
  const jpeg = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/jpeg', QUALITY); });
  return jpeg && { jpeg, seconds: Number.isFinite(duration) && duration > 0 ? duration : null };
}

/** Waits for an event of a video, unless it fails first. */
export const next = (video: HTMLVideoElement, event: string) => new Promise<void>((resolve, reject) => {
  video.addEventListener(event, () => resolve(), { once: true });
  video.addEventListener('error', () => reject(new Error('This browser cannot open that video.')), { once: true });
});

async function lookThrough(video: HTMLVideoElement): Promise<Frame | null> {
  await next(video, 'loadedmetadata');
  const length = Number.isFinite(video.duration) ? video.duration : 0;
  for (const at of new Set(MOMENTS.map((part) => part * length))) {
    const there = next(video, 'seeked');
    video.currentTime = at;
    await there;
    const frame = await frameOf(video);
    if (frame) return frame;
  }
  return null;
}

/** Opens a video that is on this device, unseen, while `look` looks at it. Null when this browser cannot, or not in `patienceMs`. */
export async function openUnseen<T>(file: Blob, look: (video: HTMLVideoElement) => Promise<T>, patienceMs: number): Promise<T | null> {
  const video = document.createElement('video');
  let url: string | null = null;
  try {
    url = URL.createObjectURL(file);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;
    // Safari draws nothing of one that is not in the page. It is there unseen, while it is looked through.
    video.className = 'fixed top-0 left-0 size-px opacity-0 pointer-events-none';
    video.ariaHidden = 'true';
    document.body.append(video);
    return await Promise.race([look(video), new Promise<null>((resolve) => { setTimeout(resolve, patienceMs, null); })]);
  } catch {
    return null;
  } finally {
    video.remove();
    if (url) {
      // Let go of the file, which may be 200 MB.
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    }
  }
}

/** A frame of a file that is on this device, or null when this browser gets none good from it. */
export const frameOfFile = (file: File): Promise<Frame | null> => openUnseen(file, lookThrough, PATIENCE_MS);
