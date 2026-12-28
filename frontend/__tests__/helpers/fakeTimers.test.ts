import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.useRealTimers(); });

it('a frame still pending when the real timers come back does not take away those that follow', async () => {
  vi.useFakeTimers();
  requestAnimationFrame(() => {});
  vi.useRealTimers();
  const drawn = vi.fn();
  requestAnimationFrame(drawn);
  await vi.waitFor(() => expect(drawn).toHaveBeenCalled());
});
