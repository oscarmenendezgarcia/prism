/**
 * What waits for someone: the note of a card, the answer in the detail, and the bell of the header.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { WaitNote } from '../../src/components/board/WaitNote';
import { WaitPanel } from '../../src/components/board/WaitPanel';
import { ReviewerSelect } from '../../src/components/board/ReviewerSelect';
import { Notifications } from '../../src/components/layout/Notifications';
import { UNDO_MS, useAnswers } from '../../src/stores/useAnswers';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { keepNote } from '../../src/stores/useReviewNotes';
import { useWaitingStore } from '../../src/stores/useWaitingStore';
import { daysIdle } from '../../src/utils/issues';
import type { IssueWait, Role, Task, WaitAgent } from '../../src/types';
import * as api from '../../src/api/client';

vi.mock('../../src/api/client', async (original) => ({ ApiError: (await original<typeof api>()).ApiError, answerWait: vi.fn(), askReview: vi.fn(), getWaiting: vi.fn(), listArtifacts: vi.fn(), releaseClaim: vi.fn() }));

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

  it('answers with one of the answers its agent proposes, or with another', async () => {
    panel({ ...REVIEW, kind: 'question', member: null, text: 'Which port?', options: ['8901', '8902'] });
    expect(screen.getByLabelText('Or write another answer')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '8902' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.answerWait).toHaveBeenCalledWith('s1', 't1', { text: '8902' });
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

describe('For you', () => {
  const issue = { ...REVIEW, id: 't1', key: 'PB-1', title: 'Night plan', spaceId: 's2', spaceName: 'Infra' };
  const question = { ...issue, id: 't2', key: 'PB-2', title: 'Port of the server', kind: 'question' as const, text: 'Which port?\n\nThe **old** one is taken.', questionId: 'q1', since: new Date(Date.parse(issue.since) + 1000).toISOString() };
  const bell = () => screen.getByTestId('notifications-button');
  const rows = () => screen.getAllByTestId('notification');
  const isOpen = () => rows().map((row) => row.getAttribute('aria-expanded') === 'true');
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  /** A press of a finger: one right after another is taken for a double tap. */
  const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }), { detail: 1 });
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const listOf = (...issues: object[]) => act(() => useWaitingStore.setState({ issues: issues as never, total: issues.length }));
  const openWith = (...issues: object[]) => {
    useWaitingStore.setState({ issues: issues as never, total: issues.length });
    vi.mocked(api.getWaiting).mockResolvedValue({ total: issues.length, waiting: issues as never });
    render(<Notifications />);
    fireEvent.click(bell());
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'performance'] });
    useAnswers.setState({ given: [], sent: [], failed: {}, drafts: {} });
    vi.mocked(api.listArtifacts).mockResolvedValue({ data: { artifacts: [] }, etag: null } as never);
  });
  afterEach(() => { vi.useRealTimers(); });

  it('counts what waits, and opens only the first', () => {
    useWaitingStore.setState({ issues: [issue, question] as never, total: 4 });
    render(<Notifications />);
    expect(bell()).toHaveAccessibleName('For you · 4');
    expect(screen.getByTestId('notifications-badge')).toHaveTextContent(/^4$/);
    fireEvent.click(bell());
    expect(screen.getByRole('dialog', { name: 'For you' })).toHaveFocus();
    expect(isOpen()).toEqual([true, false]);
    expect(screen.getByTestId('notification-body')).toHaveTextContent(/^Night planPlan in plan\.mdPB-1ApproveSend back…$/);
    expect(rows()[1]).toHaveTextContent(/Irisjust nowWhich port\?$/);
    expect(screen.getByRole('dialog')).toHaveTextContent('And 2 more.');

    fireEvent.click(rows()[1]);
    expect(isOpen()).toEqual([false, true]);
    expect(rows()[0]).toHaveTextContent('To review: Night plan');
    fireEvent.click(rows()[1]);
    expect(isOpen()).toEqual([false, false]);
  });

  it('opens its issue in its space, and what it made', async () => {
    const [setActiveSpace, loadBoard, openDetailPanel, openArtifact] = [vi.fn(), vi.fn().mockResolvedValue(undefined), vi.fn(), vi.fn()];
    useAppStore.setState({ setActiveSpace, loadBoard, openDetailPanel, openArtifact } as never);
    vi.mocked(api.listArtifacts).mockResolvedValue({ data: { artifacts: [{ id: 'a1', name: 'old.md', replacedBy: { id: 'a2', name: 'plan.md' } }] }, etag: null } as never);
    openWith(issue);
    press('Open PB-1, Night plan, in Infra');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(setActiveSpace).toHaveBeenCalledWith('s2');
    await pass(0);
    expect(openDetailPanel).toHaveBeenCalledWith(expect.objectContaining({ id: 't1', key: 'PB-1' }));
    fireEvent.click(bell());
    await pass(0);
    fireEvent.click(screen.getByTestId('notification-result'));
    await pass(0);
    expect(openArtifact).toHaveBeenCalledWith('a2', { kind: 'board', taskId: 't1' });
  });

  it('says which agent asks, and which of yours did not pick up what is for it', () => {
    const from = { ...IRIS, agent: HERMES };
    openWith({ ...issue, from }, { ...issue, ...sentBack('late'), id: 't3' }, { ...issue, ...sentBack('gone'), id: 't4' }, { ...issue, ...sentBack('late'), member: OSCAR, id: 't5' });
    for (const [i, text] of ['Hermes · Iris', 'Hermes has not picked it up', 'Hermes has no agent token left', 'Hefesto sent it back'].entries()) expect(rows()[i]).toHaveTextContent(new RegExp(`${text}just now`));
    fireEvent.click(rows()[1]);
    expect(screen.queryByRole('button', { name: /Approve|Send back/ })).toBeNull();
  });

  it('offers no answer to who cannot write', () => {
    signIn(OSCAR, 'viewer');
    openWith({ ...question, member: null });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('button', { name: /^Open PB-2/ })).toBeInTheDocument();
  });

  it('an answer waits to be sent, says so, and opens the next one', async () => {
    openWith(issue, question);
    press('Approve PB-1');
    expect(screen.getByTestId('notification-given')).toHaveTextContent('Approving');
    expect(screen.getByRole('status')).toHaveTextContent('Approving: PB-1');
    expect(bell()).toHaveAccessibleName('For you · 1');
    expect(isOpen()).toEqual([true]);
    await pass(20);
    expect(rows()[0]).toHaveFocus();
    await pass(UNDO_MS - 100);
    expect(api.answerWait).not.toHaveBeenCalled();
    await pass(100);
    expect(vi.mocked(api.answerWait).mock.calls).toEqual([['s2', 't1', { approved: true }]]);
    // The list of the server still has it.
    expect(screen.queryByTestId('notification-given')).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it('taken back, nothing is sent and it is there to answer, with what was written', async () => {
    openWith(issue, question);
    press('Send back PB-1');
    expect(screen.getByRole('textbox', { name: 'What has to change' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Send back' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' No rollback ' } });
    press('Send back');
    press('Undo: Sending back, PB-1');
    await pass(UNDO_MS * 2);
    expect(api.answerWait).not.toHaveBeenCalled();
    expect(isOpen()).toEqual([true, false]);
    expect(screen.getByRole('textbox')).toHaveValue(' No rollback ');
    expect(screen.getByRole('textbox')).toHaveFocus();
    press('Send back');
    await pass(UNDO_MS);
    expect(api.answerWait).toHaveBeenCalledWith('s2', 't1', { approved: false, text: 'No rollback' });
  });

  it('a question is answered with one of the answers its agent proposes, or by writing another', async () => {
    openWith({ ...question, options: ['8901', '8902'] });
    expect(screen.getByRole('group', { name: 'Proposed answers' })).toHaveAccessibleDescription('Which port? The old one is taken.');
    press('Other…');
    expect(screen.getByRole('textbox', { name: 'Your answer' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    press('8902');
    expect(screen.getByTestId('notification-given')).toHaveTextContent('Sending “8902”');
    await pass(UNDO_MS);
    expect(api.answerWait).toHaveBeenCalledWith('s2', 't2', { text: '8902', questionId: 'q1' });
    expect(screen.getByRole('dialog')).toHaveTextContent('Nothing waits for you.');
  });

  it('the second tap of a double one does not answer the next', async () => {
    openWith(issue, { ...issue, id: 't3', key: 'PB-3' });
    await pass(400);
    tap('Approve PB-1');
    tap('Approve PB-3');
    expect(screen.getAllByTestId('notification-given')).toHaveLength(1);
    await pass(400);
    tap('Approve PB-3');
    await pass(0);
    expect(screen.getByTestId('notification-given')).toHaveTextContent('Approving');
    expect(api.answerWait).toHaveBeenCalledWith('s2', 't1', { approved: true });
  });

  it('two questions of an issue are two, and each has its answer', async () => {
    openWith(question, { ...question, text: 'Which host?', questionId: 'q2' });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '8901' } });
    press('Send');
    expect(screen.getByRole('textbox')).toHaveAccessibleDescription('Which host?');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'spark' } });
    press('Send');
    await pass(UNDO_MS);
    expect(vi.mocked(api.answerWait).mock.calls.map(([, , given]) => given)).toEqual([{ text: '8901', questionId: 'q1' }, { text: 'spark', questionId: 'q2' }]);
  });

  it.each([
    ['closing the list', () => fireEvent.click(bell())],
    ['leaving Prism', () => { vi.spyOn(document, 'visibilityState', 'get').mockReturnValueOnce('hidden'); document.dispatchEvent(new Event('visibilitychange')); }],
  ])('%s sends it at once, and only once', async (_, leave) => {
    openWith(issue);
    press('Approve PB-1');
    act(leave);
    expect(api.answerWait).toHaveBeenCalledTimes(1);
    await pass(UNDO_MS * 2);
    expect(api.answerWait).toHaveBeenCalledTimes(1);
  });

  it('while it is on its way it still does not say that it was sent, and it is late to take it back', async () => {
    vi.mocked(api.answerWait).mockReturnValue(new Promise(() => {}));
    openWith(issue);
    press('Approve PB-1');
    await pass(UNDO_MS);
    expect(screen.getByTestId('notification-given')).toHaveTextContent('Approving');
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull();
  });

  it.each([
    ['the server refused it', new api.ApiError('You cannot answer it.', 403), 'Not sent', 'PB-2: not sent. You cannot answer it.'],
    ['a proxy answered for it', new api.ApiError('Bad gateway', 502), 'Not confirmed', 'PB-2: not confirmed. Bad gateway'],
    ['the server did not say, and may have it', new Error('Prism could not be reached.'), 'Not confirmed', 'PB-2: not confirmed. Prism could not be reached.'],
  ])('one that failed waits again, says so and has what was written: %s', async (_, error, outcome, toast) => {
    vi.mocked(api.answerWait).mockRejectedValueOnce(error);
    openWith(question);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '8901' } });
    press('Send');
    await pass(UNDO_MS);
    expect(showToast).toHaveBeenCalledWith(toast, 'error');
    expect(bell()).toHaveAccessibleName('For you · 1');
    expect(rows()[0]).toHaveTextContent(`${outcome}. Open it to try again`);
    fireEvent.click(rows()[0]);
    expect(screen.getByTestId('notification-body')).toHaveTextContent(`${outcome}. Try again`);
    expect(screen.getByRole('textbox')).toHaveValue('8901');
    press('Send');
    press(/^Undo/);
    expect(screen.getByTestId('notification-body')).not.toHaveTextContent('Try again');
    fireEvent.click(rows()[0]);
    expect(rows()[0]).toHaveTextContent('Which port?');
  });

  it('settled by someone else, it goes; what was written for it stays until it is dismissed, whichever is open', () => {
    openWith(issue, question);
    listOf(question);
    expect(isOpen()).toEqual([false]);
    fireEvent.click(rows()[0]);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '8901' } });
    fireEvent.click(rows()[0]);
    listOf();
    expect(rows()[0]).toHaveTextContent('It no longer waits for you');
    fireEvent.click(rows()[0]);
    expect(screen.getByRole('alert')).toHaveTextContent('It no longer waits for you. You had written:8901');
    expect(screen.queryByRole('textbox')).toBeNull();
    press('Dismiss');
    expect(screen.getByRole('dialog')).toHaveTextContent('Nothing waits for you.');
  });

  it.each([
    ['settled by someone else before the answer was sent', new api.ApiError('It waits for no answer.', 409, 'NOT_WAITING'), 'It no longer waits for you'],
    ['settled, perhaps by the answer that was not confirmed', new Error('Prism could not be reached.'), 'Your answer may have arrived'],
  ])('%s, what was written stays', async (_, error, why) => {
    vi.mocked(api.answerWait).mockRejectedValueOnce(error);
    openWith(question, issue);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '8901' } });
    press('Send');
    vi.mocked(api.getWaiting).mockResolvedValue({ total: 1, waiting: [issue] });
    await pass(UNDO_MS);
    fireEvent.click(rows().find((row) => row.textContent?.includes(why))!);
    expect(screen.getByRole('alert')).toHaveTextContent(`${why}. You had written:8901`);
  });

  it('undoing an approval keeps what was written to send it back', () => {
    openWith(issue);
    press('Send back PB-1');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'No rollback' } });
    press('Cancel');
    press('Approve PB-1');
    press(/^Undo/);
    expect(screen.getByRole('textbox')).toHaveValue('No rollback');
  });

  it('the second tap of a double one on Cancel does not pick an answer, and the focus stays there', async () => {
    openWith({ ...question, options: ['8901'] });
    await pass(400);
    tap('Other…');
    await pass(400);
    tap('Cancel');
    tap('8901');
    expect(screen.queryByTestId('notification-given')).toBeNull();
    await pass(400);
    expect(screen.getByRole('button', { name: 'Other…' })).toHaveFocus();
    tap('8901');
    expect(screen.getByTestId('notification-given')).toBeInTheDocument();
  });

  it('work handed in again is another one: what was written for the first is not for it', () => {
    openWith(issue);
    press('Send back PB-1');
    listOf({ ...issue, since: new Date(Date.now() + 1000).toISOString() });
    expect(isOpen()).toEqual([false]);
  });

  it('approving with notes of its videos not sent says that it deletes them, and undoing keeps them', async () => {
    const openDetailPanel = vi.fn();
    useAppStore.setState({ setActiveSpace: vi.fn(), loadBoard: vi.fn().mockResolvedValue(undefined), openDetailPanel } as never);
    keepNote(issue.id, { id: 'n', artifactId: 'a', name: 'clip.mp4', version: 1, second: 7, text: 'Too fast' });
    const kept = () => localStorage.getItem('prism-review-notes');
    openWith(issue);
    expect(screen.getByText(/Your 1 note is not sent, and approving deletes it\./)).toBeInTheDocument();
    press('Approve PB-1');
    expect(screen.getByTestId('notification-given')).toHaveTextContent('ApprovingNight plan');
    press(/^Undo/);
    expect(kept()).toContain('Too fast');
    press('Send back PB-1');
    await pass(0);
    expect(openDetailPanel).toHaveBeenCalled();
    fireEvent.click(bell());
    press('Approve PB-1');
    await pass(UNDO_MS);
    expect(kept()).toBe('{}');
  });

  it('says so before you approve your own work', () => {
    openWith({ ...issue, from: OSCAR });
    expect(screen.getByTestId('notification-body')).toHaveTextContent('This is your own work');
  });

  it('has no number when nothing waits, and says so', () => {
    render(<Notifications />);
    expect(bell()).toHaveAccessibleName('For you');
    expect(screen.queryByTestId('notifications-badge')).toBeNull();
    fireEvent.click(bell());
    expect(screen.getByRole('dialog')).toHaveTextContent('Nothing waits for you.');
  });

  it('keeps the badge short', () => {
    useWaitingStore.setState({ issues: [issue], total: 140 });
    render(<Notifications />);
    expect(screen.getByTestId('notifications-badge')).toHaveTextContent('99+');
    expect(bell()).toHaveAccessibleName('For you · 140');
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
