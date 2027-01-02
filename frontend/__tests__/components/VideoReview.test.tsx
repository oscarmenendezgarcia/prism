/**
 * Notes on a video, each at its second. On the page of whoever has to review it, the answer that takes them,
 * and what is said before leaving them behind. On that of anyone else who may comment, a button to show
 * them, and each is saved as a comment on the issue.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ArtifactPage } from '../../src/components/artifacts/ArtifactPage';
import { WaitPanel } from '../../src/components/board/WaitPanel';
import { DiscardDialog } from '../../src/components/modals/DiscardDialog';
import { usePolling } from '../../src/hooks/usePolling';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import { REPORT_DETAIL, SPACE, fresh } from '../helpers/artifacts';
import { widthOf } from '../helpers/letter';
import type { ArtifactDetail, IssueWait } from '../../src/types';

vi.mock('../../src/api/client', async (original) => ({
  ...(await original<typeof api>()),
  getBoard: vi.fn(async () => null),
  getSpaces: vi.fn(async () => { throw new Error('offline'); }),
  getWaiting: vi.fn(async () => ({ waiting: [], total: 0 })),
  answerWait: vi.fn(),
  createComment: vi.fn(),
  getArtifact: vi.fn(),
  getTaskForPanel: vi.fn(),
}));

const WAIT: IssueWait = { kind: 'review', member: { id: 'me', name: 'Ana', agent: null }, from: { id: 'iris', name: 'Iris', agent: null }, since: '2026-12-21T10:00:00.000Z', text: 'The clip is ready' };
const VIDEO = { name: 'wide.webm', mime: 'video/webm', view: 'video' as const, cards: { tasks: [], done: 0, total: 0 } };
const WIDE_ID = { id: 'wide', name: 'wide.webm' };
const producer = { ...REPORT_DETAIL.producer!, results: [WIDE_ID] };
const inReview = (over: Partial<ArtifactDetail> = {}, wait: IssueWait | null = WAIT): ArtifactDetail => ({ ...REPORT_DETAIL, ...VIDEO, id: 'wide', producer: { ...producer, waitingFor: wait }, ...over });
const TWO = { ...producer, results: [WIDE_ID, { id: 'tall', name: 'tall.webm' }], waitingFor: WAIT };

const COMPUTER = 'min-width: 1024px';
const PHONE = 'pointer: coarse';
const LYING = 'orientation: landscape';

function Polling() {
  usePolling();
  return null;
}
let video: HTMLVideoElement;
const ready = async () => {
  video = await screen.findByTestId<HTMLVideoElement>('artifact-video');
  Object.defineProperties(video, { videoWidth: { value: 1920 }, videoHeight: { value: 1080 }, duration: { value: 90 }, readyState: { value: 4 } });
  fireEvent.loadedMetadata(video);
};
async function open(detail = inReview(), screenIs = COMPUTER) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query.includes(screenIs), media: query, addEventListener() {}, removeEventListener() {} }) as never);
  vi.mocked(api.getArtifact).mockResolvedValue(fresh(detail, '"one"'));
  useAppStore.getState().openArtifact(detail.id, { kind: 'artifacts' });
  const view = render(<><Polling /><ArtifactPage /><DiscardDialog /></>);
  await ready();
  await waitFor(() => expect(screen.getByTestId('artifact-page')).toHaveFocus());
  return view;
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const notesButton = () => screen.getByTestId('notes-toggle');
const field = () => screen.getByTestId('note-field');
const goTo = (second: number) => { video.currentTime = second; fireEvent.timeUpdate(video); };
/** Writes a note at a second, and leaves it. */
const note = (second: number, text: string) => {
  goTo(second);
  fireEvent.click(screen.getByTestId('add-note'));
  fireEvent.change(field(), { target: { value: text } });
  fireEvent.keyDown(field(), { key: 'Enter' });
};
/** The same, where it is saved for everyone. */
const save = async (second: number, text: string) => {
  note(second, text);
  await act(async () => {});
};
/** What changed in the server since, once the timers are fake. */
const poll = () => act(() => vi.advanceTimersByTimeAsync(3000));
/** One with a note, as the server gives it. */
const comment = (id: string, name: string, at: number, text: string) => ({ id, author: 'Nina', type: 'note', resolved: false, createdAt: '', text: `Notes on \`${name}\`, version 1:\n- 0:${String(at).padStart(2, '0')} ${text}` });
const listed = () => screen.queryAllByTestId('review-note').map((el) => within(el).getByTestId('note-moment').textContent);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.answerWait).mockResolvedValue({} as never);
  vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [] }) as never);
  vi.mocked(api.createComment).mockImplementation(async (_, __, { text }) => ({ id: `made-${vi.mocked(api.createComment).mock.calls.length}`, author: 'Ana', type: 'note', resolved: false, createdAt: '', text }));
  localStorage.clear();
  window.dispatchEvent(new StorageEvent('storage', { key: 'prism-review-notes' }));
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], toast: null } as never);
  useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role: 'member' } } } as never);
  const paused = new WeakMap<HTMLMediaElement, boolean>();
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(function (this: HTMLMediaElement) { return paused.get(this) ?? true; });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) { paused.set(this, false); fireEvent.play(this); });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) { paused.set(this, true); fireEvent.pause(this); });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('its frames', () => {
  it.each([['a computer', COMPUTER], ['a phone held up', PHONE], ['a phone that lies', LYING]])('stay as wide as they are while it plays, on %s: what is beside them does too', async (_, screenIs) => {
    await open(inReview(), screenIs);
    const widths = Array.from({ length: 90 }, (_, second) => {
      goTo(second);
      return widthOf(screen.getByTestId('video-room'));
    });
    expect(new Set(widths).size).toBe(1);
  });
});

describe('a note', () => {
  it('stops the video, and is at the second it was at', async () => {
    await open();
    await act(async () => press('Play'));
    goTo(34.6);
    press('Note at 0:34');
    expect(video.paused).toBe(true);
    expect(field()).toHaveFocus();
    expect(field()).toHaveAccessibleName('Note at 0:34');
    fireEvent.change(field(), { target: { value: 'One second longer' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(listed()).toEqual(['0:34One second longer']);
    expect(screen.getAllByTestId('note-mark')).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId('add-note')).toHaveFocus());
  });

  it('goes to its second, from the list and from its mark', async () => {
    await open();
    note(34.6, 'Longer');
    goTo(0);
    fireEvent.click(screen.getByTestId('note-moment'));
    expect(video.currentTime).toBe(34.6);
    goTo(0);
    fireEvent.click(screen.getByTestId('note-mark'));
    expect(video.currentTime).toBe(34.6);
  });

  it('is changed, and deleted with a way back', async () => {
    await open();
    note(7, 'Too fast');
    note(34, 'Longer');
    press('Edit the note at 0:07');
    expect(field()).toHaveValue('Too fast');
    fireEvent.change(field(), { target: { value: 'Too slow' } });
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(useAppStore.getState().artifactPage).not.toBeNull();
    expect(listed()).toEqual(['0:07Too slow', '0:34Longer']);
    press('Delete the note at 0:07');
    expect(listed()).toEqual(['0:34Longer']);
    expect(button('Note deleted. Undo')).toHaveFocus();
    press('Note deleted. Undo');
    expect(listed()).toEqual(['0:07Too slow', '0:34Longer']);
    expect(screen.queryByTestId('notes-removed')).toBeNull();
  });

  it('emptied is deleted on leaving it, with a way back too', async () => {
    await open();
    note(7, 'Too fast');
    press('Edit the note at 0:07');
    fireEvent.change(field(), { target: { value: '' } });
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(listed()).toEqual([]);
    press('Note deleted. Undo');
    expect(listed()).toEqual(['0:07Too fast']);
  });

  it('deleted while another is being written, the keyboard stays by its way back', async () => {
    await open();
    note(7, 'Too fast');
    goTo(34);
    fireEvent.click(screen.getByTestId('add-note'));
    const gone = screen.getByRole('button', { name: 'Delete the note at 0:07' });
    act(() => gone.focus());
    fireEvent.click(gone);
    expect(screen.getByRole('button', { name: 'Note deleted. Undo' })).toHaveFocus();
  });

  it('emptied has its way back too when another is written instead of leaving it', async () => {
    await open();
    note(7, 'Too fast');
    press('Edit the note at 0:07');
    fireEvent.change(field(), { target: { value: '' } });
    goTo(34);
    fireEvent.click(screen.getByTestId('add-note'));
    expect(field()).toHaveFocus();
    press('Note deleted. Undo');
    expect(listed()).toEqual(['0:07Too fast']);
  });

  it('says that it is kept', async () => {
    await open();
    note(34, 'Longer');
    expect(screen.getByText('Note kept at 0:34')).toHaveAttribute('role', 'status');
  });

  it('with nothing written is none', async () => {
    await open();
    note(7, '  ');
    expect(listed()).toEqual([]);
    expect(button('Approve')).toBeInTheDocument();
  });

  it('half written is there after a reload', async () => {
    const view = await open();
    goTo(7);
    press('Note at 0:07');
    fireEvent.change(field(), { target: { value: 'Half a' } });
    view.unmount();
    await open();
    expect(listed()).toEqual(['0:07Half a']);
  });

  it('is of who wrote it, and of nobody else in the same browser', async () => {
    const view = await open();
    note(7, 'Mine');
    view.unmount();
    act(() => useAuthStore.setState({ status: { user: { id: 'eva', name: 'Eva', role: 'member' } } } as never));
    await open(inReview({}, { ...WAIT, member: { id: 'eva', name: 'Eva', agent: null } }));
    expect(listed()).toEqual([]);
  });

  it('keeps its field, and the video, when the page has news', async () => {
    await open();
    goTo(7);
    press('Note at 0:07');
    const [writing, playing] = [field(), video];
    fireEvent.change(writing, { target: { value: 'Half' } });
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(inReview({ canDelete: false }), '"two"'));
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await act(async () => { await useAppStore.getState().loadBoard(); });
    expect(field()).toBe(writing);
    expect(field()).toHaveValue('Half');
    expect(screen.getByTestId('artifact-video')).toBe(playing);
  });
});

describe('the answer', () => {
  it('is one press to approve, when there are no notes', async () => {
    await open();
    await act(async () => press('Approve'));
    expect(api.answerWait).toHaveBeenCalledWith('space-1', 'task-1', { approved: true });
  });

  it('takes the notes as text, and they are gone', async () => {
    await open();
    note(34, 'Longer');
    note(7, 'Too fast');
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(inReview({}, null), '"two"'));
    await act(async () => press('Send back with 2 notes'));
    expect(api.answerWait).toHaveBeenCalledWith('space-1', 'task-1', { approved: false, text: 'Notes on `wide.webm`, version 1:\n- 0:07 Too fast\n- 0:34 Longer' });
    await waitFor(() => expect(screen.queryByTestId('add-note')).toBeNull());
    expect(screen.queryByTestId('review-notes')).toBeNull();
    expect(localStorage.getItem('prism-review-notes')).toBe('{}');
  });

  it('leaves no way back to a note that was deleted before it', async () => {
    await open();
    note(7, 'Too fast');
    press('Delete the note at 0:07');
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(inReview({}, null), '"two"'));
    await act(async () => press('Approve'));
    await waitFor(() => expect(screen.queryByTestId('add-note')).toBeNull());
    expect(screen.queryByTestId('review-notes')).toBeNull();
  });

  it('does not take one that was emptied and is still open, nor asks about it', async () => {
    await open();
    note(7, 'Too fast');
    press('Edit the note at 0:07');
    fireEvent.change(field(), { target: { value: '' } });
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(inReview({}, null), '"two"'));
    await act(async () => press('Approve'));
    expect(api.answerWait).toHaveBeenCalledWith('space-1', 'task-1', { approved: true });
    // Nor is there a way back to it later, when it is left.
    await waitFor(() => expect(screen.queryByTestId('add-note')).toBeNull());
    fireEvent.click(notesButton());
    expect(screen.queryByTestId('note-field')).toBeNull();
    expect(screen.queryByTestId('notes-removed')).toBeNull();
  });

  it('that did not get there leaves the notes', async () => {
    vi.mocked(api.answerWait).mockRejectedValue(new Error('offline'));
    await open();
    note(7, 'Too fast');
    await act(async () => press('Send back with 1 note'));
    expect(listed()).toEqual(['0:07Too fast']);
    expect(button('Send back with 1 note')).toBeEnabled();
  });

  it('asks before approving with notes', async () => {
    await open();
    note(7, 'Too fast');
    press('Approve');
    expect(api.answerWait).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Approve?' })).toHaveTextContent('Your 1 note is not sent, and approving deletes it.');
    expect(button('Cancel')).toHaveFocus();
    expect(button('Cancel')).toHaveAccessibleDescription('Your 1 note is not sent, and approving deletes it.');
    fireEvent.keyDown(button('Cancel'), { key: 'Escape' });
    expect(useAppStore.getState().artifactPage).not.toBeNull();
    press('Approve');
    await act(async () => press('Approve anyway'));
    expect(api.answerWait).toHaveBeenCalledWith('space-1', 'task-1', { approved: true });
    expect(localStorage.getItem('prism-review-notes')).toBe('{}');
  });

  it('is of all the videos of the issue, with the notes of each', async () => {
    await open(inReview({ producer: TWO }));
    expect(button('Approve both')).toBeInTheDocument();
    note(7, 'Too fast');
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(inReview({ id: 'tall', name: 'tall.webm', producer: TWO }), '"tall"'));
    press('Video 1 of 2. Next: tall');
    await waitFor(() => expect(screen.getByTestId('next-video')).toHaveTextContent('2 of 2'));
    await ready();
    expect(listed()).toEqual([]);
    expect(screen.getByTestId('notes-elsewhere')).toHaveTextContent('1 note on wide, version 1');
    note(12, 'Too dark');
    await act(async () => press('Send back with 2 notes'));
    expect(vi.mocked(api.answerWait).mock.calls[0][2].text).toBe('Notes on `wide.webm`, version 1:\n- 0:07 Too fast\n\nNotes on `tall.webm`, version 1:\n- 0:12 Too dark');
  });

  it('says when the notes are longer than what can be sent', async () => {
    await open();
    for (const second of [1, 2, 3, 4, 5]) note(second, 'x'.repeat(1000));
    expect(button('Send back with 5 notes')).toBeDisabled();
    expect(screen.getByText(/characters too long to send together/)).toBeInTheDocument();
  });

  it('takes a note written while what has to change is being said', async () => {
    await open();
    press('Send back…');
    fireEvent.change(screen.getByRole('textbox', { name: 'What has to change' }), { target: { value: 'Shorter' } });
    note(7, 'Too fast');
    await act(async () => press('Send back with 1 note'));
    expect(vi.mocked(api.answerWait).mock.calls[0][2].text).toBe('Shorter\n\nNotes on `wide.webm`, version 1:\n- 0:07 Too fast');
  });

  it('counts the notes that go with what has to change', async () => {
    await open();
    press('Send back…');
    fireEvent.change(screen.getByRole('textbox', { name: 'What has to change' }), { target: { value: 'x'.repeat(4990) } });
    expect(button('Send back')).toBeEnabled();
    note(7, 'Too fast');
    expect(button('Send back with 1 note')).toBeDisabled();
    expect(screen.getByText(/characters too long to send with your notes/)).toBeInTheDocument();
  });

  it('half written is not lost to another video without asking', async () => {
    await open(inReview({ producer: TWO }));
    press('Send back…');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Shorter' } });
    press('Video 1 of 2. Next: tall');
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Discard what you wrote?');
    press('Keep writing');
    expect(screen.getByRole('textbox')).toHaveValue('Shorter');
  });

  it('half written is not lost either behind the note of a phone', async () => {
    await open(inReview({ producer: TWO }), PHONE);
    press('Send back…');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Shorter' } });
    press('Note at 0:00');
    press('Video 1 of 2. Next: tall');
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Discard what you wrote?');
  });

  it('leaves what was changed in a note while it was on its way', async () => {
    let arrive = () => {};
    vi.mocked(api.answerWait).mockReturnValue(new Promise((resolve) => { arrive = () => resolve({} as never); }));
    await open();
    note(7, 'Too fast');
    note(34, 'Longer');
    press('Send back with 2 notes');
    press('Edit the note at 0:07');
    fireEvent.change(field(), { target: { value: 'Too fast, and too dark' } });
    await act(async () => arrive());
    expect(listed().join()).not.toContain('Longer');
    expect(localStorage.getItem('prism-review-notes')).toContain('Too fast, and too dark');
  });

  it('stops asking when the last note goes, and does not ask by itself with the next', async () => {
    await open();
    note(7, 'Too fast');
    press('Approve');
    press('Delete the note at 0:07');
    note(9, 'Another');
    expect(button('Approve')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve anyway' })).toBeNull();
  });

  it('half written is there when a phone is turned', async () => {
    let lies = false;
    const turned = new Set<() => void>();
    await open(inReview(), PHONE);
    vi.mocked(window.matchMedia).mockImplementation((query) => ({ matches: query.includes(PHONE) || (lies && query.includes(LYING)), media: query, addEventListener: (_: string, f: () => void) => turned.add(f), removeEventListener() {} }) as never);
    press('Send back…');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Shorter' } });
    lies = true;
    // Any news draws it again, as the media query would.
    goTo(3);
    fireEvent.click(await screen.findByTestId('video-details'));
    expect(screen.getByRole('textbox')).toHaveValue('Shorter');
  });
});

describe('leaving', () => {
  it('with notes not sent asks first, and keeps them', async () => {
    await open();
    note(7, 'Too fast');
    fireEvent.click(screen.getByTestId('artifact-back'));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Leave without sending your notes?');
    press('Stay');
    expect(useAppStore.getState().artifactPage).not.toBeNull();
    fireEvent.click(screen.getByTestId('artifact-back'));
    press('Leave');
    expect(useAppStore.getState().artifactPage).toBeNull();
    expect(localStorage.getItem('prism-review-notes')).toContain('Too fast');
  });

  it('says that they would be lost, where the browser has no room for them', async () => {
    await open();
    note(7, 'Too fast');
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    note(34, 'Longer');
    note(50, 'Louder');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'prism-review-notes' })); });
    expect(listed()).toEqual(['0:07Too fast', '0:34Longer', '0:50Louder']);
    fireEvent.click(screen.getByTestId('artifact-back'));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Discard what you wrote?');
    press('Keep writing');
    // With room again, all of them are kept.
    full.mockRestore();
    note(60, 'Softer');
    for (const text of ['Too fast', 'Longer', 'Louder', 'Softer']) expect(localStorage.getItem('prism-review-notes')).toContain(text);
  });

  it('with none does not', async () => {
    await open();
    fireEvent.click(screen.getByTestId('artifact-back'));
    expect(useAppStore.getState().artifactPage).toBeNull();
  });
});

describe('the notes of a version before', () => {
  const V1 = { id: 'one', name: 'wide.webm', version: 1, createdBy: 'Iris', createdAt: '', producer: null };
  const second = inReview({ version: 2, versions: [{ ...V1, id: 'wide', version: 2 }, V1] });
  const said = (text: string) => vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [{ id: 'c1', author: 'Ana', text: 'Great work' }, { id: 'c2', author: 'Ana', text }] }) as never);

  it('are beside the new one, and go to their second', async () => {
    said('Notes on `wide.webm`, version 1:\n- 0:07 Too fast\n\nNotes on `other.webm`, version 1:\n- 0:09 Not of this');
    await open(second);
    const earlier = await screen.findByTestId('earlier-notes');
    expect(earlier).toHaveTextContent('On version 1');
    expect(within(earlier).getAllByTestId('note-moment').map((el) => el.textContent)).toEqual(['0:07Too fastAna']);
    fireEvent.click(within(earlier).getByTestId('note-moment'));
    expect(video.currentTime).toBe(7);
    expect(button('Approve')).toBeInTheDocument();
  });

  it('are together, though each was said in a comment of its own', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [comment('c1', 'wide.webm', 34, 'Longer'), comment('c2', 'wide.webm', 7, 'Too fast')] }) as never);
    await open(second);
    expect(await screen.findAllByTestId('earlier-notes')).toHaveLength(1);
    expect(within(screen.getByTestId('earlier-notes')).getAllByTestId('note-moment').map((el) => el.textContent)).toEqual(['0:07Too fastNina', '0:34LongerNina']);
  });
});

describe('where it is all in sight', () => {
  it('is beside the video on a computer, from the start', async () => {
    await open();
    expect(screen.getByRole('complementary', { name: 'Details' })).toContainElement(screen.getByTestId('review-notes'));
    expect(screen.getAllByRole('button', { name: 'Approve' })).toHaveLength(1);
  });

  it('is under it on a phone, and the answer gives way to the note', async () => {
    await open(inReview(), PHONE);
    expect(screen.queryByTestId('video-details')).toBeNull();
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('The clip is ready');
    goTo(7);
    press('Note at 0:07');
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(button('Approve')).toBeInTheDocument();
  });

  it('is in the sheet of a phone that lies, where a note is written too', async () => {
    await open(inReview(), LYING);
    goTo(7);
    press('Note at 0:07');
    const sheet = screen.getByRole('dialog', { name: 'Details' });
    expect(sheet).toContainElement(field());
    expect(sheet).toContainElement(button('Approve'));
    await act(() => new Promise((r) => { requestAnimationFrame(r); }));
    expect(field()).toHaveFocus();
  });
});

describe('whoever does not review it', () => {
  it.each<[string, IssueWait | null]>([
    ['nothing waits', null],
    ['it waits for someone else', { ...WAIT, member: { id: 'eva', name: 'Eva', agent: null } }],
    ['it is a question', { ...WAIT, kind: 'question', questionId: 'q' }],
  ])('has the room, with no tools, when %s', async (_, wait) => {
    await open(inReview({}, wait));
    for (const id of ['add-note', 'film-strip', 'review-notes', 'next-video']) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.getByRole('complementary', { hidden: true })).toHaveClass('hidden');
  });

  it('with notes from when they did, is told, and may save or delete them', async () => {
    const view = await open();
    note(7, 'Too fast');
    view.unmount();
    await open(inReview({}, null));
    expect(notesButton()).toHaveAccessibleName('Notes 1 , 1 not sent');
    fireEvent.click(notesButton());
    expect(screen.getByTestId('notes-stuck')).toHaveTextContent('1 note not saved: only you have it, on this device.');
    press('Delete');
    expect(localStorage.getItem('prism-review-notes')).toBe('{}');
    press('Note deleted. Undo');
    expect(listed()).toEqual(['0:07Too fastNot saved']);
    await act(async () => press('Save'));
    expect(api.createComment).toHaveBeenCalledWith('space-1', 'task-1', { author: 'user', type: 'note', text: 'Notes on `wide.webm`, version 1:\n- 0:07 Too fast' });
    expect(localStorage.getItem('prism-review-notes')).toBe('{}');
  });
});

describe('the button that shows the notes', () => {
  const show = () => fireEvent.click(notesButton());

  it.each([['a computer', COMPUTER], ['a phone held up', PHONE], ['a phone that lies', LYING]])('with nothing to review shows what they are taken with, and takes it away, on %s', async (_, screenIs) => {
    await open(inReview({}, null), screenIs);
    expect(notesButton()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('add-note')).toBeNull();
    show();
    expect(notesButton()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('add-note')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByTestId('artifact-video')).toBe(video);
    show();
    expect(screen.queryByTestId('add-note')).toBeNull();
    expect(screen.getByTestId('artifact-video')).toBe(video);
  });

  it('says how many there are before they are shown, and puts their marks', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [comment('c1', 'wide.webm', 7, 'Too fast'), comment('c2', 'other.webm', 9, 'Not of this')] }) as never);
    await open(inReview({}, null));
    await waitFor(() => expect(notesButton()).toHaveAccessibleName('Notes 1'));
    expect(screen.queryByTestId('note-mark')).toBeNull();
    show();
    fireEvent.click(screen.getByTestId('note-mark'));
    expect(video.currentTime).toBe(7);
    expect(listed()).toEqual(['0:07Too fastNina']);
    // It is what others said: not for this person to change here.
    expect(screen.queryByRole('button', { name: /the note at 0:07/ })).toBeNull();
  });

  it('is not there with no issue to leave them on, nor for who may only look', async () => {
    const view = await open(inReview({ producer: null }));
    expect(screen.queryByTestId('notes-toggle')).toBeNull();
    view.unmount();
    act(() => useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role: 'viewer' } } } as never));
    await open(inReview({}, null));
    expect(screen.queryByTestId('notes-toggle')).toBeNull();
  });

  it('in a review takes it all out of the way, and loses nothing: neither the note half written nor those not sent', async () => {
    await open();
    note(7, 'Too fast');
    expect(notesButton()).toHaveAttribute('aria-pressed', 'true');
    goTo(34);
    press('Note at 0:34');
    fireEvent.change(field(), { target: { value: 'One sec' } });
    show();
    for (const id of ['add-note', 'review-notes', 'note-field', 'note-mark']) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.getByTestId('notes-unsent')).toBeInTheDocument();
    expect(notesButton()).toHaveAccessibleName('Notes 2 , 2 not sent');
    expect(document.querySelector('[data-unsent="kept"]')).not.toBeNull();
    // The answer is still a press away.
    fireEvent.click(screen.getByTestId('video-details'));
    expect(button('Send back with 2 notes')).toBeEnabled();
    fireEvent.click(screen.getByTestId('video-details'));
    show();
    expect(field()).toHaveValue('One sec');
    expect(listed()).toEqual(['0:07Too fast']);
  });

  it.each([['held up', PHONE], ['that lies', LYING]])('in a review leaves the answer in the sheet of a phone %s', async (_, screenIs) => {
    await open(inReview(), screenIs);
    show();
    fireEvent.click(screen.getByTestId('video-details'));
    expect(screen.getByRole('dialog', { name: 'Details' })).toContainElement(button('Approve'));
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(inReview({}, null), '"two"'));
    await act(async () => press('Approve'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull());
  });

  it('asks before losing the answer to a question half written in the sheet of a phone', async () => {
    await open(inReview({}, { ...WAIT, kind: 'question', questionId: 'q' }), PHONE);
    fireEvent.click(screen.getByTestId('video-details'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Blue' } });
    show();
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Discard what you wrote?');
    expect(notesButton()).toHaveAttribute('aria-pressed', 'false');
  });

  it('on a computer says where the answer is, when it takes the details away with them', async () => {
    await open();
    expect(screen.getByTestId('video-details')).toHaveTextContent('Details');
    show();
    expect(screen.getByTestId('video-details')).toHaveTextContent('Review');
    fireEvent.click(screen.getByTestId('video-details'));
    expect(button('Approve')).toBeVisible();
  });

  it('on a computer does not open again the details that were closed, and tells of the note that was in them', async () => {
    await open();
    press('Note at 0:00');
    fireEvent.change(field(), { target: { value: 'Half' } });
    fireEvent.click(screen.getByTestId('video-details'));
    expect(screen.queryByTestId('note-field')).toBeNull();
    expect(screen.getByTestId('notes-unsent')).toBeInTheDocument();
    show();
    expect(screen.getByTestId('video-details')).toHaveAttribute('aria-expanded', 'false');
  });

  it('says in the field that a note goes to the issue, when there is no review to take it', async () => {
    const view = await open();
    press('Note at 0:00');
    expect(field()).toHaveAttribute('placeholder', 'What has to change here');
    view.unmount();
    await open(inReview({}, null));
    show();
    press('Note at 0:00');
    expect(field()).toHaveAttribute('placeholder', 'Comment on ART-1');
  });

  it('leaves the details open, when they were before', async () => {
    await open(inReview({}, null));
    const details = () => screen.queryByRole('complementary', { name: 'Details' });
    show();
    show();
    expect(details()).toHaveClass('hidden');
    fireEvent.click(screen.getByTestId('video-details'));
    show();
    show();
    expect(details()).not.toHaveClass('hidden');
  });

  it('brings the note half written with the sheet of a phone that lies', async () => {
    await open(inReview({}, null), LYING);
    show();
    press('Note at 0:00');
    fireEvent.change(field(), { target: { value: 'Half' } });
    fireEvent.click(screen.getByTestId('sheet-backdrop'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull());
    show();
    show();
    expect(screen.getByRole('dialog', { name: 'Details' })).toContainElement(field());
    expect(field()).toHaveValue('Half');
  });

  it('put back as it was, lets the next review show them', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open(inReview({}, null));
    show();
    show();
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(inReview(), '"two"'));
    await poll();
    expect(screen.getByTestId('add-note')).toBeInTheDocument();
  });
});

describe('a note with no review to take it', () => {
  const SAID = { author: 'user', type: 'note', text: 'Notes on `wide.webm`, version 1:\n- 0:34 Longer' };
  const start = async (screenIs = COMPUTER) => {
    await open(inReview({}, null), screenIs);
    fireEvent.click(notesButton());
  };

  it.each([['a computer', COMPUTER], ['a phone', PHONE]])('is saved once written as a comment on the issue, and answers nothing, on %s', async (_, screenIs) => {
    await start(screenIs);
    await save(34.6, 'Longer');
    expect(api.createComment).toHaveBeenCalledOnce();
    expect(api.createComment).toHaveBeenCalledWith('space-1', 'task-1', SAID);
    expect(api.answerWait).not.toHaveBeenCalled();
    expect(listed()).toEqual(['0:34LongerAna']);
    expect(screen.getAllByTestId('note-mark')).toHaveLength(1);
    expect(screen.getByText('Note saved at 0:34')).toHaveAttribute('role', 'status');
    expect(localStorage.getItem('prism-review-notes')).toBe('{}');
    expect(document.querySelector('[data-unsent]')).toBeNull();
  });

  it('is there once, when the comments are read again with it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await start();
    await save(34, 'Longer');
    const made = await vi.mocked(api.createComment).mock.results[0].value;
    vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [made] }) as never);
    await poll();
    expect(listed()).toEqual(['0:34LongerAna']);
  });

  it('with a review for someone else is a comment too', async () => {
    await open(inReview({}, { ...WAIT, member: { id: 'eva', name: 'Eva', agent: null } }));
    fireEvent.click(notesButton());
    await save(34, 'Longer');
    expect(api.createComment).toHaveBeenCalledWith('space-1', 'task-1', SAID);
    expect(api.answerWait).not.toHaveBeenCalled();
  });

  it('that could not be saved stays here, says so, and is saved with a press', async () => {
    vi.mocked(api.createComment).mockRejectedValueOnce(new Error('offline'));
    await start();
    await save(34, 'Longer');
    expect(useAppStore.getState().toast?.message).toBe('The note was not saved: offline');
    expect(listed()).toEqual(['0:34LongerNot saved']);
    expect(screen.getByTestId('notes-stuck')).toHaveTextContent('1 note not saved');
    expect(screen.getByTestId('notes-unsent')).toBeInTheDocument();
    await act(async () => press('Save'));
    expect(screen.queryByTestId('notes-stuck')).toBeNull();
    expect(listed()).toEqual(['0:34LongerAna']);
  });

  it('on its way cannot be changed nor sent twice, and nothing says that it is not saved', async () => {
    let arrive = () => {};
    vi.mocked(api.createComment).mockImplementationOnce((_, __, { text }) => new Promise((resolve) => { arrive = () => resolve({ id: 'made', author: 'Ana', type: 'note', resolved: false, createdAt: '', text }); }));
    await start();
    note(34, 'Longer');
    expect(listed()).toEqual(['0:34Longer']);
    for (const name of [/^Edit the note/, /^Delete the note/, 'Save']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByTestId('notes-unsent')).toBeNull();
    await act(async () => arrive());
    expect(listed()).toEqual(['0:34LongerAna']);
  });

  it('left with Escape is not said to anyone, and stays here', async () => {
    await start();
    goTo(34);
    press('Note at 0:34');
    fireEvent.change(field(), { target: { value: 'Lon' } });
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(api.createComment).not.toHaveBeenCalled();
    expect(useAppStore.getState().artifactPage).not.toBeNull();
    expect(listed()).toEqual(['0:34LonNot saved']);
    press('Edit the note at 0:34');
    fireEvent.change(field(), { target: { value: 'Longer' } });
    await act(async () => { fireEvent.keyDown(field(), { key: 'Enter' }); });
    expect(api.createComment).toHaveBeenCalledWith('space-1', 'task-1', SAID);
  });

  it('is saved when another is begun', async () => {
    await start();
    goTo(34);
    press('Note at 0:34');
    fireEvent.change(field(), { target: { value: 'Longer' } });
    goTo(50);
    await act(async () => press('Note at 0:50'));
    expect(api.createComment).toHaveBeenCalledWith('space-1', 'task-1', SAID);
    expect(field()).toHaveValue('');
  });

  it('emptied, of those left here, is deleted and not saved', async () => {
    vi.mocked(api.createComment).mockRejectedValueOnce(new Error('offline'));
    await start();
    await save(34, 'Longer');
    press('Edit the note at 0:34');
    fireEvent.change(field(), { target: { value: '' } });
    await act(async () => { fireEvent.keyDown(field(), { key: 'Enter' }); });
    expect(api.createComment).toHaveBeenCalledOnce();
    expect(listed()).toEqual([]);
    expect(button('Note deleted. Undo')).toBeInTheDocument();
  });

  it('goes on being written when the review it was for is answered by someone else, and is saved then', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    goTo(34);
    press('Note at 0:34');
    fireEvent.change(field(), { target: { value: 'Longer' } });
    vi.mocked(api.getArtifact).mockResolvedValue(fresh(inReview({}, null), '"two"'));
    await poll();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(field()).toHaveValue('Longer');
    await act(async () => { fireEvent.keyDown(field(), { key: 'Enter' }); });
    expect(api.createComment).toHaveBeenCalledWith('space-1', 'task-1', SAID);
  });
});

describe('several left here', () => {
  /** Two that a review left behind. */
  const left = async () => {
    const view = await open();
    note(7, 'Too fast');
    note(34, 'Longer');
    view.unmount();
    const again = await open(inReview({}, null));
    fireEvent.click(notesButton());
    return again;
  };

  it('are saved one by one, and the one that fails stays', async () => {
    await left();
    vi.mocked(api.createComment).mockResolvedValueOnce({ ...comment('made', 'wide.webm', 7, 'Too fast'), author: 'Ana' } as never).mockRejectedValueOnce(new Error('offline'));
    await act(async () => press('Save'));
    expect(listed()).toEqual(['0:07Too fastAna', '0:34LongerNot saved']);
    expect(screen.getByTestId('notes-stuck')).toHaveTextContent('1 note not saved');
  });

  it('are not offered again to whoever closes the page and comes back while they are on their way', async () => {
    const view = await left();
    let arrive = () => {};
    vi.mocked(api.createComment).mockImplementation((_, __, { text }) => new Promise((resolve) => { arrive = () => resolve({ id: 'made', author: 'Ana', type: 'note', resolved: false, createdAt: '', text }); }));
    press('Save');
    view.unmount();
    await open(inReview({}, null));
    fireEvent.click(notesButton());
    expect(listed()).toEqual(['0:07Too fast', '0:34Longer']);
    expect(screen.queryByTestId('notes-stuck')).toBeNull();
    await act(async () => arrive());
    await act(async () => arrive());
    expect(localStorage.getItem('prism-review-notes')).toBe('{}');
  });
});

describe('over the whole screen of a computer', () => {
  const whole = async (detail = inReview()) => {
    await open(detail);
    const stage = video.parentElement!;
    const fill = (el: Element | null) => {
      Object.defineProperty(document, 'fullscreenElement', { value: el, configurable: true });
      fireEvent(document, new Event('fullscreenchange'));
    };
    stage.requestFullscreen = vi.fn(async () => fill(stage));
    document.exitFullscreen = vi.fn(async () => fill(null));
    await act(async () => press('Full screen'));
    return stage;
  };
  afterEach(() => { Reflect.deleteProperty(document, 'fullscreenElement'); });
  const isHidden = (el: Element) => el.closest('[data-hides]')!.classList.contains('opacity-0');

  it('has on the video its frames and the way to write a note, once each', async () => {
    const stage = await whole();
    for (const id of ['add-note', 'video-timeline', 'notes-toggle']) {
      expect(screen.getAllByTestId(id)).toHaveLength(1);
      expect(stage).toContainElement(screen.getByTestId(id));
    }
  });

  it('writes the note there, and gives the focus back', async () => {
    const stage = await whole();
    goTo(34);
    press('Note at 0:34');
    expect(stage).toContainElement(field());
    expect(field()).toHaveFocus();
    fireEvent.change(field(), { target: { value: 'Longer' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(screen.queryByTestId('note-field')).toBeNull();
    expect(screen.getByTestId('note-mark')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('add-note')).toHaveFocus());
  });

  it('hides them while it plays, not while a note is written', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await whole();
    const later = () => act(() => vi.advanceTimersByTimeAsync(5000));
    await act(async () => press('Play'));
    await later();
    expect(isHidden(screen.getByTestId('add-note'))).toBe(true);
    fireEvent.pointerMove(screen.getByTestId('video-room'));
    expect(isHidden(screen.getByTestId('add-note'))).toBe(false);
    press('Note at 0:00');
    // From a headset.
    await act(async () => { void video.play(); });
    await later();
    expect(isHidden(field())).toBe(false);
  });

  it('keeps the note half written on the way out', async () => {
    const stage = await whole();
    press('Note at 0:00');
    fireEvent.change(field(), { target: { value: 'Half' } });
    await act(async () => press('Exit full screen'));
    expect(field()).toHaveValue('Half');
    expect(stage).not.toContainElement(field());
  });

  it('with nothing to review has only the button, which brings them', async () => {
    const stage = await whole(inReview({}, null));
    expect(screen.queryByTestId('add-note')).toBeNull();
    fireEvent.click(notesButton());
    expect(stage).toContainElement(screen.getByTestId('add-note'));
    await save(34, 'Longer');
    expect(api.createComment).toHaveBeenCalledOnce();
    fireEvent.click(notesButton());
    expect(screen.queryByTestId('add-note')).toBeNull();
  });
});

it('the issue shows the notes that are not sent, and sends them too', async () => {
  const view = await open();
  note(7, 'Too fast');
  view.unmount();
  render(<WaitPanel wait={WAIT} spaceId="space-1" taskId="task-1" onChanged={() => {}} />);
  expect(screen.getByTestId('notes-to-send')).toHaveTextContent('Your 1 note, not sent yet');
  await act(async () => press('Send back with 1 note'));
  expect(api.answerWait).toHaveBeenCalledWith('space-1', 'task-1', { approved: false, text: 'Notes on `wide.webm`, version 1:\n- 0:07 Too fast' });
});
