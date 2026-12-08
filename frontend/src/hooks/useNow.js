/**
 * The time, again every `intervalMs` while `ticking`: what reads «12m ago» or turns quiet
 * must change with no new data.
 */
import { useEffect, useState } from 'react';
export function useNow(intervalMs, ticking = true) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!ticking)
            return;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), intervalMs);
        return () => clearInterval(timer);
    }, [intervalMs, ticking]);
    return now;
}
