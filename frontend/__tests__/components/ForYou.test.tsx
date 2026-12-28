/**
 * «For you»: what waits for whoever is signed in, one at a time.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ForYouButton } from '../../src/components/layout/ForYouButton';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { useForYou } from '../../src/stores/useForYou';
import { keepNote } from '../../src/stores/useReviewNotes';
import { useWaitingStore } from '../../src/stores/useWaitingStore';
import type { Role, WaitAgent, WaitingIssue } from '../../src/types';
import * as api from '../../src/api/client';

vi.mock('../../src/api/client', () => ({
  answerWait: vi.fn(), getWaiting: vi.fn(), getTaskForPanel: vi.fn(), listArtifacts: vi.fn(), artifactContentUrl: () => '', getSpaces: vi.fn(), getBoard: vi.fn(),
}));

const OSCAR = { id: 'oscar', name: 'Oscar', agent: null };
const agent = (harness: string, name: string): WaitAgent => ({ harness, harnessLabel: name, label: null, name }) as WaitAgent;
const TALOS = { id: 'talos', name: 'Talos', agent: agent('codync', 'Codync') };
const since = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const BASE = { spaceId: 's1', spaceName: 'General', member: OSCAR, from: TALOS };
const CASE: WaitingIssue = { ...BASE, id: 't1', key: 'GEN-25', title: 'A case for the board', kind: 'question', questionId: 'q1', text: 'Which case do we print?\n\nThen it needs three measures.', since: since(240), options: ['Dome', 'Rugged'] };
const PORT: WaitingIssue = { ...BASE, id: 't2', key: 'GEN-33', title: 'Sound', kind: 'question', questionId: 'q2', text: 'Which port?', since: since(200) };
const PLAN: WaitingIssue = { ...BASE, id: 't3', key: 'PB-49', title: 'Upload folders', spaceId: 's2', spaceName: 'Prism', kind: 'review', text: 'Plan in plan.md', since: since(14) };
const LATE: WaitingIssue = { ...BASE, id: 't4', key: 'GEN-1', title: 'Old one', kind: 'returned', member: { ...OSCAR, agent: { ...agent('hermes', 'Hermes'), turn: 'late' } }, text: 'No rollback', since: since(900) };
const FILE = { id: 'a1', name: 'plan.md', mime: 'text/markdown', version: 1, createdBy: 'Talos', createdAt: since(20) };

const signIn = (role: Role = 'member') => useAuthStore.setState({ status: { needsSetup: false, user: { ...OSCAR, email: '', role, active: true } } } as never);
const list = (...issues: WaitingIssue[]) => ({ issues, total: issues.length });
/** What the server has from now on. */
const serverHas = (...waiting: WaitingIssue[]) => vi.mocked(api.getWaiting).mockResolvedValue({ total: waiting.length, waiting });
const arrives = (...issues: WaitingIssue[]) => act(() => useWaitingStore.setState(list(...issues)));
const bell = () => screen.getByTestId('for-you-button');
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const place = () => screen.getByTestId('for-you-place').textContent;
const card = () => screen.getByTestId('for-you-card');
const opensWith = async (...issues: WaitingIssue[]) => {
  useWaitingStore.setState(list(...issues));
  render(<ForYouButton />);
  await act(async () => { fireEvent.click(bell()); });
};

const setActiveSpace = vi.fn();
const showToast = vi.fn();
const real = useAppStore.getState();

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  // As another tab that kept nothing.
  window.dispatchEvent(new StorageEvent('storage', { key: 'prism-answer-drafts' }));
  vi.mocked(api.answerWait).mockResolvedValue({} as never);
  vi.mocked(api.getTaskForPanel).mockResolvedValue({ data: { id: 't3', prUrl: null }, etag: null } as never);
  vi.mocked(api.listArtifacts).mockResolvedValue({ data: { artifacts: [FILE] }, etag: null } as never);
  serverHas();
  useForYou.setState({ isOpen: false, current: null, settled: [], later: [], seen: [], isSending: false, failure: null, said: null });
  useWaitingStore.setState({ issues: [], total: 0 });
  useAppStore.setState({ ...real, setActiveSpace, showToast, loadBoard: vi.fn().mockResolvedValue(undefined), refreshDetail: vi.fn(), detailTask: null, artifactPage: null } as never);
  signIn();
});

describe('the bell', () => {
  it('says how many wait, in few digits, and none when there are none', () => {
    useWaitingStore.setState({ issues: [CASE], total: 140 });
    render(<ForYouButton />);
    expect(bell()).toHaveAccessibleName('For you · 140');
    expect(screen.getByTestId('for-you-badge')).toHaveTextContent('99+');
    arrives();
    expect(bell()).toHaveAccessibleName('For you');
    expect(screen.queryByTestId('for-you-badge')).toBeNull();
  });

  it('opens a dialog that says so when nothing waits, and gets the focus back', async () => {
    await opensWith();
    expect(screen.getByRole('dialog', { name: 'For you' })).toHaveTextContent('Nothing waits for you');
    press('Done');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(bell()).toHaveFocus());
  });
});

describe('one at a time', () => {
  it('shows who asks, of which issue, since when, and all it asks', async () => {
    await opensWith(CASE, PORT, PLAN);
    for (const text of ['Codync · Talos asks', '4h ago', 'GEN-25 · General', 'A case for the board', 'Which case do we print?', 'Then it needs three measures.']) expect(card()).toHaveTextContent(text);
    expect(screen.getAllByTestId('for-you-card')).toHaveLength(1);
    expect(place()).toBe('1 of 3');
    await waitFor(() => expect(card()).toHaveFocus());
  });

  it('one press on a proposed answer sends it, and the next one comes, with what was sent said', async () => {
    serverHas(PORT);
    await opensWith(CASE, PORT);
    press('Rugged');
    await waitFor(() => expect(card()).toHaveTextContent('Which port?'));
    expect(vi.mocked(api.answerWait).mock.calls).toEqual([['s1', 't1', { text: 'Rugged', questionId: 'q1' }]]);
    expect(place()).toBe('2 of 2');
    expect(screen.getByRole('dialog')).toHaveTextContent('GEN-25 · Answer sent to Codync · Talos');
  });

  it('when none will do, another answer is written; Escape only leaves the field', async () => {
    await opensWith(CASE);
    press('Write another answer…');
    const field = screen.getByRole('textbox', { name: 'Your answer' });
    expect(field).toHaveFocus();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    press('Write another answer…');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'The thin one' } });
    press('Cancel');
    press('Write another answer…');
    expect(screen.getByRole('textbox')).toHaveFocus();
    press('Answer');
    await waitFor(() => expect(screen.getByTestId('for-you-end')).toHaveTextContent('That’s all for now'));
    expect(screen.getByTestId('for-you-end')).toHaveTextContent('You settled one.');
    expect(api.answerWait).toHaveBeenCalledWith('s1', 't1', { text: 'The thin one', questionId: 'q1' });
  });

  it('one left for later can be gone back to at once, and at the end', async () => {
    await opensWith(CASE, PORT);
    press('Later');
    expect(card()).toHaveTextContent('Which port?');
    expect(place()).toBe('2 of 2');
    press('Back to GEN-25, left for later');
    expect(card()).toHaveTextContent('Which case');
    expect(place()).toBe('1 of 2');
    press('Later');
    press('Later');
    expect(screen.getByTestId('for-you-end')).toHaveTextContent('You left 2 for later.');
    press('Go back to them');
    expect(card()).toHaveTextContent('Which case');
    expect(api.answerWait).not.toHaveBeenCalled();
  });

  it('the questions of one issue go together, and it says how many there are', async () => {
    const other = { ...CASE, questionId: 'q9', text: 'Which screws?', options: undefined, since: since(5) };
    serverHas(PORT, other);
    await opensWith(CASE, PORT, other);
    expect(card()).toHaveTextContent('One of 2 questions about this issue.');
    press('Dome');
    await waitFor(() => expect(card()).toHaveTextContent('Which screws?'));
  });

  it('what takes an answer goes before what only tells something, which opens its issue', async () => {
    await opensWith(LATE, PORT);
    expect(card()).toHaveTextContent('Which port?');
    press('Later');
    expect(card()).toHaveTextContent('Hermes has not picked it up');
    press('Open the issue');
    expect(setActiveSpace).toHaveBeenCalledWith('s1');
    expect(useAppStore.getState().detailTask).toMatchObject({ id: 't4', key: 'GEN-1' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    act(() => useAppStore.setState({ detailTask: null }));
    expect(card()).toHaveTextContent('Hermes has not picked it up');
  });

  it('says how many more there are than it can show', async () => {
    useWaitingStore.setState({ issues: [PORT], total: 140 });
    render(<ForYouButton />);
    fireEvent.click(bell());
    expect(place()).toBe('1 of 140');
    press('Later');
    expect(screen.getByTestId('for-you-end')).toHaveTextContent('You left one for later. 139 more wait behind those');
  });

  it('says when the agent it is for has no token left', async () => {
    await opensWith({ ...LATE, member: { ...LATE.member!, agent: { ...LATE.member!.agent!, turn: 'gone' } } });
    expect(card()).toHaveTextContent('Hermes has no agent token left');
  });

  it('a question already answered in the chat closes with one press', async () => {
    await opensWith(PORT);
    press('Already answered in chat');
    await waitFor(() => expect(screen.getByTestId('for-you-end')).toBeInTheDocument());
    expect(api.answerWait).toHaveBeenCalledWith('s1', 't2', { text: 'Already answered in your chat. If you do not have the answer there, ask again.', questionId: 'q2' });
  });

  it('whoever cannot write is offered no answer', async () => {
    signIn('viewer');
    await opensWith({ ...CASE, member: null });
    expect(screen.queryByRole('button', { name: /Dome|Already|Write/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Open the issue' })).toBeInTheDocument();
  });

  it('the second tap of a double one does not answer the next', async () => {
    serverHas({ ...PORT, options: ['8901'] });
    await opensWith(CASE, { ...PORT, options: ['8901'] });
    press('Dome');
    await waitFor(() => expect(card()).toHaveTextContent('Which port?'));
    fireEvent.click(screen.getByRole('button', { name: '8901' }), { detail: 2 });
    expect(api.answerWait).toHaveBeenCalledTimes(1);
  });
});

describe('while others work', () => {
  it('one settled by someone else says so and goes on; what arrives does not move what is being read', async () => {
    await opensWith(PORT, PLAN);
    arrives({ ...CASE, since: since(999) }, PORT, PLAN);
    expect(card()).toHaveTextContent('Which port?');
    arrives(PLAN);
    expect(card()).toHaveTextContent('Plan in plan.md');
    expect(screen.getByRole('dialog')).toHaveTextContent('GEN-33 no longer waits for you');
  });

  it('one left for later that is settled is no longer one to go back to', async () => {
    await opensWith(CASE, PORT);
    press('Later');
    arrives(PORT);
    expect(screen.queryByRole('button', { name: /^Back to/ })).toBeNull();
    expect(place()).toBe('1 of 1');
  });

  it('an older list that arrives after a newer one changes nothing', async () => {
    await opensWith(PORT);
    const answers: Array<(list: { total: number; waiting: WaitingIssue[] }) => void> = [];
    vi.mocked(api.getWaiting).mockImplementation(() => new Promise((done) => { answers.push(done); }));
    const { refresh } = useWaitingStore.getState();
    const both = [refresh(), refresh()];
    await act(async () => {
      answers[1]({ total: 2, waiting: [PORT, PLAN] });
      answers[0]({ total: 1, waiting: [PLAN] });
      await Promise.all(both);
    });
    expect(card()).toHaveTextContent('Which port?');
    expect(place()).toBe('1 of 2');
  });

  it('what was said of the one before goes when this one, half written, is settled', async () => {
    const other = { ...CASE, questionId: 'q9', text: 'Which screws?', options: undefined, since: since(5) };
    serverHas(other, PLAN);
    await opensWith(CASE, other, PLAN);
    press('Dome');
    await waitFor(() => expect(card()).toHaveTextContent('Which screws?'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'M2' } });
    arrives(PLAN);
    expect(screen.getByTestId('for-you-gone')).toHaveTextContent('This was not sent');
    expect(screen.getByRole('dialog')).not.toHaveTextContent('Answer sent');
  });

  it('an answer that takes long says so, and which one it was', async () => {
    let done: () => void = () => {};
    vi.mocked(api.answerWait).mockImplementation(() => new Promise((yes) => { done = () => yes({} as never); }));
    serverHas(PORT);
    await opensWith(CASE, PORT);
    press('Rugged');
    expect(place()).toBe('1 of 2');
    await waitFor(() => expect(place()).toBe('Sending…'));
    expect(screen.getByRole('button', { name: 'Rugged' })).not.toHaveClass('disabled:opacity-50');
    expect(screen.getByRole('button', { name: 'Dome' })).toHaveClass('disabled:opacity-50');
    await act(async () => done());
    await waitFor(() => expect(place()).toBe('2 of 2'));
  });

  it('while an answer is on its way there is no other, and if it fails with the dialog closed, a toast says so', async () => {
    let fail: (err: Error) => void = () => {};
    vi.mocked(api.answerWait).mockImplementation(() => new Promise((_, no) => { fail = no; }));
    serverHas(CASE);
    await opensWith(CASE);
    press('Rugged');
    press('Close');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(bell());
    expect(screen.getByRole('button', { name: 'Dome' })).toBeDisabled();
    press('Close');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => fail(new Error('Prism could not be reached.')));
    expect(showToast).toHaveBeenCalledWith('GEN-25: your answer was not sent. Prism could not be reached.', 'error');
    expect(api.answerWait).toHaveBeenCalledTimes(1);
    fireEvent.click(bell());
    expect(screen.getByRole('button', { name: 'Dome' })).toBeEnabled();
    expect(screen.getByRole('alert')).toHaveTextContent('It was not sent.');
  });

  it('what another tab keeps is not lost, and what no longer waits is not kept', async () => {
    await opensWith(PORT, PLAN);
    localStorage.setItem('prism-answer-drafts', '{"oscar/other":"Of another tab"}');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Try 8901' } });
    expect(Object.values(JSON.parse(localStorage.getItem('prism-answer-drafts')!))).toEqual(['Of another tab', 'Try 8901']);
    press('Close');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    arrives(PLAN);
    expect(localStorage.getItem('prism-answer-drafts')).toBe('{}');
  });

  it('with something written, it stays until they go on', async () => {
    await opensWith(PORT, PLAN);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Try 8901' } });
    arrives(PLAN);
    const gone = screen.getByTestId('for-you-gone');
    for (const text of ['GEN-33 no longer waits for you', 'This was not sent', 'Try 8901']) expect(gone).toHaveTextContent(text);
    press('Go on');
    expect(card()).toHaveTextContent('Plan in plan.md');
    expect(localStorage.getItem('prism-answer-drafts')).toBe('{}');
  });

  it('without network it says so, and what was written stays, also after closing', async () => {
    vi.mocked(api.answerWait).mockRejectedValue(new Error('Prism could not be reached.'));
    vi.mocked(api.getWaiting).mockRejectedValue(new Error('Prism could not be reached.'));
    await opensWith(PORT);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Try 8901' } });
    press('Answer');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('It was not sent. Prism could not be reached. What you wrote is still here.'));
    expect(screen.getByRole('textbox')).toHaveValue('Try 8901');
    expect(screen.getByRole('button', { name: 'Answer' })).toBeEnabled();
    press('Close');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(bell());
    expect(screen.getByRole('textbox')).toHaveValue('Try 8901');
  });

  it('an answer that arrived too late says that it no longer waits', async () => {
    vi.mocked(api.answerWait).mockRejectedValue(new Error('It waits for nothing'));
    serverHas(PLAN);
    await opensWith(CASE, PLAN);
    press('Dome');
    await waitFor(() => expect(card()).toHaveTextContent('Plan in plan.md'));
    expect(screen.getByRole('dialog')).toHaveTextContent('GEN-25 no longer waits for you');
  });
});

describe('a review', () => {
  it('not opened, asks before it is approved, and Cancel is first', async () => {
    await opensWith(PLAN);
    await screen.findByText('plan.md');
    press('Approve');
    const asked = screen.getByRole('group', { name: 'Approve?' });
    expect(asked).toHaveTextContent('You have not opened the result. Approving finishes the issue.');
    expect(within(asked).getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancel', 'Approve anyway']);
    expect(within(asked).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.keyDown(within(asked).getByRole('button', { name: 'Cancel' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Approve?' })).toBeNull();
    expect(card()).toHaveTextContent('Plan in plan.md');
    press('Approve');
    expect(api.answerWait).not.toHaveBeenCalled();
    press('Approve anyway');
    await waitFor(() => expect(api.answerWait).toHaveBeenCalledWith('s2', 't3', { approved: true }));
  });

  it('opens its result, comes back to it, and then one press approves it', async () => {
    await opensWith(PLAN);
    fireEvent.click(await screen.findByTestId('artifact-card'));
    expect(setActiveSpace).toHaveBeenCalledWith('s2');
    expect(useAppStore.getState().artifactPage).toEqual({ id: 'a1', origin: { kind: 'for-you', taskId: 't3' } });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => useAppStore.getState().closeArtifact());
    expect(card()).toHaveTextContent('Plan in plan.md');
    press('Approve');
    await waitFor(() => expect(api.answerWait).toHaveBeenCalledWith('s2', 't3', { approved: true }));
    expect(screen.getByRole('dialog')).toHaveTextContent('PB-49 · Approved');
  });

  it('goes back with what has to change, which is kept until it is sent', async () => {
    await opensWith(PLAN);
    press('Send back…');
    fireEvent.change(screen.getByRole('textbox', { name: 'What has to change' }), { target: { value: 'Add the rollback' } });
    press('Close');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => { fireEvent.click(bell()); });
    expect(screen.getByRole('textbox', { name: 'What has to change' })).toHaveValue('Add the rollback');
    press('Send back');
    await waitFor(() => expect(api.answerWait).toHaveBeenCalledWith('s2', 't3', { approved: false, text: 'Add the rollback' }));
  });

  it('with no result says so, and with a pull request offers it', async () => {
    vi.mocked(api.listArtifacts).mockResolvedValue({ data: { artifacts: [] }, etag: null } as never);
    await opensWith(PLAN);
    press('Approve');
    expect(screen.getByRole('group', { name: 'Approve?' })).toHaveTextContent('It has no result to open');
    press('Cancel');
    vi.mocked(api.getTaskForPanel).mockResolvedValue({ data: { id: 't5', prUrl: 'https://github.com/a/b/pull/3' }, etag: null } as never);
    arrives({ ...PLAN, id: 't5', key: 'PB-50' });
    const link = await screen.findByTestId('for-you-pr');
    expect(link).toHaveAttribute('href', 'https://github.com/a/b/pull/3');
    fireEvent.click(link);
    press('Approve');
    await waitFor(() => expect(api.answerWait).toHaveBeenCalledWith('s2', 't5', { approved: true }));
  });

  it('says whose work it is when it is yours, and that approving deletes the notes not sent', async () => {
    keepNote('t3', { id: 'n', artifactId: 'a', name: 'clip.mp4', version: 1, second: 7, text: 'Too fast' });
    await opensWith({ ...PLAN, from: OSCAR });
    expect(card()).toHaveTextContent('This is your own work');
    expect(screen.getByTestId('notes-to-send')).toHaveTextContent('Too fast');
    press('Approve');
    expect(screen.getByRole('group', { name: 'Approve?' })).toHaveTextContent(/You have not opened the result\..*Your 1 note is not sent, and approving deletes it\./);
  });

  it('handed in again while it is on screen, it is another one', async () => {
    await opensWith(PLAN);
    press('Approve');
    arrives({ ...PLAN, text: 'Plan, with the rollback', since: since(0) });
    expect(screen.queryByRole('group', { name: 'Approve?' })).toBeNull();
    expect(card()).toHaveTextContent('Plan, with the rollback');
    expect(screen.getByRole('dialog')).toHaveTextContent('PB-49 has changed: this is what waits now');
    expect(screen.getByRole('dialog')).not.toHaveTextContent('no longer waits');
  });
});
