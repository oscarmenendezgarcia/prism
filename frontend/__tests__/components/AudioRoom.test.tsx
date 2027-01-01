/** An audio on its page: heard with its wave, or with a line when there is none, and reviewed as a video is. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ArtifactPage } from '../../src/components/artifacts/ArtifactPage';
import { ArtifactTile } from '../../src/components/artifacts/VideoStill';
import { uploadArtifactFile } from '../../src/components/artifacts/uploadArtifactFile';
import { DiscardDialog } from '../../src/components/modals/DiscardDialog';
import { usePolling } from '../../src/hooks/usePolling';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { takeWave } from '../../src/utils/wave';
import * as api from '../../src/api/client';
import { REPORT, REPORT_DETAIL, SPACE, fresh } from '../helpers/artifacts';
import { widthOf } from '../helpers/letter';
import type { ArtifactDetail, IssueWait } from '../../src/types';

vi.mock('../../src/api/client', async (original) => ({
  ...(await original<typeof api>()),
  getBoard: vi.fn(async () => null),
  getSpaces: vi.fn(async () => { throw new Error('offline'); }),
  getWaiting: vi.fn(async () => ({ waiting: [], total: 0 })),
  answerWait: vi.fn(async () => ({})),
  createComment: vi.fn(async (_, __, { text }) => ({ id: 'made', author: 'Ana', type: 'note', resolved: false, createdAt: '', text })),
  getArtifact: vi.fn(),
  getTaskForPanel: vi.fn(),
  hasArtifactContent: vi.fn(),
  keepArtifactWave: vi.fn(async () => {}),
  uploadArtifact: vi.fn(),
}));
vi.mock('../../src/utils/wave', async (original) => ({ ...(await original<typeof import('../../src/utils/wave')>()), takeWave: vi.fn() }));

const WAVE = { seconds: 38, levels: btoa(String.fromCharCode(...Array.from({ length: 1000 }, (_, i) => i % 256))) };
const TAKEN = { seconds: 38, levels: new Uint8Array(1000).fill(9) };
const WAIT: IssueWait = { kind: 'review', member: { id: 'me', name: 'Ana', agent: null }, from: { id: 'iris', name: 'Iris', agent: null }, since: '2026-12-21T10:00:00.000Z', text: 'The music is ready' };
const producer = { ...REPORT_DETAIL.producer!, results: [{ id: 'song', name: 'song.m4a' }] };
const song = (over: Partial<ArtifactDetail> = {}, wait: IssueWait | null = null): ArtifactDetail => ({
  ...REPORT_DETAIL, id: 'song', name: 'song.m4a', mime: 'audio/mp4', view: 'audio', size: 900_000, wave: WAVE,
  cards: { tasks: [], done: 0, total: 0 }, producer: { ...producer, waitingFor: wait }, ...over,
});

const COMPUTER = 'min-width';
const PHONE = 'pointer: coarse';

function Polling() {
  usePolling();
  return null;
}
let audio: HTMLAudioElement;
async function open(detail = song(), { on = COMPUTER, also = on, seconds = 38 } = {}) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query.includes(on) || query.includes(also), media: query, addEventListener() {}, removeEventListener() {} }) as never);
  vi.mocked(api.getArtifact).mockResolvedValue(fresh(detail, '"one"'));
  useAppStore.getState().openArtifact(detail.id, { kind: 'artifacts' });
  const view = render(<><Polling /><ArtifactPage /><DiscardDialog /></>);
  audio = await screen.findByTestId<HTMLAudioElement>('artifact-audio');
  Object.defineProperties(audio, { duration: { value: seconds }, readyState: { value: 4 } });
  await act(async () => { fireEvent.loadedMetadata(audio); });
  return view;
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const goTo = (second: number) => { audio.currentTime = second; fireEvent.timeUpdate(audio); };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('MediaError', { MEDIA_ERR_NETWORK: 2, MEDIA_ERR_SRC_NOT_SUPPORTED: 4 });
  vi.mocked(takeWave).mockResolvedValue(null);
  vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [] }) as never);
  localStorage.clear();
  window.dispatchEvent(new StorageEvent('storage', { key: 'prism-review-notes' }));
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], toast: null } as never);
  useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role: 'member' } } } as never);
  const playing = new WeakSet<HTMLMediaElement>();
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(function (this: HTMLMediaElement) { return !playing.has(this); });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) { playing.add(this); fireEvent.play(this); });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) { playing.delete(this); fireEvent.pause(this); });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('heard', () => {
  it('has the volume of a video, and starts as loud as the last', async () => {
    localStorage.setItem('prism-volume', '0.7');
    await open();
    localStorage.clear();
    fireEvent.loadStart(audio);
    expect(audio.volume).toBe(0.7);
    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '0.4' } });
    expect(audio.volume).toBe(0.4);
  });

  it('plays from its button and from Space, and its wave moves it', async () => {
    await open();
    await act(async () => press('Play'));
    expect(audio.paused).toBe(false);
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(audio.paused).toBe(true);
    fireEvent.change(screen.getByRole('slider', { name: 'Position' }), { target: { value: '21' } });
    expect(audio.currentTime).toBe(21);
    expect(screen.getByTestId('wave-head')).toBeInTheDocument();
  });

  it.each([['a computer', COMPUTER], ['a phone', PHONE]])('nothing changes of width while it plays, on %s', async (_, on) => {
    await open(song({}, WAIT), { on, seconds: 700 });
    const widths = Array.from({ length: 700 }, (__, second) => {
      goTo(second);
      return widthOf(screen.getByTestId('audio-room'));
    });
    expect(new Set(widths).size).toBe(1);
  });

  it('has jumps of ten seconds only when it is long', async () => {
    const view = await open();
    expect(screen.queryByRole('button', { name: 'Forward 10 seconds' })).toBeNull();
    view.unmount();
    await open(song(), { seconds: 3600 });
    goTo(100);
    press('Forward 10 seconds');
    expect(audio.currentTime).toBe(110);
    press('Back 10 seconds');
    expect(audio.currentTime).toBe(100);
  });

  it('that cannot be played here, is offered to download', async () => {
    vi.mocked(api.hasArtifactContent).mockResolvedValue(true);
    await open();
    Object.defineProperty(audio, 'error', { value: { code: 4 } });
    const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function (this: HTMLMediaElement) { fireEvent.error(this); });
    await act(async () => { fireEvent.error(audio); });
    expect(await screen.findByRole('alert')).toHaveTextContent('This browser cannot play this audio. Download it to listen to it in another app.');
    expect(load).toHaveBeenCalledTimes(2);
    press('Try again');
    expect(await screen.findByTestId('artifact-audio')).toBeInTheDocument();
  });

  it('goes on where it was, when it is asked for again after a cut', async () => {
    await open();
    goTo(12);
    Object.defineProperty(audio, 'error', { value: { code: 2 } });
    await act(async () => { fireEvent.error(audio); });
    press('Try again');
    const again = await screen.findByTestId<HTMLAudioElement>('artifact-audio');
    fireEvent.loadedMetadata(again);
    expect(again.currentTime).toBe(12);
  });
});

describe('its wave', () => {
  it('is not taken again when the server has it', async () => {
    await open();
    expect(takeWave).not.toHaveBeenCalled();
  });

  it('is taken by whoever opens it first, and given to the server', async () => {
    vi.mocked(takeWave).mockResolvedValue(TAKEN);
    await open(song({ id: 'new', wave: null }));
    await waitFor(() => expect(api.keepArtifactWave).toHaveBeenCalledWith('space-1', 'new', TAKEN));
    expect(takeWave).toHaveBeenCalledOnce();
    expect(screen.getByTestId('wave-head')).toBeInTheDocument();
  });

  it('that could not be taken is not tried again, and all of the sound is not read again', async () => {
    const view = await open(song({ id: 'mute', wave: null }));
    await waitFor(() => expect(takeWave).toHaveBeenCalledOnce());
    view.unmount();
    await open(song({ id: 'mute', wave: null }));
    expect(takeWave).toHaveBeenCalledOnce();
    expect(screen.queryByTestId('wave-head')).toBeNull();
  });

  it('that did not come is asked for again the next time', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    vi.mocked(takeWave).mockImplementation(async (read) => { await read(0, 1).catch(() => {}); return null; });
    for (const times of [1, 2]) {
      const view = await open(song({ id: 'cut', wave: null }));
      await waitFor(() => expect(screen.queryByTestId('wave-head')).toBeNull());
      expect(takeWave).toHaveBeenCalledTimes(times);
      view.unmount();
    }
  });

  it('is not given by who may only look', async () => {
    useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role: 'viewer' } } } as never);
    vi.mocked(takeWave).mockResolvedValue(TAKEN);
    await open(song({ id: 'looked', wave: null }));
    await waitFor(() => expect(takeWave).toHaveBeenCalled());
    expect(api.keepArtifactWave).not.toHaveBeenCalled();
  });

  it('when there is none, leaves a line that moves it all the same', async () => {
    await open(song({ wave: null }));
    await waitFor(() => expect(screen.queryByTestId('wave-head')).toBeNull());
    fireEvent.change(screen.getByRole('slider', { name: 'Position' }), { target: { value: '7' } });
    expect(audio.currentTime).toBe(7);
  });

  it('is not taken on a phone of one that is too large', async () => {
    await open(song({ wave: null, size: 100 * 1024 * 1024 }), { on: PHONE });
    expect(takeWave).not.toHaveBeenCalled();
    expect(screen.queryByTestId('wave-head')).toBeNull();
  });

  it('is what it is known by in a list', () => {
    render(<ArtifactTile spaceId="space-1" artifact={{ ...REPORT, name: 'song.m4a', wave: WAVE }} />);
    expect(screen.getByTestId('wave-still')).toBeInTheDocument();
  });

  it('goes after it when it is uploaded, and an upload does not wait for it', async () => {
    vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact: song({ wave: null }), created: true, sameName: [] } as never);
    let taken: (wave: typeof TAKEN) => void = () => {};
    vi.mocked(takeWave).mockReturnValue(new Promise((resolve) => { taken = resolve; }));
    expect(await uploadArtifactFile('space-1', new File(['x'], 'song.m4a'), undefined, () => {})).toBeTruthy();
    expect(api.keepArtifactWave).not.toHaveBeenCalled();
    await act(async () => taken(TAKEN));
    expect(api.keepArtifactWave).toHaveBeenCalledWith('space-1', 'song', TAKEN);
  });

  it('is not taken on a phone of one that is too large, when it is uploaded either', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query.includes(PHONE), media: query, addEventListener() {}, removeEventListener() {} }) as never);
    vi.mocked(api.uploadArtifact).mockResolvedValue({ artifact: song({ wave: null }), created: true, sameName: [] } as never);
    await uploadArtifactFile('space-1', Object.defineProperty(new File(['x'], 'song.m4a'), 'size', { value: 100 * 1024 * 1024 }), undefined, () => {});
    await act(async () => {});
    expect(takeWave).not.toHaveBeenCalled();
  });
});

describe('reviewed', () => {
  it.each([['a computer', COMPUTER], ['a phone', PHONE]])('sends its notes, each at its second, on %s', async (_, on) => {
    await open(song({}, WAIT), { on });
    goTo(21.4);
    fireEvent.click(screen.getByTestId('add-note'));
    fireEvent.change(screen.getByTestId('note-field'), { target: { value: 'The drum is late' } });
    fireEvent.keyDown(screen.getByTestId('note-field'), { key: 'Enter' });
    expect(within(screen.getByTestId('review-note')).getByTestId('note-moment')).toHaveTextContent('0:21The drum is late');
    expect(screen.getByTestId('note-mark')).toBeInTheDocument();
    await act(async () => press('Send back with 1 note'));
    expect(api.answerWait).toHaveBeenCalledWith('space-1', 'task-1', { approved: false, text: 'Notes on `song.m4a`, version 1:\n- 0:21 The drum is late' });
  });

  it('asks before leaving notes nobody got', async () => {
    await open(song({}, WAIT));
    goTo(3);
    fireEvent.click(screen.getByTestId('add-note'));
    fireEvent.change(screen.getByTestId('note-field'), { target: { value: 'Louder' } });
    fireEvent.keyDown(screen.getByTestId('note-field'), { key: 'Enter' });
    expect(document.querySelector('[data-unsent="kept"]')).not.toBeNull();
  });
});

describe('with nothing to review', () => {
  it.each([['a computer', COMPUTER], ['a phone', PHONE], ['a phone that lies', COMPUTER, 'max-height: 500px']])('opens as it is, and a button brings the notes and takes them away, on %s', async (_, on, also) => {
    await open(song(), { on, also });
    expect(screen.queryByTestId('add-note')).toBeNull();
    fireEvent.click(screen.getByTestId('notes-toggle'));
    goTo(21);
    fireEvent.click(screen.getByTestId('add-note'));
    fireEvent.change(screen.getByTestId('note-field'), { target: { value: 'I like this' } });
    await act(async () => { fireEvent.keyDown(screen.getByTestId('note-field'), { key: 'Enter' }); });
    expect(api.createComment).toHaveBeenCalledWith('space-1', 'task-1', { author: 'user', type: 'note', text: 'Notes on `song.m4a`, version 1:\n- 0:21 I like this' });
    expect(api.answerWait).not.toHaveBeenCalled();
    expect(screen.getByTestId('note-mark')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('notes-toggle'));
    for (const id of ['add-note', 'note-mark', 'review-notes']) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.getByTestId('notes-toggle')).toHaveAccessibleName('Notes 1');
    expect(screen.getByTestId('wave-head')).toBeInTheDocument();
  });

  it('has no button when no issue made it', async () => {
    await open(song({ producer: null }));
    expect(screen.queryByTestId('notes-toggle')).toBeNull();
  });
});
