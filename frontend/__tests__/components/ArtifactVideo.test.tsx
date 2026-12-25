/**
 * A video as an artifact: how it is shown, what is said when the browser cannot play it or it did
 * not come, and how far an upload has got.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ArtifactPage } from '../../src/components/artifacts/ArtifactPage';
import { ArtifactViewer } from '../../src/components/artifacts/ArtifactViewer';
import { IssueResults } from '../../src/components/artifacts/IssueArtifacts';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { artifactDisplayName, artifactIcon, artifactKind, tooLarge, viewOf } from '../../src/utils/artifacts';
import * as api from '../../src/api/client';
import { ISSUE, REPORT, REPORT_DETAIL, SPACE } from '../helpers/artifacts';
// @ts-expect-error -- the server's own list, which has no types
import { TYPES, maxBytesOf } from '../../../src/services/artifacts.js';

vi.mock('../../src/api/client', async (original) => ({
  ...(await original<typeof api>()),
  getArtifact: vi.fn(),
  listArtifacts: vi.fn(async () => ({ data: { artifacts: [], used: 0, quota: 1 }, etag: null })),
  hasArtifactContent: vi.fn(),
  uploadArtifact: vi.fn(),
}));

const MB = 1024 * 1024;
const CLIP = { id: 'art-clip', name: 'launch.mp4', mime: 'video/mp4', size: 64 * MB };
const show = () => {
  render(<ArtifactViewer spaceId="space-1" artifact={CLIP} />);
  return screen.getByTestId<HTMLVideoElement>('artifact-video');
};
const failWith = (video: HTMLVideoElement, code: number) => {
  Object.defineProperty(video, 'error', { value: { code } });
  fireEvent.error(video);
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('MediaError', { MEDIA_ERR_NETWORK: 2, MEDIA_ERR_SRC_NOT_SUPPORTED: 4 });
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], toast: null } as never);
  useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role: 'viewer' } } } as never);
});

describe('a video in its page', () => {
  it('has the controls of the browser and its name, and waits where it is', () => {
    const video = show();
    expect(video.controls).toBe(true);
    expect(video).toHaveAttribute('playsinline');
    expect(video.autoplay).toBe(false);
    expect(video).toHaveAttribute('preload', 'metadata');
    expect(video).toHaveAccessibleName('launch.mp4');
    expect(video.src).toMatch(/\/spaces\/space-1\/artifacts\/art-clip\/content#t=/);
  });

  it('one the browser cannot play is a download, and it says why', async () => {
    vi.mocked(api.hasArtifactContent).mockResolvedValue(true);
    failWith(show(), 4);
    expect(await screen.findByRole('alert')).toHaveTextContent('This browser cannot play this video');
    expect(screen.getByRole('link', { name: 'Download launch.mp4' })).toHaveAttribute('download', 'launch.mp4');
  });

  it('nor is one shown that would only be heard', async () => {
    fireEvent.loadedMetadata(show());   // jsdom gives no width, as a browser that knows only the sound
    expect(await screen.findByRole('alert')).toHaveTextContent('cannot play this video');
  });

  it('one that did not come is not blamed on the browser, and can be asked for again', async () => {
    vi.mocked(api.hasArtifactContent).mockResolvedValue(false);
    failWith(show(), 4);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    failWith(screen.getByTestId('artifact-video'), 2);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(api.hasArtifactContent).toHaveBeenCalledTimes(1);
  });

  it('is a stop of the keyboard, also when it is the last one of the page', async () => {
    vi.mocked(api.getArtifact).mockResolvedValue({ data: { ...REPORT_DETAIL, ...CLIP, view: 'video', producer: null }, etag: null });
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as never);
    useAppStore.getState().openArtifact(CLIP.id, { kind: 'artifacts' });
    render(<ArtifactPage />);
    await screen.findByTestId('artifact-video');
    screen.getByRole('link', { name: 'Download launch.mp4' }).focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(screen.getByRole('link', { name: 'Download launch.mp4' })).toHaveFocus();   // the browser goes on from here, not back to the first
  });
});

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
    expect(screen.getByRole('button', { name: 'Add result' })).toBeEnabled();
  });

  it.each([
    ['launch.mp4', 200 * MB + 1, /A video can be 200 MB at most/],
    ['report.pdf', 5 * MB + 1, /An artifact can be 5 MB at most/],
    ['old.avi', 10, /has to be \.mp4, \.mov or \.webm/],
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
