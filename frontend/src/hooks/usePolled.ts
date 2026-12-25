/**
 * Something the server has, kept up to date while it is on screen: asked for at once, and again on
 * every poll of the board. An answer that nothing changed renders nothing. When one fails, what
 * was last seen stays, and the next poll tries again; but what was deleted does not stay.
 */

import { useEffect, useReducer, useRef, useState } from 'react';
import type { Fresh } from '@/api/client';
import { onPoll } from '@/hooks/usePolling';

interface Held<T> {
  key: string;
  /** Null when it could not be read yet. */
  data: T | null;
  etag: string | null;
  /** It was there, or was to be, and the server no longer has it. */
  gone?: boolean;
}

interface PolledOptions {
  /** Covered by something else: nothing is asked for, and what there was stays. */
  paused?: boolean;
  /** When this changes, so may have the answer: ask at once instead of on the next poll. */
  refreshOn?: string;
}

/**
 * @param key  What is asked for: another one starts over, and null asks for nothing and forgets.
 * @param read Asks for it, given the version that is already here.
 * @returns `failed` only while there is nothing to show because it could not be read, and `gone`
 *   when that is because the server says there is no such thing.
 */
export function usePolled<T>(
  key: string | null,
  read: (etag: string | null) => Promise<Fresh<T>>,
  { paused = false, refreshOn }: PolledOptions = {},
): { data: T | null; failed: boolean; gone: boolean; refresh: () => void } {
  const [held, setHeld] = useState<Held<T> | null>(null);
  // After a write, for example. What was on its way was asked before it, and is dropped.
  const [refreshes, refresh] = useReducer((n: number) => n + 1, 0);
  const latest = useRef({ held, read });
  latest.current = { held, read };

  useEffect(() => {
    if (key === null) setHeld(null);
    if (key === null || paused) return undefined;
    let live = true;
    let sent = 0;
    let applied = 0;
    const ask = async () => {
      const request = ++sent;
      const { held: known, read: readNow } = latest.current;
      try {
        const fresh = await readNow(known?.key === key ? known.etag : null);
        // On a slow network, a later one may have been answered first.
        if (!live || request < applied) return;
        applied = request;
        if (fresh) setHeld({ key, ...fresh });
      } catch (err) {
        if (!live) return;
        const gone = (err as { status?: number }).status === 404;
        if (gone) applied = Math.max(applied, request);
        setHeld((now) => {
          const stays = now?.key === key && (now.gone || !gone);
          return stays ? now : { key, data: null, etag: null, gone };
        });
      }
    };
    void ask();
    const stop = onPoll(() => void ask());
    return () => {
      live = false;
      stop();
    };
  }, [key, paused, refreshOn, refreshes]);

  const mine = held?.key === key ? held : null;
  return { data: mine?.data ?? null, failed: mine !== null && mine.data === null, gone: mine?.gone ?? false, refresh };
}
