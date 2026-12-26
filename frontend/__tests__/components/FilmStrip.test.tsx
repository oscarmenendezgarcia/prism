/** The frames of a video on the way to move along it: how they are read from the server, and drawn. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FilmStrip } from '../../src/components/artifacts/FilmStrip';
import type { VideoPlayer } from '../../src/hooks/useVideo';
import { filmStrip, type StripFrame } from '../../src/utils/filmStrip';
import { keyFrames } from '../../src/utils/keyframes';

vi.mock('../../src/utils/keyframes', async (original) => ({ ...(await original<object>()), keyFrames: vi.fn() }));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('reading them', () => {
  const ask = () => filmStrip('/clip.mp4', 1000, 12, new AbortController().signal);
  const cancel = vi.fn(async () => {});
  const answers = (status: number) => vi.stubGlobal('fetch', vi.fn(async () => ({ status, body: { cancel }, arrayBuffer: async () => new ArrayBuffer(4) })));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(keyFrames).mockImplementation(async (read) => { await read(10, 14); return { clip: new Blob(['clip']), times: [0, 4.5] }; });
    URL.createObjectURL = () => 'blob:clip';
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage() {} } as never);
    // What a browser does with a clip of a second for each.
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLVideoElement) {
      Object.defineProperties(this, { videoWidth: { value: 1920 }, videoHeight: { value: 1080 } });
      setTimeout(() => fireEvent.loadedMetadata(this));
    });
    vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'set').mockImplementation(function (this: HTMLVideoElement) { setTimeout(() => fireEvent.seeked(this)); });
  });

  it('asks for some bytes, and gives each frame with its moment', async () => {
    answers(206);
    const frames = await ask();
    expect(fetch).toHaveBeenCalledWith('/clip.mp4', expect.objectContaining({ headers: { Range: 'bytes=10-13' } }));
    expect(frames!.map(({ time, picture }) => [time, picture.width, picture.height])).toEqual([[0, 199, 112], [4.5, 199, 112]]);
    expect(document.querySelector('video')).toBeNull();
  });

  it('has none, and downloads nothing, where the server only gives the whole of it', async () => {
    answers(200);
    expect(await ask()).toBeNull();
    expect(cancel).toHaveBeenCalledOnce();
  });

  /** What the browser does each time it is given the clip; past the last one, that again. */
  const opening = (...does: Array<(video: HTMLVideoElement) => void>) => {
    let times = 0;
    return vi.spyOn(HTMLMediaElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLVideoElement) {
      Object.defineProperties(this, { videoWidth: { value: 1920 }, videoHeight: { value: 1080 } });
      const doesNow = does[Math.min(times, does.length - 1)];
      times += 1;
      setTimeout(() => doesNow(this));
    });
  };

  it('opens them again when the browser fails to, without asking the server again', async () => {
    answers(206);
    const opened = opening(fireEvent.error, fireEvent.loadedMetadata);
    expect(await ask()).toHaveLength(2);
    expect(opened).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('has none when they never open', async () => {
    answers(206);
    const opened = opening(fireEvent.error);
    expect(await ask()).toBeNull();
    expect(opened).toHaveBeenCalledTimes(3);
  });

  it('waits no longer for having tried more than once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      answers(206);
      const opened = opening((video) => { setTimeout(() => fireEvent.error(video), 5000); }, () => {});
      const done = vi.fn();
      void ask().then(done);
      await vi.advanceTimersByTimeAsync(19_900);
      expect(done).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(done).toHaveBeenCalledWith(null);
      expect(opened).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not open them again for nobody', async () => {
    answers(206);
    const asked = new AbortController();
    const opened = opening((video) => { asked.abort(); fireEvent.error(video); });
    expect(await filmStrip('/clip.mp4', 1000, 12, asked.signal)).toBeNull();
    expect(opened).toHaveBeenCalledOnce();
  });
});

describe('drawing them', () => {
  const player = { video: { current: null }, duration: 10, second: 0, playing: false, seek: vi.fn() } as unknown as VideoPlayer;
  const frame = (time: number) => ({ time, picture: { width: 200, height: 100, time } }) as unknown as StripFrame;

  it('fills the strip, each cell with the last frame before its moment', () => {
    const drawn: number[] = [];
    vi.stubGlobal('ResizeObserver', class { constructor(private call: () => void) {} observe() { this.call(); } disconnect() {} });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(50);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: (picture: { time: number }) => drawn.push(picture.time) } as never);
    render(<FilmStrip frames={[frame(0), frame(4)]} player={player} notes={[]} onNote={() => {}} />);
    // Of five cells, their middles are at 1, 3, 5, 7 and 9.
    expect(drawn).toEqual([0, 0, 4, 4, 4]);
  });

  it('is the line of any video, when there are none', () => {
    render(<FilmStrip frames={null} player={player} notes={[]} onNote={() => {}} />);
    expect(screen.queryByTestId('film-strip')).toBeNull();
    expect(screen.getByRole('slider', { name: 'Position' })).toHaveClass('seek-bar');
  });

  it('moves the video to where it is pressed, and along with the finger', () => {
    render(<FilmStrip frames={[frame(0)]} player={player} notes={[]} onNote={() => {}} />);
    const strip = screen.getByTestId('video-timeline');
    vi.spyOn(strip, 'getBoundingClientRect').mockReturnValue({ left: 100, width: 500 } as DOMRect);
    const at = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', clientX: number) => {
      const event = new MouseEvent(type.toLowerCase(), { bubbles: true, clientX, button: 0 });
      Object.assign(event, { isPrimary: true, pointerId: 1 });
      fireEvent(strip, event);
    };
    at('pointerMove', 300);
    expect(player.seek).not.toHaveBeenCalled();
    at('pointerDown', 350);
    at('pointerMove', 700);
    at('pointerUp', 700);
    at('pointerMove', 200);
    expect(vi.mocked(player.seek).mock.calls.flat()).toEqual([5, 10]);
  });
});
