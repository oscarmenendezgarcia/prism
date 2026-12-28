/**
 * What waits for someone: the note of a card, and the answer in the detail. For «For you», see ForYou.test.tsx.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { WaitNote } from '../../src/components/board/WaitNote';
import { WaitPanel } from '../../src/components/board/WaitPanel';
import { ReviewerSelect } from '../../src/components/board/ReviewerSelect';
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

  it('answers with one of the answers its agent proposes, or with another', async () => {
    panel({ ...REVIEW, kind: 'question', text: 'Which case?', questionId: 'q1', options: ['Dome', 'Rugged'] });
    expect(screen.getByRole('textbox', { name: 'Or write another answer' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Rugged' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.answerWait).toHaveBeenCalledWith('s1', 't1', { text: 'Rugged', questionId: 'q1' });
  });

  it('the second tap of a double one does not answer the question that takes its place', async () => {
    const asks = (...ids: string[]): IssueWait => ({ ...REVIEW, kind: 'question', questions: ids.map((id) => ({ id, member: OSCAR, text: `${id}?`, since: REVIEW.since, options: [`Yes to ${id}`], answer: null })) });
    const { rerender } = panel(asks('q1', 'q2'));
    fireEvent.click(screen.getByRole('button', { name: 'Yes to q1' }));
    rerender(<WaitPanel wait={asks('q2')} spaceId="s1" taskId="t1" onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: 'Yes to q2' }), { detail: 2 });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.answerWait).toHaveBeenCalledTimes(1);
  });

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
