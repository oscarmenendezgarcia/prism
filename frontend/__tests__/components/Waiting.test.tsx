/**
 * What waits for someone: the note of a card, the answer in the detail, and the notifications of the header.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { WaitNote } from '../../src/components/board/WaitNote';
import { WaitPanel } from '../../src/components/board/WaitPanel';
import { ReviewerSelect } from '../../src/components/board/ReviewerSelect';
import { Notifications } from '../../src/components/layout/Notifications';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { keepNote } from '../../src/stores/useReviewNotes';
import { useWaitingStore } from '../../src/stores/useWaitingStore';
import { daysIdle } from '../../src/utils/issues';
import type { IssueWait, Role, Task, WaitAgent } from '../../src/types';
import * as api from '../../src/api/client';

vi.mock('../../src/api/client', () => ({ answerWait: vi.fn(), askReview: vi.fn(), getWaiting: vi.fn(), releaseClaim: vi.fn() }));

const OSCAR = { id: 'oscar', name: 'Oscar', agent: null };
const IRIS = { id: 'iris', name: 'Iris', agent: null };
const HEFESTO = { id: 'hefesto', name: 'Hefesto', agent: null };
const REVIEW: IssueWait = { kind: 'review', member: OSCAR, from: IRIS, text: 'Plan in plan.md', since: new Date().toISOString() };
const HERMES: WaitAgent = { harness: 'hermes', harnessLabel: 'Hermes', label: null, name: 'Hermes' };
/** Sent back by Hefesto to the Hermes of whoever is looking. */
const sentBack = (turn: WaitAgent['turn']): IssueWait => ({ ...REVIEW, kind: 'returned', member: { ...OSCAR, agent: { ...HERMES, turn } }, from: HEFESTO, text: 'No rollback' });
const signIn = (who: { id: string; name: string }, role: Role = 'member') =>
  useAuthStore.setState({ status: { needsSetup: false, user: { ...who, email: '', role, active: true } } } as never);

const onChanged = vi.fn();
const showToast = vi.fn();
const panel = (wait: IssueWait) => render(<WaitPanel wait={wait} spaceId="s1" taskId="t1" onChanged={onChanged} />);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.answerWait).mockResolvedValue({} as never);
  vi.mocked(api.askReview).mockResolvedValue({} as never);
  vi.mocked(api.getWaiting).mockResolvedValue({ total: 0, waiting: [] });
  useWaitingStore.setState({ issues: [], total: 0 });
  useAppStore.setState({ showToast } as never);
  signIn(OSCAR);
});

describe('WaitNote', () => {
  it('says whom it waits for: amber for you, plain for anyone else', () => {
    const { rerender } = render(<WaitNote wait={REVIEW} />);
    expect(screen.getByTestId('wait-note')).toHaveTextContent('Waiting for your review: Plan in plan.md');
    expect(screen.getByTestId('wait-note')).toHaveAttribute('data-yours');
    rerender(<WaitNote wait={{ ...REVIEW, member: HEFESTO }} />);
    expect(screen.getByTestId('wait-note')).toHaveTextContent('Waiting for Hefesto to review: Plan in plan.md');
    expect(screen.getByTestId('wait-note')).not.toHaveAttribute('data-yours');
    rerender(<WaitNote wait={{ ...REVIEW, kind: 'returned', member: IRIS, from: HEFESTO, text: 'No rollback' }} />);
    expect(screen.getByTestId('wait-note')).toHaveTextContent('Hefesto sent it back: No rollback');
  });

  const HOUR = 60 * 60_000;
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

  it.each([
    [30_000, 'Waiting for your review: Plan in plan.md'],
    [5 * 60_000, 'Waiting for your review · 5 min: Plan in plan.md'],
    [23 * HOUR, 'Waiting for your review · 23 h: Plan in plan.md'],
    [24 * HOUR, 'Waiting for your review · 1 day: Plan in plan.md'],
    [200 * HOUR, 'Waiting for your review · 8 days: Plan in plan.md'],
  ])('says for how long: %i ms', (waited, text) => {
    render(<WaitNote wait={{ ...REVIEW, since: ago(waited) }} />);
    expect(screen.getByTestId('wait-note').querySelector('p')!.textContent!.replace(/^schedule/, '')).toBe(text);
  });

  it('stands out after a day, only for whoever it waits for, also with no new data', () => {
    vi.useFakeTimers();
    const { rerender } = render(<WaitNote wait={{ ...REVIEW, since: ago(24 * HOUR - 30_000) }} />);
    expect(screen.getByTestId('wait-note')).not.toHaveAttribute('data-late');
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByTestId('wait-note')).toHaveAttribute('data-late');
    rerender(<WaitNote wait={{ ...REVIEW, member: HEFESTO, since: ago(48 * HOUR) }} />);
    expect(screen.getByTestId('wait-note')).toHaveTextContent('Waiting for Hefesto to review · 2 days');
    expect(screen.getByTestId('wait-note')).not.toHaveAttribute('data-late');
    vi.useRealTimers();
  });

  it('counts from the question whoever is looking is told about', () => {
    const asked = (id: string, member: typeof OSCAR, since: string) => ({ id, member, text: `${id}?`, since });
    render(<WaitNote wait={{ ...REVIEW, kind: 'question', member: HEFESTO, since: ago(72 * HOUR), questions: [asked('Size', HEFESTO, ago(72 * HOUR)), asked('Colour', OSCAR, ago(2 * HOUR))] }} />);
    expect(screen.getByTestId('wait-note')).toHaveTextContent('Waiting for you · 2 h: Colour?');
  });

  it('is amber for the member of an agent only once the agent did not take its turn', () => {
    const { rerender } = render(<WaitNote wait={sentBack('expected')} />);
    expect(screen.getByTestId('wait-note')).not.toHaveAttribute('data-yours');
    for (const turn of ['late', 'gone'] as const) {
      rerender(<WaitNote wait={sentBack(turn)} />);
      expect(screen.getByTestId('wait-note')).toHaveAttribute('data-yours');
    }
  });

  it('says You for what whoever is looking did, and names the agent that did it for someone', () => {
    const { rerender } = render(<WaitNote wait={{ ...sentBack('expected'), from: OSCAR }} />);
    expect(screen.getByTestId('wait-note')).toHaveTextContent('You sent it back: No rollback');
    rerender(<WaitNote wait={{ ...sentBack('expected'), kind: 'answered', from: { ...HEFESTO, agent: HERMES } }} />);
    expect(screen.getByTestId('wait-note')).toHaveTextContent('Hermes · Hefesto answered: No rollback');
  });

  it('a wait for a process says so in grey, to everyone', () => {
    render(<WaitNote wait={{ ...REVIEW, kind: 'process', member: null, text: 'The tests to finish' }} />);
    expect(screen.getByTestId('wait-note')).toHaveTextContent(/^Waiting: The tests to finish$/);
    expect(screen.getByTestId('wait-note')).not.toHaveAttribute('data-yours');
  });

  it('what waits for someone by name is not idle; what waits for a process is', () => {
    const task = { type: 'chore', category: 'in-progress', lastActivityAt: '2026-01-01T00:00:00Z' } as Task;
    expect(daysIdle(task)).toBeGreaterThan(3);
    expect(daysIdle({ ...task, waitingFor: REVIEW })).toBe(0);
    expect(daysIdle({ ...task, waitingFor: { ...REVIEW, kind: 'process', member: null } })).toBeGreaterThan(3);
  });
});

describe('WaitPanel', () => {
  it('approves with one press', async () => {
    panel(REVIEW);
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('Done by Iris');
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.answerWait).toHaveBeenCalledWith('s1', 't1', { approved: true });
  });

  it('sends back only with what has to change, and Escape only closes that', async () => {
    panel(REVIEW);
    fireEvent.click(screen.getByRole('button', { name: 'Send back…' }));
    const field = screen.getByLabelText('What has to change');
    expect(field).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Send back' })).toBeDisabled();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.queryByLabelText('What has to change')).toBeNull();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send back…' })).toHaveFocus());

    fireEvent.click(screen.getByRole('button', { name: 'Send back…' }));
    fireEvent.change(screen.getByLabelText('What has to change'), { target: { value: ' No rollback ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send back' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.answerWait).toHaveBeenCalledWith('s1', 't1', { approved: false, text: 'No rollback' });
  });

  it('answers a question', async () => {
    panel({ ...REVIEW, kind: 'question', member: null, text: 'Which port?' });
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: '8901' } });
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.answerWait).toHaveBeenCalledWith('s1', 't1', { approved: undefined, text: '8901' });
  });

  /** Two for whoever is looking, one of them already answered, and one for Hefesto. */
  const ASKED = (id: string, member: IssueWait['member'], text: string, answer: string | null = null) => ({ id, member, text, since: REVIEW.since, answer: answer ? { text: answer, by: 'Oscar' } : null });
  const SEVERAL: IssueWait = { ...REVIEW, kind: 'question', member: HEFESTO, text: 'Size?', questionId: 'q1', questions: [ASKED('q0', OSCAR, 'Old?', 'Yes'), ASKED('q1', HEFESTO, 'Size?'), ASKED('q2', OSCAR, 'Colour?'), ASKED('q3', null, 'Paper?')] };

  it('each of several questions has its own place to answer, for whom it is; the others keep what was written', async () => {
    const { rerender } = panel(SEVERAL);
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('2 questions wait for you');
    const asked = () => screen.getAllByTestId('to-answer');
    expect(asked().map((one) => one.textContent?.replace('just now', ''))).toEqual(['For youColour?Your answerAnswer', 'For youPaper?Your answerAnswer', 'For HefestoSize?']);
    expect(within(asked()[0]).getByLabelText('Your answer')).toHaveAccessibleDescription('Colour?');

    fireEvent.change(within(asked()[1]).getByLabelText('Your answer'), { target: { value: 'Recyc' } });
    fireEvent.change(within(asked()[0]).getByLabelText('Your answer'), { target: { value: 'Blue' } });
    fireEvent.click(within(asked()[0]).getByRole('button', { name: 'Answer' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(vi.mocked(api.answerWait).mock.calls).toEqual([['s1', 't1', { text: 'Blue', questionId: 'q2' }]]);
    expect(screen.getByTestId('wait-panel')).toHaveFocus();
    rerender(<WaitPanel wait={{ ...SEVERAL, questions: SEVERAL.questions!.filter((q) => q.id !== 'q2') }} spaceId="s1" taskId="t1" onChanged={onChanged} />);
    expect(screen.getByLabelText('Your answer')).toHaveValue('Recyc');
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('Waiting for you');
  });

  it('several answers are shown each with what was asked', () => {
    panel({ ...REVIEW, kind: 'answered', from: OSCAR, text: 'Blue', question: 'Colour?', questions: [ASKED('q1', OSCAR, 'Size?', 'A4'), ASKED('q2', OSCAR, 'Colour?', 'Blue')] });
    expect(screen.getByTestId('wait-panel')).toHaveTextContent(/All 2 questions are answered.*Size\?.*A4.*Colour\?.*Blue/);
  });

  it('a card tells whoever looks about theirs, or whom it waits for', () => {
    const { rerender } = render(<WaitNote wait={SEVERAL} />);
    expect(screen.getByTestId('wait-note')).toHaveTextContent('2 questions wait for you: Colour?');
    expect(screen.getByTestId('wait-note')).toHaveAttribute('data-yours');
    rerender(<WaitNote wait={{ ...SEVERAL, questions: [SEVERAL.questions![1]] }} />);
    expect(screen.getByTestId('wait-note')).toHaveTextContent('Waiting for Hefesto: Size?');
    expect(screen.getByTestId('wait-note')).not.toHaveAttribute('data-yours');
  });

  it('what was written to send work back is there after cancelling', () => {
    panel(REVIEW);
    fireEvent.click(screen.getByRole('button', { name: 'Send back…' }));
    fireEvent.change(screen.getByLabelText('What has to change'), { target: { value: 'No roll' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send back…' }));
    expect(screen.getByLabelText('What has to change')).toHaveValue('No roll');
  });

  it('any person who can write may answer what waits for a process', () => {
    const wait: IssueWait = { ...REVIEW, kind: 'process', member: null, text: 'The tests to finish' };
    const { unmount } = panel(wait);
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('Waiting');
    expect(screen.getByLabelText('Your answer')).toBeInTheDocument();
    unmount();
    signIn(OSCAR, 'viewer');
    panel(wait);
    expect(screen.queryByLabelText('Your answer')).toBeNull();
  });

  it('keeps what was written when it fails', async () => {
    vi.mocked(api.answerWait).mockRejectedValue(new Error('It moved on'));
    panel({ ...REVIEW, kind: 'question' });
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: '8901' } });
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('It moved on', 'error'));
    expect(screen.getByLabelText('Your answer')).toHaveValue('8901');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('offers no answer to others, except an admin, who is told for whom', () => {
    const wait = { ...REVIEW, member: HEFESTO };
    const { unmount } = panel(wait);
    expect(screen.queryByRole('button')).toBeNull();
    unmount();
    signIn(OSCAR, 'admin');
    panel(wait);
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('You can answer for Hefesto');
  });

  it('says so before you approve your own work, and offers nothing once it is answered', () => {
    const { unmount } = panel({ ...REVIEW, from: OSCAR });
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('This is your own work');
    unmount();
    panel({ ...REVIEW, kind: 'answered', from: HEFESTO, text: '8901' });
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('Hefesto answered');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('an answer comes with what was asked', () => {
    panel({ ...REVIEW, kind: 'answered', from: HEFESTO, text: '8901', question: '**Which** port?' });
    expect(screen.getByTestId('wait-panel')).toHaveTextContent(/Hefesto answered.*Which port\?.*8901/);
    expect(screen.getByRole('blockquote')).toHaveTextContent('Which port?');
  });

  it('names the agent whose work it is, also when it is one of yours', async () => {
    panel({ ...REVIEW, from: { ...OSCAR, agent: HERMES } });
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('Done by Hermes · Oscar');
    fireEvent.click(screen.getByRole('button', { name: 'Send back…' }));
    fireEvent.change(screen.getByLabelText('What has to change'), { target: { value: 'No' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send back' }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('Sent back to Hermes · Oscar', 'success'));
  });

  it('frees for others what was sent back to an agent, for who can write', async () => {
    vi.mocked(api.releaseClaim).mockResolvedValue({} as never);
    const { unmount } = panel(sentBack('late'));
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('Only Hermes · Oscar can take it, until someone releases it.');
    fireEvent.click(screen.getByRole('button', { name: 'Release' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.releaseClaim).toHaveBeenCalledWith('s1', 't1');
    unmount();
    signIn(OSCAR, 'viewer');
    panel(sentBack('late'));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('has nothing to free when the agent is gone, or what was sent back is to a person', () => {
    const { unmount } = panel(sentBack('gone'));
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('Hermes · Oscar has no agent token left: any agent can take it.');
    expect(screen.queryByRole('button')).toBeNull();
    unmount();
    panel({ ...sentBack('late'), member: OSCAR });
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ReviewerSelect', () => {
  const TASK = { id: 't1', title: 'Plan', type: 'chore', category: 'in-progress', createdAt: '', updatedAt: '' } as Task;
  const select = (task: Task) => render(<ReviewerSelect id="r" task={task} spaceId="s1" className="" emptyClassName="" onChanged={onChanged} />);

  it('asks whoever is chosen, among those who can', async () => {
    useAuthStore.setState({ people: [{ ...HEFESTO, role: 'member', active: true }, { id: 'c', name: 'Carlos', role: 'viewer', active: true }, { id: 'z', name: 'Gone', role: 'member', active: false }] } as never);
    select(TASK);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['None', 'Hefesto']);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Hefesto' } });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.askReview).toHaveBeenCalledWith('s1', 't1', 'Hefesto');
  });

  it('is off when the review is of others', () => {
    select({ ...TASK, waitingFor: { ...REVIEW, member: HEFESTO } });
    expect(screen.getByRole('combobox')).toBeDisabled();
  });

  it('is off while an agent holds the issue', () => {
    select({ ...TASK, worker: { state: 'working' } } as Task);
    expect(screen.getByRole('combobox')).toBeDisabled();
  });
});

describe('Notifications', () => {
  const issue = { ...REVIEW, id: 't1', key: 'PB-1', title: 'Night plan', spaceId: 's2', spaceName: 'Infra' };
  const bell = () => screen.getByTestId('notifications-button');

  it('counts what waits, lists it and opens it in its space', async () => {
    const [setActiveSpace, loadBoard, openDetailPanel] = [vi.fn(), vi.fn().mockResolvedValue(undefined), vi.fn()];
    useAppStore.setState({ setActiveSpace, loadBoard, openDetailPanel } as never);
    useWaitingStore.setState({ issues: [issue], total: 3 });
    render(<Notifications />);
    expect(bell()).toHaveAccessibleName('Notifications · 3');
    expect(screen.getByTestId('notifications-badge')).toHaveTextContent(/^3$/);
    fireEvent.click(bell());
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toHaveFocus();
    const row = screen.getByTestId('notification');
    for (const text of ['Iris asks for your review', 'Night plan', 'Plan in plan.md', 'PB-1 · Infra']) expect(row).toHaveTextContent(text);
    expect(screen.getByRole('dialog')).toHaveTextContent('And 2 more.');
    fireEvent.click(row);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(setActiveSpace).toHaveBeenCalledWith('s2');
    await waitFor(() => expect(openDetailPanel).toHaveBeenCalledWith(expect.objectContaining({ id: 't1', key: 'PB-1' })));
  });

  it('says which agent asks, and which of yours did not pick up what is for it', () => {
    const from = { ...IRIS, agent: HERMES };
    useWaitingStore.setState({ issues: [{ ...issue, from }, { ...issue, id: 't2', kind: 'question', from }, { ...issue, ...sentBack('late'), id: 't3' }, { ...issue, ...sentBack('gone'), id: 't4' }, { ...issue, id: 't5', kind: 'question' }], total: 5 });
    render(<Notifications />);
    fireEvent.click(bell());
    const rows = screen.getAllByTestId('notification').map((row) => row.textContent);
    for (const [i, text] of ['Hermes · Iris asks for your review', 'Hermes · Iris asks', 'Hermes has not picked it up', 'Hermes has no agent token left', 'Iris asks'].entries()) expect(rows[i]).toMatch(new RegExp(`^${text}just now`));
  });

  const openWith = (...issues: object[]) => {
    useWaitingStore.setState({ issues: issues as never, total: issues.length });
    render(<Notifications />);
    fireEvent.click(bell());
  };

  it('approves from the list only after asking, and a double tap finds Cancel', async () => {
    openWith({ ...issue, from: { ...IRIS, agent: HERMES } }, { ...issue, id: 't2', key: 'PB-2' });
    fireEvent.click(screen.getByRole('button', { name: 'Approve PB-1' }));
    expect(api.answerWait).not.toHaveBeenCalled();
    const asked = screen.getByRole('group', { name: 'Approve PB-1?' });
    expect(asked).toHaveTextContent('Approve the work of Hermes · Iris? It will be done.');
    expect(within(asked).getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancel', 'Approve']);
    expect(within(asked).getByRole('button', { name: 'Cancel' })).toHaveFocus();

    fireEvent.keyDown(within(asked).getByRole('button', { name: 'Cancel' }), { key: 'Escape' });
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Approve PB-1' })).toHaveFocus());

    vi.mocked(api.getWaiting).mockResolvedValue({ total: 1, waiting: [{ ...issue, id: 't2', key: 'PB-2' }] });
    fireEvent.click(screen.getByRole('button', { name: 'Approve PB-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.getAllByTestId('notification')).toHaveLength(1));
    expect(vi.mocked(api.answerWait).mock.calls).toEqual([['s2', 't1', { approved: true }]]);
    expect(showToast).toHaveBeenCalledWith('PB-1 approved', 'success');
    await waitFor(() => expect(screen.getByTestId('notification')).toHaveFocus());
  });

  it.each([['review', 'Approve', 'Open'], ['question', 'Already answered', 'Answer']])('a %s has, after «%s», a button that says it can be opened', async (kind, first, word) => {
    const openDetailPanel = vi.fn();
    useAppStore.setState({ setActiveSpace: vi.fn(), loadBoard: vi.fn().mockResolvedValue(undefined), openDetailPanel } as never);
    openWith({ ...issue, kind });
    const open = screen.getByRole('button', { name: `${word} PB-1` });
    // Second: a double tap on Approve must not fall on it, nor on what takes its place.
    expect(open.previousElementSibling).toHaveTextContent(first);
    fireEvent.click(open);
    await waitFor(() => expect(openDetailPanel).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' })));
    expect(api.answerWait).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says that approving deletes the notes not sent of its videos, and then they are gone', async () => {
    const note = { id: 'n', artifactId: 'a', name: 'clip.mp4', version: 1, second: 7, text: 'Too fast' };
    keepNote(issue.id, note);
    openWith(issue);
    fireEvent.click(screen.getByRole('button', { name: 'Approve PB-1' }));
    expect(screen.getByText(/Your 1 note is not sent, and approving deletes it\./)).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Approve' })));
    expect(localStorage.getItem('prism-review-notes')).toBe('{}');
  });

  it('says so before you approve your own work', () => {
    openWith({ ...issue, from: OSCAR });
    fireEvent.click(screen.getByRole('button', { name: 'Approve PB-1' }));
    expect(screen.getByRole('group')).toHaveTextContent('Approve your own work?');
  });

  it('a question already answered in the chat is closed with one press, and its agent is told where the answer is', async () => {
    openWith({ ...issue, kind: 'question', member: null, text: 'Which port?' });
    fireEvent.click(screen.getByRole('button', { name: 'Already answered: PB-1' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('Nothing waits for you.'));
    expect(vi.mocked(api.answerWait).mock.calls).toEqual([['s2', 't1', { text: 'Already answered in your chat. If you do not have the answer there, ask again.' }]]);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
  });

  it('work handed in again while it asks is not what was about to be approved', () => {
    openWith(issue);
    fireEvent.click(screen.getByRole('button', { name: 'Approve PB-1' }));
    act(() => useWaitingStore.setState({ issues: [{ ...issue, since: new Date(Date.now() + 1000).toISOString() }] }));
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('two questions of the same issue are two, and each is closed on its own', async () => {
    openWith({ ...issue, kind: 'question', member: OSCAR, text: 'Size?', questionId: 'q1' }, { ...issue, kind: 'question', member: OSCAR, text: 'Colour?', questionId: 'q2' });
    const buttons = screen.getAllByRole('button', { name: 'Already answered: PB-1' });
    expect(buttons[0]).toHaveAccessibleDescription('Size?');
    expect(buttons[1]).toHaveAccessibleDescription('Colour?');
    fireEvent.click(buttons[1]);
    await waitFor(() => expect(api.answerWait).toHaveBeenCalledWith('s2', 't1', expect.objectContaining({ questionId: 'q2' })));
  });

  it('says why when it could not be done, and offers it again', async () => {
    vi.mocked(api.answerWait).mockRejectedValue(new Error('It moved on'));
    vi.mocked(api.getWaiting).mockResolvedValue({ total: 1, waiting: [issue] });
    openWith(issue);
    fireEvent.click(screen.getByRole('button', { name: 'Approve PB-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('It moved on', 'error'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Approve PB-1' })).toBeEnabled());
  });

  it('offers nothing on what an agent has to pick up, nor to who cannot write', () => {
    openWith({ ...issue, ...sentBack('late') });
    expect(screen.queryByRole('button', { name: /Approve|Already/ })).toBeNull();
    signIn(OSCAR, 'viewer');
    act(() => useWaitingStore.setState({ issues: [{ ...issue, kind: 'question', member: null }], total: 1 }));
    expect(screen.queryByRole('button', { name: /Already/ })).toBeNull();
  });

  it('has no number when nothing waits, and says so', () => {
    render(<Notifications />);
    expect(bell()).toHaveAccessibleName('Notifications');
    expect(screen.queryByTestId('notifications-badge')).toBeNull();
    fireEvent.click(bell());
    expect(screen.getByRole('dialog')).toHaveTextContent('Nothing waits for you.');
  });

  it('keeps the badge short', () => {
    useWaitingStore.setState({ issues: [issue], total: 140 });
    render(<Notifications />);
    expect(screen.getByTestId('notifications-badge')).toHaveTextContent('99+');
    expect(bell()).toHaveAccessibleName('Notifications · 140');
  });

  it('closes on Escape, back to the bell, on a press outside, and when the keyboard leaves it', () => {
    render(<><Notifications /><button type="button">Account</button></>);
    fireEvent.click(bell());
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(bell()).toHaveFocus();
    fireEvent.click(bell());
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(bell());
    act(() => screen.getByText('Account').focus());
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
