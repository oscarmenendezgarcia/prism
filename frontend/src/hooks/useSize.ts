import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** The size of an element, following it. 0 until it is known. */
export function useSize<T extends Element>(): [RefObject<T | null>, { width: number; height: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => {
      const { width, height } = el.getBoundingClientRect();
      setSize((now) => (now.width === width && now.height === height ? now : { width, height }));
    };
    read();
    const following = new ResizeObserver(read);
    following.observe(el);
    return () => following.disconnect();
  }, []);
  return [ref, size];
}
