/**
 * What waits for someone: the note of a card, the answer in the detail, and the inbox of the bar.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WaitNote } from '../../src/components/board/WaitNote';
import { WaitPanel } from '../../src/components/board/WaitPanel';
import { ReviewerSelect } from '../../src/components/board/ReviewerSelect';
import { WaitingInbox } from '../../src/components/layout/WaitingInbox';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { useWaitingStore } from '../../src/stores/useWaitingStore';
import { daysIdle } from '../../src/utils/issues';
import type { IssueWait, Role, Task } from '../../src/types';
import * as api from '../../src/api/client';

vi.mock('../../src/api/client', () => ({ answerWait: vi.fn(), askReview: vi.fn(), getWaiting: vi.fn() }));

const OSCAR = { id: 'oscar', name: 'Oscar' };
const IRIS = { id: 'iris', name: 'Iris' };
const HEFESTO = { id: 'hefesto', name: 'Hefesto' };
const REVIEW: IssueWait = { kind: 'review', member: OSCAR, from: IRIS, text: 'Plan in plan.md', since: new Date().toISOString() };
const signIn = (who: { id: string; name: string }, role: Role = 'member') =>
  useAuthStore.setState({ status: { needsSetup: false, user: { ...who, email: '', role, active: true } } } as never);

const onAnswered = vi.fn();
const showToast = vi.fn();
const panel = (wait: IssueWait) => render(<WaitPanel wait={wait} spaceId="s1" taskId="t1" onAnswered={onAnswered} />);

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

  it('what waits for someone by name is not idle', () => {
    const task = { type: 'chore', category: 'in-progress', lastActivityAt: '2026-01-01T00:00:00Z' } as Task;
    expect(daysIdle(task)).toBeGreaterThan(3);
    expect(daysIdle({ ...task, waitingFor: REVIEW })).toBe(0);
  });
});

describe('WaitPanel', () => {
  it('approves with one press', async () => {
    panel(REVIEW);
    expect(screen.getByTestId('wait-panel')).toHaveTextContent('Done by Iris');
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(onAnswered).toHaveBeenCalled());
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
    await waitFor(() => expect(onAnswered).toHaveBeenCalled());
    expect(api.answerWait).toHaveBeenCalledWith('s1', 't1', { approved: false, text: 'No rollback' });
  });

  it('answers a question', async () => {
    panel({ ...REVIEW, kind: 'question', member: null, text: 'Which port?' });
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: '8901' } });
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    await waitFor(() => expect(onAnswered).toHaveBeenCalled());
    expect(api.answerWait).toHaveBeenCalledWith('s1', 't1', { approved: undefined, text: '8901' });
  });

  it('keeps what was written when it fails', async () => {
    vi.mocked(api.answerWait).mockRejectedValue(new Error('It moved on'));
    panel({ ...REVIEW, kind: 'question' });
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: '8901' } });
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('It moved on', 'error'));
    expect(screen.getByLabelText('Your answer')).toHaveValue('8901');
    expect(onAnswered).not.toHaveBeenCalled();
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
});

describe('ReviewerSelect', () => {
  const TASK = { id: 't1', title: 'Plan', type: 'chore', category: 'in-progress', createdAt: '', updatedAt: '' } as Task;
  const select = (task: Task) => render(<ReviewerSelect id="r" task={task} spaceId="s1" className="" emptyClassName="" onChanged={onAnswered} />);

  it('asks whoever is chosen, among those who can', async () => {
    useAuthStore.setState({ people: [{ ...HEFESTO, role: 'member', active: true }, { id: 'c', name: 'Carlos', role: 'viewer', active: true }, { id: 'z', name: 'Gone', role: 'member', active: false }] } as never);
    select(TASK);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['None', 'Hefesto']);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Hefesto' } });
    await waitFor(() => expect(onAnswered).toHaveBeenCalled());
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

describe('WaitingInbox', () => {
  const issue = { ...REVIEW, id: 't1', key: 'PB-1', title: 'Night plan', spaceId: 's2', spaceName: 'Infra' };

  it('counts what waits, lists it and opens it in its space', async () => {
    const [setActiveSpace, loadBoard, openDetailPanel, onOpenChange] = [vi.fn(), vi.fn().mockResolvedValue(undefined), vi.fn(), vi.fn()];
    useAppStore.setState({ setActiveSpace, loadBoard, openDetailPanel } as never);
    useWaitingStore.setState({ issues: [issue], total: 3 });
    render(<WaitingInbox open onOpenChange={onOpenChange} />);
    expect(screen.getByTestId('waiting-button')).toHaveAccessibleName('Waiting for you · 3');
    const row = screen.getByTestId('waiting-issue');
    for (const text of ['Iris asks for your review', 'Night plan', 'Plan in plan.md', 'PB-1 · Infra']) expect(row).toHaveTextContent(text);
    expect(screen.getByTestId('waiting-panel')).toHaveTextContent('And 2 more.');
    fireEvent.click(row);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(setActiveSpace).toHaveBeenCalledWith('s2');
    await waitFor(() => expect(openDetailPanel).toHaveBeenCalledWith(expect.objectContaining({ id: 't1', key: 'PB-1' })));
  });

  it('says so when nothing waits', () => {
    render(<WaitingInbox open onOpenChange={vi.fn()} />);
    expect(screen.getByTestId('waiting-button')).toHaveAccessibleName('Waiting for you');
    expect(screen.getByTestId('waiting-panel')).toHaveTextContent('Nothing waits for you.');
  });
});
