/** What the screen is, for the layouts that differ in structure and not only in style. */

import { vi } from 'vitest';

const DEVICES = {
  computer: ['min-width: 1024px', 'hover: hover'],
  phone: ['pointer: coarse'],
};

export function onA(device: keyof typeof DEVICES): void {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    matches: DEVICES[device].some((is) => query.includes(is)), media: query, addEventListener() {}, removeEventListener() {},
  }) as never);
}
