/**
 * Whether nobody has touched anything for a while, for controls that get out of the way: `wake`
 * brings them back. They stay while `on` is false, and while `held` says that they are in use.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

const IDLE_MS = 2400;

export function useIdle(on: boolean, held: () => boolean): { idle: boolean; wake: () => void } {
  const [idle, setIdle] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const isHeld = useRef(held);
  isHeld.current = held;

  const wake = useCallback(() => {
    setIdle(false);
    window.clearInterval(timer.current);
    if (on) timer.current = window.setInterval(() => setIdle(!isHeld.current()), IDLE_MS);
  }, [on]);

  useEffect(() => {
    wake();
    return () => window.clearInterval(timer.current);
  }, [wake]);

  return { idle, wake };
}
