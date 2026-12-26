/** Parts of a file, on the server or on this device, without holding all of it. */

import type { ReadBytes } from '@/utils/mp4';

/** Of a file on the server. All of it is not what was asked for. */
export const readerOf = (url: string, signal: AbortSignal): ReadBytes => async (from, to) => {
  const res = await fetch(url, { headers: { Range: `bytes=${from}-${to - 1}` }, signal });
  if (res.status !== 206) {
    await res.body?.cancel();
    throw new Error(`Asked for a part of a file, and got ${res.status}`);
  }
  return res.arrayBuffer();
};

export const readerOfFile = (file: Blob): ReadBytes => (from, to) => file.slice(from, to).arrayBuffer();
