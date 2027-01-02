/**
 * A video as an artifact: the room it is watched in and its controls, what is said when the browser
 * cannot play it or it did not come, and how far an upload has got.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ArtifactPage } from '../../src/components/artifacts/ArtifactPage';
import { IssueResults } from '../../src/components/artifacts/IssueArtifacts';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { artifactDisplayName, artifactIcon, artifactKind, tooLarge, viewOf } from '../../src/utils/artifacts';
import * as api from '../../src/api/client';
import { clock } from '../../src/utils/clock';
import { usePolling } from '../../src/hooks/usePolling';
import { ISSUE, REPORT, REPORT_DETAIL, SPACE, WIREFRAME_DETAIL, fresh } from '../helpers/artifacts';
import { widthOf } from '../helpers/letter';
import type { ArtifactDetail, IssueWait } from '../../src/types';
// @ts-expect-error -- the server's own list, which has no types
import { TYPES, maxBytesOf } from '../../../src/services/artifacts.js';

vi.mock('../../src/api/client', async (original) => ({
  ...(await original<typeof api>()),
  getBoard: vi.fn(async () => null),
  getSpaces: vi.fn(async () => { throw new Error('offline'); }),
  getWaiting: vi.fn(async () => ({ waiting: [], total: 0 })),
  answerWait: vi.fn(async () => ({})),
  getArtifact: vi.fn(),
  listArtifacts: vi.fn(async () => ({ data: { artifacts: [], used: 0, quota: 1 }, etag: null })),
  hasArtifactContent: vi.fn(),
  uploadArtifact: vi.fn(),
}));

const MB = 1024 * 1024;
const CLIP = { id: 'art-clip', name: 'launch.mp4', mime: 'video/mp4', size: 64 * MB };
const LOOSE: ArtifactDetail = { ...WIREFRAME_DETAIL, ...CLIP, view: 'video' };
const MADE: ArtifactDetail = { ...REPORT_DETAIL, ...CLIP, view: 'video', cards: { tasks: [], done: 0, total: 0 } };
/** What whoever reviews it has is in VideoReview.test.tsx. */
const QUESTION = {
  kind: 'question', questionId: 'q', member: { id: 'me', name: 'Ana' }, from: { id: 'iris', name: 'Iris', agent: 'codync' }, since: '2026-12-21T10:00:00.000Z', text: 'Which colour?',
} as unknown as IssueWait;

function Polling() {
  usePolling();
  return null;
}

/** The page of a video whose picture has this size, on a screen that matches these queries. */
async function show(detail: ArtifactDetail = LOOSE, { size = [1920, 1080], screenIs = [] as string[] } = {}) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: screenIs.some((is) => query.includes(is)), media: query, addEventListener() {}, removeEventListener() {} }) as never);
  vi.mocked(api.getArtifact).mockResolvedValue(fresh(detail, '"one"'));
  useAppStore.getState().openArtifact(detail.id, { kind: 'artifacts' });
  render(<><Polling /><ArtifactPage /></>);
  const video = await screen.findByTestId<HTMLVideoElement>('artifact-video');
  await waitFor(() => expect(screen.getByTestId('artifact-page')).toHaveFocus());
  Object.defineProperties(video, { videoWidth: { value: size[0] }, videoHeight: { value: size[1] }, duration: { value: 90 }, readyState: { value: 4 } });
  return video;
}
const start = async (...args: Parameters<typeof show>) => {
  const video = await show(...args);
  fireEvent.loadStart(video);
  fireEvent.loadedMetadata(video);
  return video;
};
const WIDE = ['min-width: 1024px'];
const PHONE = ['pointer: coarse'];
const room = () => screen.getByTestId('video-room');
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const key = (k: string, on: Element = document.activeElement!) => fireEvent.keyDown(on, { key: k });
/** What gets out of the way while it plays. */
const hidden = () => [...room().querySelectorAll('[data-hides]')].filter((el) => el.classList.contains('opacity-0'));

const failWith = (video: HTMLVideoElement, code: number) => {
  Object.defineProperty(video, 'error', { value: { code } });
  fireEvent.error(video);
};
/** What the browser does when it is asked to open it again: nothing, unless a test says. */
let onLoad: (video: HTMLMediaElement) => void;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('MediaError', { MEDIA_ERR_NETWORK: 2, MEDIA_ERR_SRC_NOT_SUPPORTED: 4 });
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], toast: null } as never);
  useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role: 'member' } } } as never);
  localStorage.clear();
  // jsdom plays nothing: what a browser would say of it.
  const paused = new WeakMap<HTMLMediaElement, boolean>();
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(function (this: HTMLMediaElement) { return paused.get(this) ?? true; });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) { paused.set(this, false); fireEvent.play(this); });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) { paused.set(this, true); fireEvent.pause(this); });
  onLoad = () => {};
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function (this: HTMLMediaElement) { onLoad(this); });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a video in its page', () => {
  it('waits where it is, with controls of ours', async () => {
    const video = await start();
    expect(video.controls).toBe(false);
    expect(video).toHaveAttribute('playsinline');
    expect(video.autoplay).toBe(false);
    expect(video).toHaveAttribute('preload', 'metadata');
    expect(video).toHaveAccessibleName('launch.mp4');
    expect(video.src).toMatch(/\/spaces\/space-1\/artifacts\/art-clip\/content#t=/);
    expect(screen.getByRole('heading', { name: 'launch' })).toBeInTheDocument();
    for (const name of ['Play', 'Mute', 'Full screen']) expect(screen.getByRole('button', { name })).toBeEnabled();
    expect(screen.getByRole('slider', { name: 'Position' })).toHaveAttribute('aria-valuetext', '0:00 of 1:30');
  });

  it.each([['a computer', WIDE], ['a phone', PHONE]])('says its time with what is beside it still, on %s', async (_, screenIs) => {
    const video = await start(LOOSE, { screenIs });
    const widths = Array.from({ length: 90 }, (_, second) => {
      video.currentTime = second;
      fireEvent.timeUpdate(video);
      return widthOf(room());
    });
    expect(new Set(widths).size).toBe(1);
  });

  it('puts the lights out while it plays, and back when it stops', async () => {
    const video = await start();
    expect(room()).not.toHaveClass('dark');
    press('Play');
    expect(room()).toHaveClass('dark');
    expect(room()).toHaveAttribute('data-lights', 'off');
    fireEvent.click(video);
    expect(room()).not.toHaveClass('dark');
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('follows what is done to it from outside: it is the video that says how it is', async () => {
    const video = await start();
    act(() => { void video.play(); });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    act(() => { video.muted = true; });
    fireEvent.volumeChange(video);
    expect(screen.getByRole('button', { name: 'Unmute' })).toBeInTheDocument();
  });

  it('is moved with the bar and with the arrows, and never past its ends', async () => {
    const video = await start();
    fireEvent.change(screen.getByRole('slider', { name: 'Position' }), { target: { value: '60' } });
    expect(video.currentTime).toBe(60);
    key('ArrowRight');
    expect(video.currentTime).toBe(65);
    video.currentTime = 2;
    key('ArrowLeft');
    expect(video.currentTime).toBe(0);
  });

  describe('its volume', () => {
    const slider = () => screen.getByRole('slider', { name: 'Volume' });
    /** As the mouse and the arrows do: through these, to the last. */
    const drag = (...through: number[]) => {
      for (const to of through) {
        fireEvent.change(slider(), { target: { value: String(to) } });
        act(() => { vi.advanceTimersByTime(200); });
      }
    };
    /** Long enough to be the one chosen. */
    const leave = () => act(async () => { await vi.advanceTimersByTimeAsync(500); });
    beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); });
    const says = () => [slider().getAttribute('aria-valuetext'), screen.getByRole('button', { name: /mute$/i }).getAttribute('aria-label')];

    it('is moved beside the button that mutes it, and is back where it was after that', async () => {
      const video = await start();
      expect(says()).toEqual(['100%', 'Mute']);
      drag(0.8, 0.3);
      expect([video.volume, ...says()]).toEqual([0.3, '30%', 'Mute']);
      press('Mute');
      expect([video.muted, ...says()]).toEqual([true, '0%', 'Unmute']);
      press('Unmute');
      expect([video.muted, video.volume, ...says()]).toEqual([false, 0.3, '30%', 'Mute']);
    });

    it('at 0 is muted, and comes back to what it was before it was taken there', async () => {
      const video = await start();
      drag(0.6);
      await leave();
      drag(0.4, 0.05, 0);
      expect([video.muted, ...says()]).toEqual([true, '0%', 'Unmute']);
      press('Unmute');
      expect([video.muted, video.volume, ...says()]).toEqual([false, 0.6, '60%', 'Mute']);
    });

    it('sounds again when it is moved while it is muted', async () => {
      const video = await start();
      press('Mute');
      drag(0.5);
      expect([video.muted, video.volume]).toEqual([false, 0.5]);
    });

    it('is that of the next one too, which is not muted for that', async () => {
      await start();
      drag(0.4);
      await leave();
      drag(0.2, 0);
      await leave();
      cleanup();
      const next = await start();
      expect([next.muted, next.volume, ...says()]).toEqual([false, 0.4, '40%', 'Mute']);
    });

    it('has the arrows for itself: they do not move the video', async () => {
      const video = await start();
      video.currentTime = 30;
      key('ArrowRight', slider());
      expect(video.currentTime).toBe(30);
    });

    it('comes back from a 0 that something else set', async () => {
      const video = await start();
      video.volume = 0;
      fireEvent.volumeChange(video);
      press('Unmute');
      expect([video.muted, video.volume]).toEqual([false, 1]);
    });

    it.each(['5', '-1', '0', 'null', '"loud"', 'loud'])('is whole when what was kept is %s', async (kept) => {
      localStorage.setItem('prism-volume', kept);
      const video = await show();
      expect(says()).toEqual(['100%', 'Mute']);
      fireEvent.loadStart(video);
      expect(video.volume).toBe(1);
    });

    it('stays in sight while it is held, still, to listen', async () => {
      await start(LOOSE, { screenIs: WIDE });
      press('Play');
      // jsdom does not know :active.
      const query = Element.prototype.querySelector;
      let held = true;
      vi.spyOn(Element.prototype, 'querySelector').mockImplementation(function (this: Element, selector: string) {
        return held && selector.includes('[name=volume]:active') ? query.call(this, '[name=volume]') : query.call(this, selector);
      });
      await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
      expect(slider()).not.toHaveClass('pointer-events-none');
      held = false;
      await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
      expect(slider()).toHaveClass('pointer-events-none');
    });

    it('is not moved by a finger while it is out of sight', async () => {
      await start(LOOSE, { screenIs: WIDE });
      expect(slider()).not.toHaveClass('pointer-events-none');
      press('Play');
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(slider()).toHaveClass('pointer-events-none');
      // Nor by the mouse that a browser makes up after it, once the slider is back.
      const touch = () => fireEvent(slider(), Object.assign(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }), { pointerType: 'touch' }));
      expect(touch()).toBe(false);
      expect(slider()).not.toHaveClass('pointer-events-none');
      expect(touch()).toBe(true);
    });
  });

  it('Space plays it from anywhere, except on a button, which has its own use for it', async () => {
    const video = await start();
    key(' ');
    expect(video.paused).toBe(false);
    key(' ', screen.getByRole('button', { name: 'Mute' }));
    expect(video.paused).toBe(false);
    key(' ');
    expect(video.paused).toBe(true);
  });

  it('Space held down is one press', async () => {
    const video = await start();
    key(' ');
    for (let i = 0; i < 3; i += 1) fireEvent.keyDown(document.activeElement!, { key: ' ', repeat: true });
    expect(video.paused).toBe(false);
  });

  it('nor with its «…» open, whose arrows do not move it either', async () => {
    const video = await start({ ...LOOSE, canDelete: true });
    video.currentTime = 10;
    press('More for launch.mp4');
    key('ArrowDown', screen.getByRole('menuitem', { name: 'New issue from this' }));
    key('ArrowRight', screen.getByRole('menuitem', { name: 'Upload new version' }));
    key(' ', screen.getByRole('menuitem', { name: 'Upload new version' }));
    expect(video.paused).toBe(true);
    expect(video.currentTime).toBe(10);
  });

  it('nor with a dialog over it; and it does with the focus lost', async () => {
    const video = await start({ ...LOOSE, canDelete: true });
    press('More for launch.mp4');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete video' }));
    key(' ', await screen.findByRole('alertdialog'));
    expect(video.paused).toBe(true);
    press('Cancel');
    await waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull());
    key(' ', document.body);
    expect(video.paused).toBe(false);
  });

  it('one the browser cannot play is a download, and it says why', async () => {
    vi.mocked(api.hasArtifactContent).mockResolvedValue(true);
    onLoad = (el) => fireEvent.error(el);
    failWith(await show(), 4);
    expect(await screen.findByRole('alert')).toHaveTextContent('This browser cannot play this video');
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(2);
    for (const link of screen.getAllByRole('link', { name: 'Download launch.mp4' })) expect(link).toHaveAttribute('download', 'launch.mp4');
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
    screen.getByRole('button', { name: 'Try again' }).focus();
    press('Try again');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('artifact-page')).toHaveFocus();
    failWith(screen.getByTestId('artifact-video'), 4);
    expect(await screen.findByRole('alert')).toHaveTextContent('This browser cannot play this video');
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(4);
  });

  it('one that did not open once is opened again, and nothing is said', async () => {
    const video = await show();
    onLoad = (el) => fireEvent.loadedMetadata(el);
    await act(async () => { failWith(video, 4); });
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('artifact-video')).toBe(video);
    expect(api.hasArtifactContent).not.toHaveBeenCalled();
  });

  it('nor is one shown that would only be heard', async () => {
    vi.mocked(api.hasArtifactContent).mockResolvedValue(true);
    onLoad = (el) => fireEvent.loadedMetadata(el);
    const video = await show(LOOSE, { size: [0, 0] });
    press('Play');
    fireEvent.loadedMetadata(video);
    expect(await screen.findByRole('alert')).toHaveTextContent('cannot play this video');
    expect(video.paused).toBe(true);
    expect(room()).toHaveAttribute('data-lights', 'on');
  });

  it('one that did not come is not blamed on the browser, and can be asked for again', async () => {
    vi.mocked(api.hasArtifactContent).mockResolvedValue(false);
    onLoad = (el) => fireEvent.error(el);
    failWith(await show(), 4);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    press('Try again');
    failWith(screen.getByTestId('artifact-video'), 2);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(api.hasArtifactContent).toHaveBeenCalledTimes(1);
  });

  it('one that fails while it is watched is not opened again from its start without a word', async () => {
    vi.mocked(api.hasArtifactContent).mockResolvedValue(true);
    const video = await start();
    video.currentTime = 42;
    failWith(video, 4);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.load).not.toHaveBeenCalled();
    press('Try again');
    expect(screen.getByTestId<HTMLVideoElement>('artifact-video').src).toMatch(/#t=42$/);
  });

  it('one that is cut goes on from where it was, in its own shape', async () => {
    const video = await start(LOOSE, { size: [1080, 1920], screenIs: WIDE });
    const shapeOf = (el: HTMLElement) => el.parentElement!.style.getPropertyValue('--video-ratio');
    expect(shapeOf(video)).toBe('0.5625');
    video.currentTime = 42;
    press('Play');
    expect(room()).toHaveAttribute('data-lights', 'off');
    failWith(video, 2);   // which pauses nothing by itself
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(room()).toHaveAttribute('data-lights', 'on');
    expect(room()).not.toHaveClass('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    const again = screen.getByTestId<HTMLVideoElement>('artifact-video');
    expect(again.src).toMatch(/#t=42$/);
    expect(shapeOf(again)).toBe('0.5625');
    // Still cut: it does not go back to the start.
    failWith(again, 2);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(screen.getByTestId<HTMLVideoElement>('artifact-video').src).toMatch(/#t=42$/);
  });
});

describe('its controls, out of the way', () => {
  const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); });

  it('go while it plays and nobody touches anything, and come back with the mouse or a key', async () => {
    await start(LOOSE, { screenIs: WIDE });
    await later(5000);
    expect(hidden()).toEqual([]);
    press('Play');
    await later(5000);
    expect(hidden()).not.toEqual([]);
    fireEvent.pointerMove(room());
    expect(hidden()).toEqual([]);
    await later(5000);
    expect(hidden()).not.toEqual([]);
    key('Shift');
    expect(hidden()).toEqual([]);
  });

  it('stay while the keyboard is on one of them', async () => {
    await start(LOOSE, { screenIs: WIDE });
    press('Play');
    // jsdom does not know :focus-visible.
    const query = Element.prototype.querySelector;
    vi.spyOn(Element.prototype, 'querySelector').mockImplementation(function (this: Element, selector: string) {
      return selector.includes(':focus-visible') ? document.activeElement : query.call(this, selector);
    });
    screen.getByRole('button', { name: 'Mute' }).focus();
    await later(8000);
    expect(hidden()).toEqual([]);
  });

  it('a finger only brings them back: what was under it is not pressed', async () => {
    const video = await start(LOOSE, { screenIs: PHONE, size: [1080, 1920] });
    press('Play');
    await later(5000);
    expect(hidden()).not.toEqual([]);
    const tap = (el: Element) => { fireEvent(el, Object.assign(new MouseEvent('pointerdown', { bubbles: true }), { pointerType: 'touch' })); fireEvent.click(el, { detail: 1 }); };
    tap(screen.getByRole('button', { name: 'Mute' }));
    expect(hidden()).toEqual([]);
    expect([video.muted, video.paused]).toEqual([false, false]);
    tap(video);
    expect(video.paused).toBe(true);
  });

  it('what a screen reader or the keyboard presses is pressed, though they are out of sight', async () => {
    const video = await start(LOOSE, { screenIs: PHONE, size: [1080, 1920] });
    press('Play');
    await later(5000);
    fireEvent(video, Object.assign(new MouseEvent('pointerdown', { bubbles: true }), { pointerType: 'touch' }));   // held down, and no click
    await later(5000);
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }), { detail: 0 });
    expect(video.muted).toBe(true);
  });
});

describe('full screen', () => {
  const inFullscreen = async (video: HTMLVideoElement) => {
    const stage = video.parentElement!;
    stage.requestFullscreen = vi.fn(async () => {
      Object.defineProperty(document, 'fullscreenElement', { value: stage, configurable: true });
      fireEvent(document, new Event('fullscreenchange'));
    });
    await act(async () => press('Full screen'));
  };
  afterEach(() => { Reflect.deleteProperty(document, 'fullscreenElement'); });

  it('the page keeps its name, where the title is on the video', async () => {
    await inFullscreen(await start(LOOSE, { screenIs: PHONE, size: [1080, 1920] }));
    expect(screen.getByRole('button', { name: 'Exit full screen' })).toBeInTheDocument();
    expect(screen.getByTestId('artifact-page')).toHaveAccessibleName('launch');
  });

  it("under a finger it is Safari's own, which brings AirPlay", async () => {
    const video = await start(LOOSE, { screenIs: PHONE });
    const native = vi.fn();
    Object.assign(video, { webkitEnterFullscreen: native });
    press('Full screen');
    expect(native).toHaveBeenCalledOnce();
  });

  it('with a mouse it is the room, with its controls, and Escape leaves it without leaving the page', async () => {
    await inFullscreen(await start(LOOSE, { screenIs: WIDE }));
    expect(screen.getByRole('button', { name: 'Exit full screen' })).toBeInTheDocument();
    key('Escape');
    expect(useAppStore.getState().artifactPage).not.toBeNull();
  });
});

describe('what there is to say of a video', () => {
  const asked: ArtifactDetail = { ...MADE, producer: { ...MADE.producer!, category: 'in-progress', statusId: 'in-progress', waitingFor: QUESTION } };

  it.each([['beside it on a computer', WIDE, 'complementary'], ['in a sheet on a phone', PHONE, 'dialog']])('is %s, with what it waits for', async (_, screenIs, role) => {
    await start(asked, { screenIs });
    fireEvent.click(screen.getByTestId('video-details'));
    expect(screen.getByRole(role, { name: 'Details' })).toContainElement(screen.getByTestId('wait-panel'));
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(MADE, '"two"'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Blue' } });
    await act(async () => press('Answer'));
    expect(api.answerWait).toHaveBeenCalledWith('space-1', 'task-1', { text: 'Blue', questionId: 'q' });
    await waitFor(() => expect(screen.queryByTestId('wait-panel')).toBeNull());
  });

  it('an answer half written is there when the sheet is opened again, and the video hears none of its keys', async () => {
    const video = await start(asked, { screenIs: PHONE });
    fireEvent.click(screen.getByTestId('video-details'));
    const field = screen.getByRole('textbox');
    fireEvent.change(field, { target: { value: 'Shorter' } });
    key(' ', field);
    expect(video.paused).toBe(true);
    fireEvent.click(screen.getByTestId('sheet-backdrop'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull());
    fireEvent.click(screen.getByTestId('video-details'));
    expect(screen.getByRole('textbox')).toHaveValue('Shorter');
    key('Escape', screen.getByRole('textbox'));
    expect(screen.getByRole('dialog', { name: 'Details' })).toContainElement(screen.getByRole('button', { name: 'Answer' }));
  });

  describe('with the sheet on its way down', () => {
    const goingDown = async () => {
      const video = await start(MADE, { screenIs: PHONE });
      fireEvent.click(screen.getByTestId('video-details'));
      HTMLElement.prototype.animate = vi.fn(() => ({ finished: new Promise(() => {}), cancel() {} }) as never);
      key('Escape');
      Reflect.deleteProperty(HTMLElement.prototype, 'animate');
      return video;
    };

    it('has its keys back at once', async () => {
      const video = await goingDown();
      key(' ', screen.getByTestId('artifact-page'));
      expect(video.paused).toBe(false);
    });

    it('a second Escape does not close the page too', async () => {
      await goingDown();
      key('Escape', screen.getByTestId('artifact-page'));
      expect(useAppStore.getState().artifactPage).not.toBeNull();
    });
  });

  it('changes while it plays, and the video goes on: a new version is only announced', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const video = await start(MADE, { screenIs: WIDE });
    press('Play');
    video.currentTime = 42;
    await act(() => vi.advanceTimersByTimeAsync(2900));   // out of sight, just before it is known
    expect(hidden()).not.toEqual([]);
    const { id, name, version, createdBy, createdAt } = MADE;
    const next = { id: 'art-clip-2', name, version: 2, createdBy, createdAt, producer: null };
    vi.mocked(api.getArtifact).mockResolvedValue(fresh({
      ...asked, replacedBy: { ...next, mime: CLIP.mime, size: CLIP.size }, versions: [next, { id, name, version, createdBy, createdAt, producer: null }],
    } as ArtifactDetail, '"two"'));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getByTestId('artifact-replaced')).toHaveTextContent('Version 2 is here');
    expect(hidden()).toEqual([]);
    expect(screen.getByTestId('artifact-video')).toBe(video);
    expect([video.currentTime, video.paused]).toEqual([42, false]);
    press('Open version 2');
    expect(useAppStore.getState().artifactPage?.id).toBe('art-clip-2');
  });
});

it.each([[0, '0:00'], [7.9, '0:07'], [750, '12:30'], [3725, '1:02:05']])('%f seconds read %s', (seconds, says) => expect(clock(seconds)).toBe(says));

describe('uploading one', () => {
  const pick = (file: File) => fireEvent.change(screen.getByTestId('artifact-result-input'), { target: { files: [file] } });

  it('says how far it has got, and then has it', async () => {
    let finish: (answer: Awaited<ReturnType<typeof api.uploadArtifact>>) => void = () => {};
    vi.mocked(api.uploadArtifact).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<IssueResults spaceId="space-1" task={ISSUE} canEdit onChanged={() => {}} onOpen={() => {}} />);
    pick(new File(['x'], 'launch.mp4'));
    const button = screen.getByRole('button', { name: 'Uploading… 0%' });
    act(() => vi.mocked(api.uploadArtifact).mock.calls[0][3]!(42));
    expect(button).toHaveTextContent('Uploading… 42%');
    expect(button).toHaveAttribute('aria-busy', 'true');
    await act(async () => finish({ artifact: { ...REPORT, ...CLIP, view: 'video' }, created: true, sameName: [] }));
    expect(screen.queryByRole('button', { name: /Uploading/ })).not.toBeInTheDocument();
  });

  it.each([
    ['launch.mp4', 200 * MB + 1, /A video can be 200 MB at most/],
    ['report.pdf', 5 * MB + 1, /An artifact can be 5 MB at most/],
    ['old.avi', 10, /cannot keep old\.avi\. It takes documents .* videos \(\.mp4, \.mov, \.webm\) and audio \(\.mp3, \.m4a, \.wav\)/],
  ])('%s of %i bytes is refused before it is sent', async (name, size, says) => {
    render(<IssueResults spaceId="space-1" task={ISSUE} canEdit onChanged={() => {}} onOpen={() => {}} />);
    pick(Object.defineProperty(new File(['x'], name), 'size', { value: size }));
    await waitFor(() => expect(useAppStore.getState().toast?.message).toMatch(says));
    expect(api.uploadArtifact).not.toHaveBeenCalled();
  });
});

describe('what the board knows of a video from its name', () => {
  it('is that it is one', () => {
    expect([artifactIcon(CLIP.name), artifactKind(CLIP), artifactDisplayName(CLIP.name)]).toEqual(['movie', 'MP4 video · 64 MB', 'launch']);
  });

  it('is, for every kind, the same as the server', () => {
    for (const [ext, type] of Object.entries<{ view: string }>(TYPES)) {
      const name = `a.${ext}`;
      expect(viewOf(name), ext).toBe(type.view);
      expect([tooLarge({ name, size: maxBytesOf(type) }), tooLarge({ name, size: maxBytesOf(type) + 1 }) !== null], ext).toEqual([null, true]);
    }
  });
});
