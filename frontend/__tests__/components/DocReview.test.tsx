/**
 * Notes on what is read or looked at: on the words that are chosen in a text or an HTML page, and on a point
 * of an image. They travel as those on a video do, in the answer of whoever reviews it or as a comment.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ArtifactPage } from '../../src/components/artifacts/ArtifactPage';
import { WaitPanel } from '../../src/components/board/WaitPanel';
import { DiscardDialog } from '../../src/components/modals/DiscardDialog';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import { REPORT_DETAIL, SPACE, fresh } from '../helpers/artifacts';
import { onA } from '../helpers/device';
import { choose, layOut } from '../helpers/layout';
import { readNotes } from '../../src/utils/reviewNotes';
import type { ArtifactDetail, IssueWait } from '../../src/types';

vi.mock('../../src/api/client', async (original) => ({
  ...(await original<typeof api>()),
  getBoard: vi.fn(async () => null),
  getWaiting: vi.fn(async () => ({ waiting: [], total: 0 })),
  answerWait: vi.fn(),
  createComment: vi.fn(),
  getArtifact: vi.fn(),
  getArtifactText: vi.fn(),
  getArtifactHtml: vi.fn(),
  getTaskForPanel: vi.fn(),
}));

const PLAN = '# Plan\n\nTwo weeks.\n\n## Riders\n\nThey pay an extra fee, and an extra fee again.\n';
const WAIT: IssueWait = { kind: 'review', member: { id: 'me', name: 'Ana', agent: null }, from: { id: 'iris', name: 'Iris', agent: null }, since: '2026-12-21T10:00:00.000Z', text: 'The plan is ready' };
const of = (over: Partial<ArtifactDetail>, wait: IssueWait | null = WAIT): ArtifactDetail => {
  const detail = { ...REPORT_DETAIL, id: 'plan', name: 'plan.md', ...over };
  return { ...detail, producer: { ...REPORT_DETAIL.producer!, results: [{ id: detail.id, name: detail.name }], waitingFor: wait } };
};
const IMAGE = { id: 'home', name: 'home.png', mime: 'image/png', view: 'image' as const };
const PAGE = { id: 'prices', name: 'prices.html', mime: 'text/html', view: 'html' as const };
const comment = (text: string) => ({ id: 'c1', author: 'Nina', type: 'note', resolved: false, createdAt: '', text });

async function open(detail = of({}), device: 'computer' | 'phone' = 'computer') {
  onA(device);
  vi.mocked(api.getArtifact).mockResolvedValue(fresh(detail));
  useAppStore.getState().openArtifact(detail.id, { kind: 'artifacts' });
  render(<><ArtifactPage /><DiscardDialog /></>);
  await screen.findByTestId('doc-room');
  // It takes the keyboard when it opens, and in jsdom that undoes what is chosen.
  await waitFor(() => expect(screen.getByTestId('artifact-page')).toHaveFocus());
}
async function openPlan(...args: Parameters<typeof open>) {
  await open(...args);
  await screen.findByRole('heading', { name: 'Plan' });
}
const settle = () => act(() => new Promise((done) => { setTimeout(done, 330); }));
const pick = async (words: string) => { choose(screen.getByTestId('text-stage'), words); await settle(); };
const field = () => screen.getByTestId('note-field');
const write = (text: string) => {
  fireEvent.change(field(), { target: { value: text } });
  fireEvent.keyDown(field(), { key: 'Enter' });
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const listed = () => screen.queryAllByTestId('review-note').map((el) => within(el).getByTestId('note-moment').textContent);
/** What the person who made it receives, once the answer is sent. */
async function sendBack() {
  press(/^Send back with/);
  await waitFor(() => expect(api.answerWait).toHaveBeenCalled());
  return JSON.stringify(vi.mocked(api.answerWait).mock.lastCall);
}

beforeEach(() => {
  vi.clearAllMocks();
  layOut(globalThis);
  vi.mocked(api.getArtifactText).mockResolvedValue({ text: PLAN, truncated: false });
  vi.mocked(api.getArtifactHtml).mockResolvedValue('<h1>Prices</h1>');
  vi.mocked(api.answerWait).mockResolvedValue({} as never);
  vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [] }) as never);
  vi.mocked(api.createComment).mockImplementation(async (_, __, { text }) => ({ ...comment(text), id: 'made', author: 'Ana' }) as never);
  localStorage.clear();
  window.dispatchEvent(new StorageEvent('storage', { key: 'prism-review-notes' }));
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], toast: null } as never);
  useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role: 'member' } } } as never);
});
afterEach(() => vi.restoreAllMocks());

describe('on a text', () => {
  it('a press alone takes none, and with some words chosen there is a button beside them', async () => {
    await openPlan();
    fireEvent.click(screen.getByText(/They pay/));
    await settle();
    expect(screen.queryByTestId('note-field')).toBeNull();
    expect(screen.queryByTestId('note-on-words')).toBeNull();
    await pick('an extra fee');
    fireEvent.click(await screen.findByTestId('note-on-words'));
    expect(field()).toHaveFocus();
    expect(screen.getByTestId('note-place')).toHaveTextContent('Riders · “an extra fee”');
    write('How much?');
    expect(listed()).toEqual(['Note 1, at Riders · “an extra fee”. 1Riders · “an extra fee”How much?']);
    expect(screen.getAllByTestId('marked-words')).toHaveLength(1);
  });

  it('whoever made it receives the words, their heading and the line of the file, in the order they are read', async () => {
    await openPlan();
    await pick('an extra fee');
    fireEvent.click(await screen.findByTestId('note-on-words'));
    write('How much?');
    // The button takes the keyboard again.
    await waitFor(() => expect(screen.getByTestId('add-note')).toHaveFocus());
    await pick('Two weeks');
    fireEvent.click(await screen.findByTestId('note-on-words'));
    write('Three');
    expect(await sendBack()).toContain(JSON.stringify('Notes on `plan.md`, version 1:\n1. Line 3, in “Plan”, on “Two weeks”: Three\n2. Line 7, in “Riders”, on “an extra fee”: How much?').slice(1, -1));
  });

  it('can be gone through with the keys, which Safari does not do on its own', async () => {
    await openPlan();
    expect(screen.getByTestId('text-stage')).toHaveAttribute('tabindex', '0');
  });

  it('pressed before it is known what is chosen, none is taken: it would be on something else', async () => {
    await openPlan();
    choose(screen.getByTestId('text-stage'), 'Two weeks');
    await act(() => new Promise((done) => { setTimeout(done, 40); }));
    fireEvent.click(screen.getByTestId('add-note'));
    expect(screen.queryByTestId('note-field')).toBeNull();
    await settle();
    // The words before are no longer those that are chosen.
    choose(screen.getByTestId('text-stage'), 'an extra fee');
    await act(() => new Promise((done) => { setTimeout(done, 40); }));
    fireEvent.click(screen.getByTestId('add-note'));
    expect(screen.queryByTestId('note-field')).toBeNull();
    await settle();
    fireEvent.click(screen.getByTestId('add-note'));
    expect(screen.getByTestId('note-place')).toHaveTextContent('“an extra fee”');
  });

  it('is on the words as soon as there is a button for them, before anything else is drawn', async () => {
    await openPlan();
    const places: (string | null)[] = [];
    const watch = new MutationObserver(() => {
      const button = screen.queryByTestId('note-on-words');
      if (!button || places.length > 0) return;
      button.click();
      places.push('pressed');
    });
    watch.observe(document.body, { subtree: true, childList: true });
    // As in a browser: `act` would do at once what there is left for later.
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    choose(screen.getByTestId('text-stage'), 'Two weeks');
    await new Promise((done) => { setTimeout(done, 400); });
    vi.unstubAllGlobals();
    watch.disconnect();
    expect(places).toEqual(['pressed']);
    expect(screen.getByTestId('note-place')).toHaveTextContent('“Two weeks”');
  });

  it('with nothing chosen it is about the whole document', async () => {
    await openPlan();
    fireEvent.click(screen.getByTestId('add-note'));
    write('Too long');
    expect(await sendBack()).toContain('1. On the whole document: Too long');
  });

  it('where there is nothing to review, it is saved as a comment, after those already there', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [comment('Notes on `plan.md`, version 1:\n1. On the whole document: Nice')] }) as never);
    await openPlan(of({}, null));
    fireEvent.click(screen.getByTestId('notes-toggle'));
    await waitFor(() => expect(listed()).toHaveLength(1));
    await pick('Two weeks');
    fireEvent.click(await screen.findByTestId('note-on-words'));
    write('Three');
    await waitFor(() => expect(api.createComment).toHaveBeenCalled());
    expect(vi.mocked(api.createComment).mock.lastCall![2].text).toBe('Notes on `plan.md`, version 1:\n2. Line 3, in “Plan”, on “Two weeks”: Three');
  });

  it('whoever made it reads each with the number it has here, after those already sent', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [comment('Notes on `plan.md`, version 1:\n1. On the whole document: Nice'), comment('Notes on `other.md`, version 1:\n1. On the whole document: Not of this')] }) as never);
    await openPlan();
    await waitFor(() => expect(listed()).toHaveLength(1));
    await pick('an extra fee');
    fireEvent.click(await screen.findByTestId('note-on-words'));
    write('How much?');
    await waitFor(() => expect(screen.getByTestId('add-note')).toHaveFocus());
    fireEvent.click(screen.getByTestId('add-note'));
    write('Shorter');
    expect(listed().map((said) => /^Note (\d)/.exec(said!)![1] + said!.slice(-4))).toEqual(['1Nina', '2rter', '3uch?']);
    expect(await sendBack()).toContain('2. On the whole document: Shorter\\n3. Line 7');
  });

  it('two saved one right after the other have a number each, the same as here', async () => {
    const answers: (() => void)[] = [];
    vi.mocked(api.createComment).mockImplementation((_, __, { text }) => new Promise((done) => { answers.push(() => done({ ...comment(text), id: text, author: 'Ana' } as never)); }));
    await openPlan(of({}, null));
    fireEvent.click(screen.getByTestId('notes-toggle'));
    await pick('an extra fee');
    fireEvent.click(await screen.findByTestId('note-on-words'));
    write('How much?');
    await waitFor(() => expect(screen.getByTestId('add-note')).toHaveFocus());
    fireEvent.click(screen.getByTestId('add-note'));
    write('Shorter');
    const numbers = () => listed().map((said) => /^Note (\d).*(How much|Shorter)/.exec(said!)!.slice(1).join(' '));
    expect(numbers()).toEqual(['1 How much', '2 Shorter']);
    await act(async () => answers[0]());
    expect(numbers()).toEqual(['1 How much', '2 Shorter']);
    await act(async () => answers[1]());
    expect(numbers()).toEqual(['1 How much', '2 Shorter']);
    expect(vi.mocked(api.createComment).mock.calls.map(([, , { text }]) => text.split('\n')[1])).toEqual(['1. Line 7, in “Riders”, on “an extra fee”: How much?', '2. On the whole document: Shorter']);
  });

  it('two on their way are numbered as they go, and one waits for the other', async () => {
    const answers: (() => void)[] = [];
    vi.mocked(api.createComment).mockImplementation((_, __, { text }) => new Promise((done) => { answers.push(() => done({ ...comment(text), id: text, author: 'Ana' } as never)); }));
    await openPlan(of({}, null));
    fireEvent.click(screen.getByTestId('notes-toggle'));
    for (const text of ['First', 'Second']) {
      fireEvent.click(screen.getByTestId('add-note'));
      write(text);
    }
    await settle();
    expect(answers).toHaveLength(1);
    await act(async () => answers[0]());
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[1]());
    expect(listed().map((said) => /(First|Second)/.exec(said!)![1])).toEqual(['First', 'Second']);
  });

  it('a blank one takes no number from the rest, which would be sent with another', async () => {
    await openPlan();
    await pick('an extra fee');
    fireEvent.click(await screen.findByTestId('note-on-words'));
    write('How much?');
    await waitFor(() => expect(screen.getByTestId('add-note')).toHaveFocus());
    fireEvent.click(screen.getByTestId('add-note'));
    expect(screen.getByTestId('note-place')).toHaveAccessibleName(/note 1:/);
    expect(listed()[0]).toMatch(/^Note 1,/);
    fireEvent.change(field(), { target: { value: 'S' } });
    expect(listed()[0]).toMatch(/^Note 2,/);
  });

  it('a note that is changed keeps its number', async () => {
    await openPlan();
    for (const text of ['First', 'Second']) {
      fireEvent.click(screen.getByTestId('add-note'));
      write(text);
    }
    press('Edit note 1');
    expect(screen.getByTestId('note-place')).toHaveAccessibleName(/note 1:/);
    write('First, again');
    expect(listed().map((said) => said!.replace(/.*document/, ''))).toEqual(['First, again', 'Second']);
  });

  it('a viewer reads it and takes none', async () => {
    useAuthStore.setState({ status: { user: { id: 'me', name: 'Ana', role: 'viewer' } } } as never);
    await openPlan(of({}, null));
    await pick('Two weeks');
    expect(screen.queryByTestId('note-on-words')).toBeNull();
    expect(screen.queryByTestId('add-note')).toBeNull();
  });

  it('on a phone the button under the document says what it is about', async () => {
    await openPlan(of({}), 'phone');
    expect(screen.getByText('Select what has to change')).toBeInTheDocument();
    await pick('Two weeks');
    expect(screen.queryByTestId('note-on-words')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Note on “Two weeks”' }));
    write('Three');
    expect(await screen.findByTestId('artifact-links-bar')).toHaveTextContent('1 note');
  });
});

it('with more notes than anyone reads, marks some of them and stays quick', async () => {
  const many = Array.from({ length: 260 }, (_, i) => `${i + 1}. On “an extra fee”: Note ${i}`).join('\n');
  vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [comment(`Notes on \`plan.md\`, version 1:\n${many}`)] }) as never);
  await openPlan();
  await waitFor(() => expect(listed()).toHaveLength(260));
  await waitFor(() => expect(screen.getAllByTestId('place-mark')).toHaveLength(200));
});

it('answered from its issue, they go on counting too', async () => {
  const sent = readNotes('Notes on `plan.md`, version 1:\n1. On the whole document: Nice');
  await openPlan();
  fireEvent.click(screen.getByTestId('add-note'));
  write('Shorter');
  cleanup();
  render(<WaitPanel wait={WAIT} spaceId="space-1" taskId={REPORT_DETAIL.producer!.id} sentNotes={sent} onChanged={() => {}} />);
  expect(await sendBack()).toContain('2. On the whole document: Shorter');
});

describe('on a phone, with something already in its place', () => {
  const noteOn = (words: string) => screen.findByRole('button', { name: `Note on “${words}”` });

  it('other words can be chosen while one is looked at', async () => {
    await openPlan(of({}), 'phone');
    await pick('Two weeks');
    fireEvent.click(await noteOn('Two weeks'));
    write('Three');
    fireEvent.click(screen.getAllByTestId('place-mark')[0]);
    expect(await screen.findByTestId('chosen-note')).toHaveTextContent('Three');
    await pick('an extra fee');
    fireEvent.click(await noteOn('an extra fee'));
    expect(screen.getByTestId('note-place')).toHaveTextContent('“an extra fee”');
  });

  it('the words that are chosen stay so when another note arrives', async () => {
    let arrive = () => {};
    vi.mocked(api.createComment).mockImplementation((_, __, { text }) => new Promise((done) => { arrive = () => done({ ...comment(text), id: text } as never); }));
    await openPlan(of({}, null), 'phone');
    fireEvent.click(screen.getByTestId('notes-toggle'));
    fireEvent.click(screen.getByTestId('add-note'));
    write('First');
    await waitFor(() => expect(screen.getByTestId('add-note')).toHaveFocus());
    await pick('Two weeks');
    fireEvent.click(await noteOn('Two weeks'));
    fireEvent.change(field(), { target: { value: 'Half written' } });
    await pick('an extra fee');
    await noteOn('an extra fee');
    await act(async () => arrive());
    await settle();
    expect(await noteOn('an extra fee')).toBeInTheDocument();
  });

  it('one on its way is neither changed nor deleted', async () => {
    let arrive = () => {};
    vi.mocked(api.createComment).mockImplementation((_, __, { text }) => new Promise((done) => { arrive = () => done({ ...comment(text), id: text } as never); }));
    await openPlan(of({}, null), 'phone');
    fireEvent.click(screen.getByTestId('notes-toggle'));
    await pick('Two weeks');
    fireEvent.click(await noteOn('Two weeks'));
    write('Three');
    fireEvent.click(screen.getAllByTestId('place-mark')[0]);
    const card = await screen.findByTestId('chosen-note');
    expect(within(card).getAllByRole('button')).toHaveLength(1);
    await act(async () => arrive());
  });

  it('the keyboard goes to the note that is looked at, and then to what takes its place', async () => {
    await openPlan(of({}), 'phone');
    fireEvent.click(screen.getByTestId('add-note'));
    write('Shorter');
    fireEvent.click(await screen.findByTestId('artifact-links-bar'));
    fireEvent.click(within(screen.getByTestId('review-note')).getByTestId('note-moment'));
    const card = () => screen.getByTestId('chosen-note');
    await waitFor(() => expect(within(card()).getByTestId('note-moment')).toHaveFocus());
    fireEvent.click(within(card()).getByTestId('note-moment'));
    await waitFor(() => expect(screen.getByTestId('add-note')).toHaveFocus());
    fireEvent.click(screen.getByTestId('artifact-links-bar'));
    fireEvent.click(within(screen.getByTestId('review-note')).getByTestId('note-moment'));
    fireEvent.click(within(card()).getByRole('button', { name: 'Delete note 1' }));
    // jsdom lets the one of the closed sheet, which is not seen, have the keyboard.
    await waitFor(() => expect(document.activeElement).toHaveAccessibleName('Note deleted. Undo'));
    const undo = within(screen.getByTestId('doc-foot')).getByRole('button', { name: 'Note deleted. Undo' });
    expect(screen.queryByText(/^Note kept/)).toBeNull();
    fireEvent.click(undo);
    await waitFor(() => expect(screen.getByTestId('add-note')).toHaveFocus());
    fireEvent.click(screen.getByTestId('add-note'));
    write('Another');
    fireEvent.click(await screen.findByTestId('artifact-links-bar'));
    for (let i = 0; i < 2; i += 1) fireEvent.click(screen.getAllByRole('button', { name: /^Delete note/ })[0]);
    expect(screen.getByTestId('doc-foot')).toHaveTextContent('2 notes deleted');
  });

  it('and while one is written, which is kept', async () => {
    await openPlan(of({}), 'phone');
    await pick('Two weeks');
    fireEvent.click(await noteOn('Two weeks'));
    fireEvent.change(field(), { target: { value: 'Half written' } });
    await pick('an extra fee');
    fireEvent.click(await noteOn('an extra fee'));
    expect(field()).toHaveValue('');
    write('How much?');
    expect(await sendBack()).toContain(JSON.stringify('1. Line 3, in “Plan”, on “Two weeks”: Half written\n2. Line 7, in “Riders”, on “an extra fee”: How much?').slice(1, -1));
  });
});

describe('on a new version', () => {
  const second = of({ id: 'plan-2', version: 2, versions: [
    { id: 'plan-2', name: 'plan.md', version: 2, createdBy: 'Iris', createdAt: '', producer: null },
    { id: 'plan', name: 'plan.md', version: 1, createdBy: 'Iris', createdAt: '', producer: null },
  ] as never });

  it('those of the last one are in the list, say whether their words are there, and are seen only when asked for', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [comment('Notes on `plan.md`, version 1:\n1. Line 3, on “Two weeks”: Three\n2. Line 5, on “a free ride”: Who pays?')] }) as never);
    await openPlan(second);
    const same = await screen.findByText('Three');
    await waitFor(() => expect(same.closest('button')).toHaveTextContent('These words are the same'));
    expect(screen.getByText('Who pays?').closest('button')).toHaveTextContent('These words changed');
    expect(screen.queryByTestId('marked-words')).toBeNull();
    fireEvent.click(same);
    expect(await screen.findAllByTestId('marked-words')).toHaveLength(1);
    fireEvent.click(screen.getByText('Who pays?'));
    await waitFor(() => expect(screen.queryByTestId('marked-words')).toBeNull());
  });
});

describe('on an image', () => {
  let resize = () => {};
  const openImage = async (device?: 'phone') => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
    vi.stubGlobal('ResizeObserver', class { constructor(private tell: () => void) { resize = tell; } observe() { this.tell(); } disconnect() {} unobserve() {} });
    await open(of(IMAGE), device);
    const image = screen.getByRole('img', { name: 'home.png' });
    Object.defineProperties(image, { naturalWidth: { value: 500 }, naturalHeight: { value: 400 } });
    fireEvent.load(image);
  };
  const tap = (clientX: number, clientY: number) => {
    const at = { clientX, clientY, pointerId: 1 };
    fireEvent.pointerDown(screen.getByTestId('image-stage'), at);
    fireEvent.pointerUp(screen.getByTestId('image-stage'), at);
    fireEvent.click(screen.getByTestId('image-stage'), at);
  };
  afterEach(() => vi.unstubAllGlobals());

  it('a press is a note there, and whoever made it receives the point', async () => {
    await openImage();
    tap(375, 300);
    expect(field()).toHaveFocus();
    write('Another colour');
    expect(screen.getAllByTestId('place-mark')).toHaveLength(1);
    expect(await sendBack()).toContain('1. At 25% across, 25% down (pixel 125, 100 of 500 × 400): Another colour');
  });

  it('a press somewhere else moves one with nothing written, and only leaves one that has', async () => {
    await openImage();
    tap(375, 300);
    tap(500, 400);
    expect(screen.getAllByTestId('place-mark')).toHaveLength(1);
    expect(screen.getByTestId('note-place')).toHaveAccessibleName(/50% across, 50% down/);
    fireEvent.change(field(), { target: { value: 'Here' } });
    tap(300, 300);
    expect(screen.queryByTestId('note-field')).toBeNull();
    expect(listed()).toHaveLength(1);
  });

  it('has no note until it can be seen, nor when it could not be loaded: there would be no point to say', async () => {
    await open(of(IMAGE));
    expect(screen.getByTestId('add-note')).toBeDisabled();
    fireEvent.error(screen.getByRole('img', { name: 'home.png' }));
    expect(screen.getByTestId('add-note')).toBeDisabled();
    fireEvent.click(screen.getByTestId('image-stage'));
    expect(screen.queryByTestId('note-field')).toBeNull();
  });

  it('a press far from it is none, but leaves the one that is written', async () => {
    await openImage();
    // It goes from 250, 200 to 750, 600.
    tap(500, 700);
    expect(screen.queryByTestId('note-field')).toBeNull();
    tap(400, 610);
    expect(screen.getByTestId('note-place')).toHaveAccessibleName(/30% across, 100% down/);
    tap(500, 750);
    expect(screen.getByTestId('note-place')).toHaveAccessibleName(/30% across, 100% down/);
    fireEvent.change(field(), { target: { value: 'Too close to the edge' } });
    tap(500, 750);
    expect(screen.queryByTestId('note-field')).toBeNull();
    expect(listed()).toHaveLength(1);
  });

  it('the mark of one that is emptied goes on moving with it', async () => {
    await openImage();
    tap(375, 300);
    write('Here');
    press('Edit note 1');
    fireEvent.change(field(), { target: { value: '' } });
    const mark = () => screen.getByTestId('place-mark').parentElement!.getAttribute('style');
    const before = mark();
    fireEvent.keyDown(screen.getByTestId('note-place'), { key: 'ArrowRight', shiftKey: true });
    expect(mark()).not.toBe(before);
  });

  it('one that is emptied is not sent, though its mark moved and it is still open', async () => {
    await openImage();
    tap(375, 300);
    write('Too dark');
    tap(500, 400);
    write('Too close');
    press('Edit note 1');
    fireEvent.change(field(), { target: { value: '' } });
    fireEvent.keyDown(screen.getByTestId('note-place'), { key: 'ArrowRight', shiftKey: true });
    const said = await sendBack();
    expect(said).toContain('Too close');
    expect(said).not.toContain('Too dark');
  });

  it('its marks move as it does when it gets larger, and by themselves with an arrow', async () => {
    await openImage();
    tap(375, 300);
    write('Here');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const [image, mark] = [screen.getByRole('img', { name: 'home.png' }), screen.getByTestId('place-mark').parentElement!];
    expect(image).toHaveClass('duration-slow', 'ease-out');
    expect(mark).toHaveClass('duration-slow', 'ease-out');
    act(() => resize());
    expect(mark).not.toHaveClass('duration-slow');
    fireEvent.click(screen.getByTestId('add-note'));
    for (let i = 0; i < 12; i += 1) fireEvent.keyDown(screen.getByTestId('note-place'), { key: 'ArrowRight', shiftKey: true });
    expect(image).not.toHaveClass('duration-slow');
  });

  it('the keyboard is not lost in what makes it larger', async () => {
    await openImage();
    const button = (name: string) => screen.getByRole('button', { name });
    button('Zoom in').focus();
    for (let i = 0; i < 9; i += 1) fireEvent.click(button('Zoom in'));
    expect(button('Zoom in')).toHaveAttribute('aria-disabled', 'true');
    expect(button('Zoom in')).toHaveFocus();
    fireEvent.click(button('Fit the image'));
    expect(button('Zoom in')).toHaveFocus();
  });

  it('moving it is not a press', async () => {
    await openImage();
    const stage = screen.getByTestId('image-stage');
    stage.setPointerCapture = vi.fn();
    fireEvent.pointerDown(stage, { clientX: 300, clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(stage, { clientX: 360, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(stage, { clientX: 360, clientY: 300, pointerId: 1 });
    fireEvent.click(stage, { clientX: 360, clientY: 300 });
    expect(screen.queryByTestId('note-field')).toBeNull();
  });

  it('with the keyboard, the arrows move it', async () => {
    await openImage();
    fireEvent.click(screen.getByTestId('add-note'));
    fireEvent.keyDown(screen.getByTestId('note-place'), { key: 'ArrowRight' });
    expect(screen.getByTestId('note-place')).toHaveAccessibleName(/52% across, 50% down/);
    fireEvent.keyDown(screen.getByTestId('note-place'), { key: 'Escape' });
    expect(screen.queryByTestId('note-field')).toBeNull();
    expect(screen.getByTestId('artifact-page')).toBeInTheDocument();
  });
});

describe('on an HTML page', () => {
  /** The reader that the frame would have: jsdom runs no scripts in it. */
  const answer = () => {
    const { port1, port2 } = new MessageChannel();
    const frame = screen.getByTestId<HTMLIFrameElement>('artifact-frame');
    act(() => { window.dispatchEvent(new MessageEvent('message', { data: 'prism-reader', source: frame.contentWindow, ports: [port2] })); });
    return port1;
  };

  it('stays alone in its frame: its scripts run with no origin, and say nothing of where they are', async () => {
    await open(of(PAGE));
    const frame = await screen.findByTestId('artifact-frame');
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(frame.getAttribute('srcdoc')).toContain("default-src 'none'");
  });

  it('what is chosen in it is a note as any other', async () => {
    await open(of(PAGE));
    await screen.findByTestId('artifact-frame');
    const page = answer();
    page.postMessage({ seen: { corner: { x: 0, y: 0 }, boxes: {}, picked: { turn: 3, place: { kind: 'words', quote: 'Book now', nth: 2, section: 'Prices' }, boxes: [{ x: 1, y: 1, w: 50, h: 12 }], hasRoom: true } } });
    fireEvent.click(await screen.findByTestId('note-on-words'));
    write('Say what it costs');
    expect(await sendBack()).toContain('1. In “Prices”, on “Book now” (2nd time it is said): Say what it costs');
    page.close();
  });

  it('one that never answers can still be read, and have a note on the whole of it', async () => {
    await open(of(PAGE));
    await screen.findByTestId('artifact-frame');
    fireEvent.click(screen.getByTestId('add-note'));
    fireEvent.keyDown(screen.getByTestId('note-place'), { key: 'ArrowDown' });
    write('It is blank');
    expect(await sendBack()).toContain('1. On the whole document: It is blank');
  });

  it('cannot save a note half written by saying that another was pressed', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [comment('Notes on `prices.html`, version 1:\n1. On “Book now”: Nice')] }) as never);
    await open(of(PAGE, null));
    await screen.findByTestId('artifact-frame');
    const page = answer();
    fireEvent.click(screen.getByTestId('notes-toggle'));
    await waitFor(() => expect(listed()).toHaveLength(1));
    fireEvent.click(screen.getByTestId('add-note'));
    fireEvent.change(field(), { target: { value: 'Half wri' } });
    page.postMessage({ press: 'c1-0-0' });
    await settle();
    expect(field()).toHaveValue('Half wri');
    expect(api.createComment).not.toHaveBeenCalled();
    fireEvent.keyDown(field(), { key: 'Escape' });
    page.postMessage({ press: 'c1-0-0' });
    await waitFor(() => expect(screen.getByText('Nice').closest('button')).toHaveAttribute('aria-current', 'true'));
    page.close();
  });

  it('cannot put a button under the pointer that saves one half written', async () => {
    vi.mocked(api.getTaskForPanel).mockResolvedValue(fresh({ comments: [comment('Notes on `prices.html`, version 1:\n1. On “Book now”: Nice')] }) as never);
    await open(of(PAGE, null));
    await screen.findByTestId('artifact-frame');
    const page = answer();
    fireEvent.click(screen.getByTestId('notes-toggle'));
    await waitFor(() => expect(listed()).toHaveLength(1));
    fireEvent.click(screen.getByTestId('add-note'));
    fireEvent.change(field(), { target: { value: 'Half wri' } });
    const box = { x: 1, y: 1, w: 50, h: 12 };
    page.postMessage({ seen: { corner: { x: 0, y: 0 }, boxes: { 'c1-0-0': [box] }, picked: { turn: 3, place: { kind: 'words', quote: 'Book now', nth: 1 }, boxes: [box], hasRoom: true } } });
    fireEvent.click(await screen.findByTestId('place-mark'));
    expect(screen.queryByTestId('note-on-words')).toBeNull();
    expect(field()).toHaveValue('Half wri');
    expect(api.createComment).not.toHaveBeenCalled();
    page.close();
  });

  it('one that leaves before it has loaded is covered too: its reader went with it', async () => {
    await open(of(PAGE));
    await screen.findByTestId('artifact-frame');
    answer().close();
    expect(await screen.findByRole('alert')).toHaveTextContent('The document went to another page.');
  });

  it('one that takes its frame somewhere else is covered, and opens again', async () => {
    await open(of(PAGE));
    const frame = await screen.findByTestId('artifact-frame');
    fireEvent.load(frame);
    fireEvent.load(frame);
    expect(screen.getByRole('alert')).toHaveTextContent('The document went to another page.');
    press('Open the document again');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('artifact-frame')).not.toBe(frame);
  });
});
