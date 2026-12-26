/**
 * A video is known by a frame of it: which ones are any good, who takes it and when, and how the
 * library, an issue and its card show it, or do without.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { ArtifactsView } from '../../src/components/artifacts/ArtifactsView';
import { IssueResults } from '../../src/components/artifacts/IssueArtifacts';
import { uploadArtifactFile } from '../../src/components/artifacts/uploadArtifactFile';
import { TaskCard } from '../../src/components/board/TaskCard';
import { useVideoPicture } from '../../src/hooks/useVideoPicture';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { artifactKind } from '../../src/utils/artifacts';
import { frameOf, frameOfFile, isPlain } from '../../src/utils/videoFrame';
import * as api from '../../src/api/client';
import { ISSUE, REPORT, SPACE, WIREFRAME, fresh } from '../helpers/artifacts';
import type { ArtifactListItem } from '../../src/types';

vi.mock('../../src/api/client', async (original) => ({
  ...(await original<typeof api>()),
  getTaskForPanel: vi.fn(async () => null),
  listArtifacts: vi.fn(),
  uploadArtifact: vi.fn(),
  keepArtifactPicture: vi.fn(async () => {}),
}));

const CLIP: ArtifactListItem = { ...REPORT, id: 'art-clip', documentId: 'art-clip', name: 'launch.mp4', mime: 'video/mp4', view: 'video', picture: null };
const WIDE = { width: 640, height: 360, seconds: 16.4 };
const FILMED: ArtifactListItem = { ...CLIP, picture: WIDE };
const FILE = new File(['x'], 'launch.mp4');
const JPEG = new Blob(['jpeg'], { type: 'image/jpeg' });

/** What a canvas would read of the video: black, until a test says that there is a picture. */
let shows: 'black' | 'picture';
const pixels = (kind: typeof shows) => new Uint8ClampedArray(32 * 32 * 4).map((_, i) => (kind === 'black' ? 3 : i % 8 < 4 ? 220 : 40));

function videoAt(over: Partial<Record<'videoWidth' | 'videoHeight' | 'duration' | 'readyState', number>> = {}) {
  const video = document.createElement('video');
  for (const [key, value] of Object.entries({ videoWidth: 1920, videoHeight: 1080, duration: 16.4, readyState: 4, ...over })) Object.defineProperty(video, key, { value });
  return video;
}

let drawn: number[][];
const role = (name: string) => useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role: name } } } as never);

beforeEach(() => {
  vi.clearAllMocks();
  shows = 'picture';
  drawn = [];
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], toast: null, mutatingTaskIds: new Set<string>() } as never);
  role('member');
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
    drawImage: (_: unknown, ...box: number[]) => { drawn.push(box.slice(2)); },
    getImageData: () => ({ data: pixels(shows) }),
  }) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(JPEG));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('a frame', () => {
  it('that is black, empty or all of a colour says nothing of a video', () => {
    expect(isPlain(pixels('black'))).toBe(true);
    expect(isPlain(new Uint8ClampedArray(32 * 32 * 4))).toBe(true);
    expect(isPlain(new Uint8ClampedArray(32 * 32 * 4).fill(255))).toBe(true);
    expect(isPlain(pixels('picture'))).toBe(false);
  });

  it('is taken small, in its shape, with how long the video lasts', async () => {
    expect(await frameOf(videoAt())).toEqual({ jpeg: JPEG, seconds: 16.4 });
    expect(drawn.at(-1)).toEqual([640, 360]);
    await frameOf(videoAt({ videoWidth: 1080, videoHeight: 1920 }));
    expect(drawn.at(-1)).toEqual([360, 640]);
    await frameOf(videoAt({ videoWidth: 320, videoHeight: 200 }));
    expect(drawn.at(-1)).toEqual([320, 200]);
    expect((await frameOf(videoAt({ duration: Infinity })))!.seconds).toBeNull();
  });

  it('is not taken before there is one, nor when it is plain', async () => {
    expect(await frameOf(videoAt({ readyState: 1 }))).toBeNull();
    expect(await frameOf(videoAt({ videoWidth: 0 }))).toBeNull();
    shows = 'black';
    expect(await frameOf(videoAt())).toBeNull();
  });
});

describe('uploading a video', () => {
  /** A browser that opens the file, and goes where it is told. */
  function browser({ opens = true, blackUntil = 0 } = {}) {
    // As Safari does: of a video that is not in the page, nothing is drawn.
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(() => {
      let from: HTMLVideoElement;
      return {
        drawImage: (video: HTMLVideoElement) => { from = video; },
        getImageData: () => ({ data: pixels(from.isConnected ? shows : 'black') }),
      } as never;
    });
    const at: number[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    const make = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag !== 'video') return make(tag);
      const video = make('video');
      for (const [key, value] of Object.entries({ videoWidth: 1920, videoHeight: 1080, duration: 20, readyState: 4 })) Object.defineProperty(video, key, { value });
      Object.defineProperty(video, 'src', { set: () => { setTimeout(() => video.dispatchEvent(new Event(opens ? 'loadedmetadata' : 'error'))); } });
      Object.defineProperty(video, 'currentTime', { set: (to: number) => { at.push(to); shows = to > blackUntil ? 'picture' : 'black'; setTimeout(() => video.dispatchEvent(new Event('seeked'))); } });
      return video;
    }) as never);
    return at;
  }
  const answers = (artifact = CLIP) => vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact, created: true, sameName: [] });

  it('takes its picture from the file, past a dark beginning', async () => {
    const at = browser({ blackUntil: 3 });
    answers();
    await uploadArtifactFile('space-1', FILE);
    expect(at).toEqual([2, 6]);
    expect(document.querySelector('video')).toBeNull();
    expect(api.keepArtifactPicture).toHaveBeenCalledWith('space-1', 'art-clip', { jpeg: JPEG, seconds: 20 });
  });

  it('goes on without one when this browser cannot open it, it is all black, or it is refused', async () => {
    browser({ opens: false });
    answers();
    expect(await uploadArtifactFile('space-1', FILE)).toMatchObject({ created: true });
    vi.mocked(document.createElement).mockRestore();
    browser({ blackUntil: 99 });
    expect(await uploadArtifactFile('space-1', FILE)).toMatchObject({ created: true });
    expect(api.keepArtifactPicture).not.toHaveBeenCalled();
    vi.mocked(document.createElement).mockRestore();
    browser();
    vi.mocked(api.keepArtifactPicture).mockRejectedValueOnce(new Error('413'));
    expect(await uploadArtifactFile('space-1', FILE)).toMatchObject({ created: true });
    expect(useAppStore.getState().toast).toMatchObject({ type: 'success' });
  });

  it('does not wait for ever for it', async () => {
    vi.useFakeTimers();
    browser();
    vi.spyOn(HTMLMediaElement.prototype, 'addEventListener').mockImplementation(() => {});
    const frame = frameOfFile(FILE);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await frame).toBeNull();
  });

  it('looks for it while the video goes up', async () => {
    const at = browser();
    let arrives = (_: Awaited<ReturnType<typeof api.uploadArtifact>>) => {};
    vi.mocked(api.uploadArtifact).mockReturnValue(new Promise((resolve) => { arrives = resolve; }));
    const done = uploadArtifactFile('space-1', FILE);
    await waitFor(() => expect(at).toEqual([2]));
    arrives({ artifact: CLIP, created: true, sameName: [] });
    await done;
    expect(api.keepArtifactPicture).toHaveBeenCalledTimes(1);
  });

  it('nor looks for one of what is not a video, and one that has it keeps it', async () => {
    const at = browser();
    answers(REPORT);
    await uploadArtifactFile('space-1', new File(['x'], 'informe.md'));
    expect(at).toEqual([]);
    answers(FILMED);
    await uploadArtifactFile('space-1', FILE);
    expect(api.keepArtifactPicture).not.toHaveBeenCalled();
  });
});

describe('watching a video that has none, as those of an agent', () => {
  const watch = (artifact = CLIP, watchable = true) => {
    const video = videoAt();
    const { unmount } = renderHook(() => useVideoPicture('space-1', artifact, { current: video }, watchable));
    return { video, unmount };
  };
  const goesBy = (video: HTMLVideoElement, event = 'timeupdate') => act(async () => { video.dispatchEvent(new Event(event)); });

  it('gives it the first good frame that goes by, once, and does not move it', async () => {
    const { video } = watch();
    shows = 'black';
    await goesBy(video, 'loadeddata');
    expect(api.keepArtifactPicture).not.toHaveBeenCalled();
    shows = 'picture';
    for (let i = 0; i < 3; i += 1) await goesBy(video);
    expect(api.keepArtifactPicture).toHaveBeenCalledTimes(1);
    expect(api.keepArtifactPicture).toHaveBeenCalledWith('space-1', 'art-clip', { jpeg: JPEG, seconds: 16.4 });
    expect(video.currentTime).toBe(0);
  });

  it('asks nothing when it has one, when who watches only reads, or when it cannot be watched', async () => {
    await goesBy(watch(FILMED).video);
    await goesBy(watch(CLIP, false).video);
    role('viewer');
    await goesBy(watch().video);
    expect(api.keepArtifactPicture).not.toHaveBeenCalled();
  });

  it('is not asked again when it is refused, and stops with the page', async () => {
    vi.mocked(api.keepArtifactPicture).mockRejectedValueOnce(new Error('403'));
    const { video } = watch();
    await goesBy(video);
    await goesBy(video);
    expect(api.keepArtifactPicture).toHaveBeenCalledTimes(1);
    const other = watch();
    other.unmount();
    await goesBy(other.video);
    expect(api.keepArtifactPicture).toHaveBeenCalledTimes(1);
  });
});

describe('where a video is shown', () => {
  const lists = (...artifacts: ArtifactListItem[]) => vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts, used: 0, quota: 1 }));
  const picture = (el: HTMLElement) => el.querySelector('img');

  it('the library has its picture and how long it is, and never the video', async () => {
    lists(FILMED, CLIP, WIREFRAME);
    const { container } = render(<ArtifactsView />);
    const [filmed, clip, wire] = await screen.findAllByTestId('artifact-row');
    expect(picture(filmed)).toHaveAttribute('src', expect.stringContaining('/spaces/space-1/artifacts/art-clip/picture'));
    expect(filmed).toHaveTextContent('MP4 video · 0:16 ·');
    expect(container.querySelector('video')).toBeNull();
    // Those without one keep their icon, in the same room.
    for (const row of [clip, wire]) expect(row.querySelector('.material-symbols-outlined')!.parentElement).toHaveClass('w-[72px]');
    expect(clip).toHaveTextContent('movie');
  });

  it('where there are no videos nothing changes', async () => {
    lists(REPORT, WIREFRAME);
    render(<ArtifactsView />);
    const [row] = await screen.findAllByTestId('artifact-row');
    expect(row.querySelector('.material-symbols-outlined')!.parentElement).toHaveClass('w-8', 'h-8');
  });

  it('an issue has it large among its results, and what is not a video as it was', async () => {
    lists(REPORT, FILMED, { ...CLIP, id: 'art-other', name: 'other.mp4' });
    const onOpen = vi.fn();
    render(<IssueResults spaceId="space-1" task={ISSUE} canEdit={false} onChanged={() => {}} onOpen={onOpen} />);
    const still = await screen.findByTestId('artifact-still');
    expect(still).toHaveTextContent('0:16');
    expect(still).toHaveAccessibleName(/^launch ?MP4 video · 0:16/);
    fireEvent.click(still);
    expect(onOpen).toHaveBeenCalledWith('art-clip');
    expect(screen.getAllByTestId('artifact-card')).toHaveLength(2);
  });

  it('a video that another version replaced still says which one the issue made', async () => {
    lists({ ...FILMED, replacedBy: { id: 'art-2', name: 'launch.mp4', version: 2, createdBy: 'Ana', createdAt: REPORT.createdAt, mime: 'video/mp4', size: 9, picture: { ...WIDE, seconds: 20 } } });
    render(<IssueResults spaceId="space-1" task={ISSUE} canEdit={false} onChanged={() => {}} onOpen={() => {}} />);
    const card = await screen.findByTestId('artifact-card');
    expect(picture(card)).toHaveAttribute('src', expect.stringContaining('/art-2/picture'));
    expect(card).toHaveTextContent('0:20');
    expect(screen.getByTestId('own-version')).toHaveTextContent('made version 1');
  });

  it('a card has it on top, opens the issue from it, and cannot be dragged by it', async () => {
    const { rerender } = render(<TaskCard task={{ ...ISSUE, cover: { artifactId: 'art-clip', ...WIDE } }} column="done" />);
    const still = within(screen.getByTestId('task-card')).getByTestId('video-still');
    expect(still).toHaveTextContent('0:16');
    expect(picture(still)).toHaveAttribute('draggable', 'false');
    expect(picture(still)).toHaveAttribute('alt', '');
    fireEvent.click(picture(still)!);
    await waitFor(() => expect(useAppStore.getState().detailTask?.id).toBe(ISSUE.id));
    rerender(<TaskCard task={ISSUE} column="done" />);
    expect(screen.queryByTestId('video-still')).not.toBeInTheDocument();
  });

  it('a picture that does not come leaves the icon in its place', () => {
    render(<TaskCard task={{ ...ISSUE, cover: { artifactId: 'art-clip', ...WIDE, seconds: null } }} column="done" />);
    const still = screen.getByTestId('video-still');
    const { className } = still;
    fireEvent.error(picture(still)!);
    expect(picture(still)).toBeNull();
    expect(still).toHaveTextContent(/^movie$/);
    expect(still.className).toBe(className);
  });

  it('its kind says how long it is when that is known', () => {
    expect(artifactKind({ name: 'a.mp4', size: 2048, picture: WIDE })).toBe('MP4 video · 0:16 · 2 KB');
    expect(artifactKind({ name: 'a.mp4', size: 2048, picture: { ...WIDE, seconds: null } })).toBe('MP4 video · 2 KB');
  });
});
