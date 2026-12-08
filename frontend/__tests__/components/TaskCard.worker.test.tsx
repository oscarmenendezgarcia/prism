import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { TaskCard } from '../../src/components/board/TaskCard';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { STALE_AFTER_MS } from '../../src/utils/workers';
import type { Task, Worker, LastWorker } from '../../src/types';

vi.mock('../../src/api/client', () => ({ getTaskForPanel: vi.fn().mockResolvedValue(null) }));

const SPACE = { id: 's1', name: 'S', statuses: [{ id: 'in-progress', name: 'In progress', category: 'in-progress' as const }], createdAt: '', updatedAt: '' };
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

const WORKER: Worker = {
  harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: 'gpt-5', label: null,
  state: 'working', blockReason: null, branch: 'pam/x', claimedAt: ago(30), lastSeenAt: ago(1), expiresAt: ago(-29), lastProgress: null,
};
const TASK: Task = { id: 't1', title: 'Idempotency keys', type: 'feature', assigned: 'Oscar', createdAt: '', updatedAt: '' };

beforeEach(() => {
  useAppStore.setState({ activeSpaceId: 's1', spaces: [SPACE], mutatingTaskIds: new Set<string>(), openDetailPanel: vi.fn() } as never);
  useAuthStore.setState({ status: { needsSetup: false, user: { id: 'u', name: 'Oscar', email: '', role: 'member', active: true } } });
});

afterEach(() => {
  vi.useRealTimers();
});

const card = (task: Task) => render(<TaskCard task={task} column="in-progress" />);

describe('TaskCard with an agent', () => {
  it('should_show_chip_and_state_text_instead_of_the_assignee', () => {
    card({ ...TASK, worker: WORKER });
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'working');
    expect(screen.getByTestId('worker-status')).toHaveTextContent('Working · 1m ago');
    expect(screen.queryByTestId('assigned-name')).toBeNull();
  });

  it('should_say_no_signal_when_a_working_agent_is_quiet', () => {
    card({ ...TASK, worker: { ...WORKER, lastSeenAt: ago(26) } });
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'stale');
    expect(screen.getByTestId('worker-status')).toHaveTextContent('No signal');
  });

  it('should_go_quiet_and_age_while_no_new_data_comes', () => {
    vi.useFakeTimers();
    const minute = 60_000;
    card({ ...TASK, worker: { ...WORKER, lastSeenAt: new Date(Date.now() - STALE_AFTER_MS + minute).toISOString() } });
    expect(screen.getByTestId('worker-status')).toHaveTextContent('Working · 9m ago');
    act(() => { vi.advanceTimersByTime(minute); });
    expect(screen.getByTestId('worker-status')).toHaveTextContent('Working · 10m ago');
    act(() => { vi.advanceTimersByTime(minute); });
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'stale');
    expect(screen.getByTestId('worker-status')).toHaveTextContent('No signal · 11m ago');
  });

  it('should_show_the_last_progress_of_a_working_agent_in_one_line', () => {
    const text = 'Tests green, now wiring the webhook handler and the retries';
    card({ ...TASK, worker: { ...WORKER, lastProgress: { text, at: ago(1) } } });
    const progress = screen.getByTestId('worker-progress');
    expect(progress).toHaveTextContent(text);
    expect(progress).toHaveClass('truncate');
    expect(progress).toHaveAttribute('title', text);
    expect(screen.getByTestId('worker-status')).toHaveTextContent(`${text} · 1m ago`);
  });

  it('should_not_show_old_progress_once_the_agent_is_quiet', () => {
    card({ ...TASK, worker: { ...WORKER, lastSeenAt: ago(26), lastProgress: { text: 'Tests green', at: ago(26) } } });
    expect(screen.queryByTestId('worker-progress')).toBeNull();
    expect(screen.getByTestId('worker-status')).toHaveTextContent('No signal · 26m ago');
  });

  it('should_show_the_question_and_open_the_detail_on_answer', () => {
    card({
      ...TASK, worker: { ...WORKER, state: 'waiting' }, pendingQuestions: 1, pendingQuestionText: 'Client or webhook?',
    });
    expect(screen.getByTestId('worker-status')).toHaveTextContent('Waiting for you: Client or webhook?');
    // The line already says it asked: no question badge repeating it.
    expect(screen.queryByTestId('pending-questions-badge')).toBeNull();
    cleanup();
    card({ ...TASK, worker: { ...WORKER, state: 'waiting' }, pendingQuestions: 3, pendingQuestionText: 'Client or webhook?' });
    expect(screen.getByTestId('pending-questions-badge')).toHaveTextContent('2');
    fireEvent.click(screen.getByRole('button', { name: 'Answer Codex' }));
    expect(useAppStore.getState().openDetailPanel).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
  });

  it('should_not_offer_a_viewer_to_answer', () => {
    useAuthStore.setState({ status: { needsSetup: false, user: { id: 'v', name: 'Vera', email: '', role: 'viewer', active: true } } });
    card({ ...TASK, worker: { ...WORKER, state: 'waiting' }, pendingQuestionText: 'Client or webhook?' });
    expect(screen.getByTestId('worker-status')).toHaveTextContent('Waiting for you: Client or webhook?');
    expect(screen.queryByTestId('worker-answer')).toBeNull();
  });

  it('should_show_the_block_reason_and_no_answer_button', () => {
    card({ ...TASK, worker: { ...WORKER, state: 'blocked', blockReason: 'SMTP key missing' } });
    expect(screen.getByTestId('worker-status')).toHaveTextContent('Blocked: SMTP key missing');
    expect(screen.queryByTestId('worker-answer')).toBeNull();
  });

  it('should_show_authorship_without_dot_and_the_pr_link_after_submit', () => {
    const lastWorker: LastWorker = { ...WORKER, claimedAt: ago(60), submittedAt: ago(5), pr: { url: 'https://github.com/o/r/pull/231', number: 231 } };
    card({ ...TASK, worker: null, lastWorker, prUrl: 'https://github.com/o/r/pull/231' });
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'authorship');
    expect(screen.queryByTestId('worker-dot')).toBeNull();
    expect(screen.getByTestId('worker-pr')).toHaveAttribute('href', 'https://github.com/o/r/pull/231');
    expect(screen.getByTestId('worker-pr')).toHaveTextContent('PR #231');
  });

  describe('after an agent delivered', () => {
    const lastWorker: LastWorker = { ...WORKER, claimedAt: ago(60), submittedAt: ago(5), pr: { url: 'https://github.com/o/r/pull/231', number: 231 } };

    it('should_let_the_chip_stand_for_the_assignee_while_the_issue_is_theirs', () => {
      card({ ...TASK, assigned: 'Pam', category: 'in-progress', lastWorker });
      expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'authorship');
      expect(screen.queryByTestId('assigned-name')).toBeNull();
    });

    it('should_show_the_assignee_too_once_it_went_to_someone_else', () => {
      card({ ...TASK, assigned: 'Oscar', category: 'in-progress', lastWorker });
      expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'authorship');
      expect(screen.getByTestId('assigned-name')).toHaveTextContent('Oscar');
    });

    it('should_show_the_assignee_too_once_it_is_to_do_again', () => {
      card({ ...TASK, assigned: 'Pam', category: 'todo', lastWorker });
      expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'authorship');
      expect(screen.getByTestId('assigned-name')).toHaveTextContent('Pam');
    });
  });

  it('should_keep_the_assignee_line_without_an_agent', () => {
    card(TASK);
    expect(screen.queryByTestId('worker-chip')).toBeNull();
    expect(screen.getByTestId('assigned-name')).toHaveTextContent('Oscar');
  });
});
