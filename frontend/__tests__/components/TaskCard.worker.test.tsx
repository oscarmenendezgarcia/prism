import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { TaskCard } from '../../src/components/board/TaskCard';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { STALE_AFTER_MS } from '../../src/utils/workers';
import type { IssueWait, Task, Worker, LastWorker } from '../../src/types';

vi.mock('../../src/api/client', () => ({ getTaskForPanel: vi.fn().mockResolvedValue(null) }));

const SPACE = { id: 's1', name: 'S', statuses: [{ id: 'in-progress', name: 'In progress', category: 'in-progress' as const }], createdAt: '', updatedAt: '' };
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

const WORKER: Worker = {
  harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: 'gpt-5', label: null,
  state: 'working', blockReason: null, branch: 'pam/x', claimedAt: ago(30), lastSeenAt: ago(1), expiresAt: ago(-29), lastProgress: null,
};
const TASK: Task = { id: 't1', title: 'Idempotency keys', type: 'feature', assigned: 'Oscar', createdAt: '', updatedAt: '' };
/** The question of a blocked agent, for any person. */
const asks = (text: string | null): IssueWait => ({ kind: 'question', member: null, from: { ...WORKER.member, agent: null }, text, since: WORKER.lastSeenAt });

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
    // «B · Papel»: the state in words in the row (for a screen reader), how long ago at its end.
    expect(screen.getByTestId('worker-chip')).toHaveTextContent('Working');
    expect(screen.getByTestId('worker-time')).toHaveTextContent('1 min ago');
    expect(screen.queryByTestId('assigned-name')).toBeNull();
  });

  it('should_say_when_a_quiet_agent_was_last_seen_and_only_once', () => {
    card({ ...TASK, worker: { ...WORKER, lastSeenAt: ago(26) } });
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'stale');
    expect(screen.getByTestId('worker-status')).toHaveTextContent(/^Last seen 26 min ago$/);
    expect(screen.queryByTestId('worker-time')).toBeNull();
  });

  it('should_go_quiet_and_age_while_no_new_data_comes', () => {
    vi.useFakeTimers();
    const minute = 60_000;
    card({ ...TASK, worker: { ...WORKER, lastSeenAt: new Date(Date.now() - STALE_AFTER_MS + minute).toISOString() } });
    expect(screen.getByTestId('worker-time')).toHaveTextContent('9 min ago');
    act(() => { vi.advanceTimersByTime(minute); });
    expect(screen.getByTestId('worker-time')).toHaveTextContent('10 min ago');
    expect(screen.getByTestId('task-card')).toHaveAttribute('data-agent', 'working');
    act(() => { vi.advanceTimersByTime(minute); });
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'stale');
    expect(screen.getByTestId('worker-status')).toHaveTextContent('Last seen 11 min ago');
    // A quiet agent loses the green line: it is no longer known to work.
    expect(screen.getByTestId('task-card')).not.toHaveAttribute('data-agent');
  });

  it('should_show_the_last_progress_of_a_working_agent_in_one_line', () => {
    const text = 'Tests green, now wiring the webhook handler and the retries';
    card({ ...TASK, worker: { ...WORKER, lastProgress: { text, at: ago(1) } } });
    const progress = screen.getByTestId('worker-progress');
    expect(progress).toHaveTextContent(text);
    expect(screen.getByTestId('worker-status')).toHaveClass('line-clamp-1');
    expect(progress).toHaveAttribute('title', text);
    expect(screen.getByTestId('worker-status')).toHaveTextContent(text);
    expect(screen.getByTestId('worker-time')).toHaveTextContent('1 min ago');
  });

  it('should_not_show_old_progress_once_the_agent_is_quiet', () => {
    card({ ...TASK, worker: { ...WORKER, lastSeenAt: ago(26), lastProgress: { text: 'Tests green', at: ago(26) } } });
    expect(screen.queryByTestId('worker-progress')).toBeNull();
    expect(screen.getByTestId('worker-status')).toHaveTextContent('Last seen 26 min ago');
  });

  it('should_say_it_waits_for_you_with_the_reason_and_offer_no_answer', () => {
    card({ ...TASK, waitingFor: asks('Client or webhook?'), worker: { ...WORKER, state: 'blocked', blockReason: 'Client or webhook?', lastSeenAt: ago(5) } });
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'blocked');
    const status = screen.getByTestId('wait-note');
    // The question in an amber box under the row; the time stays at the end of the row, so a long
    // reason never cuts it.
    expect(status).toHaveTextContent('Waiting for you · 1 min: Client or webhook?');
    expect(status).toHaveClass('bg-warning-container');
    expect(screen.getByTestId('worker-time')).toHaveTextContent('5 min ago');
    expect(screen.getByTestId('worker-time')).toHaveClass('flex-shrink-0');
    expect(screen.getByTestId('task-card')).toHaveAttribute('data-agent', 'waiting');
    expect(screen.queryByRole('button', { name: /answer/i })).toBeNull();
    expect(screen.queryByTestId('pending-questions-badge')).toBeNull();
  });

  it('should_say_it_waits_for_you_even_without_a_reason', () => {
    card({ ...TASK, waitingFor: asks(null), worker: { ...WORKER, state: 'blocked', blockReason: null, lastSeenAt: ago(120) } });
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'blocked');
    expect(screen.getByTestId('wait-note')).toHaveTextContent(/^Waiting for you · 1 min$/);
    expect(screen.getByTestId('worker-time')).toHaveTextContent('2h ago');
  });

  it('should_not_say_it_waits_for_an_answer_once_it_has_it', () => {
    const answered: IssueWait = { ...asks('Webhook'), kind: 'answered', member: { ...WORKER.member, agent: { harness: 'codex', harnessLabel: 'Codex', label: null, name: 'Codex', turn: 'expected' } }, from: { id: 'u', name: 'Oscar', agent: null } };
    card({ ...TASK, waitingFor: answered, worker: { ...WORKER, state: 'blocked', blockReason: 'Client or webhook?', lastSeenAt: ago(5) } });
    expect(screen.getByTestId('wait-note')).toHaveTextContent('You answered · 1 min: Webhook');
    expect(screen.getByTestId('worker-chip')).toHaveTextContent('Codex · Pam, Answered, not resumed yet');
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('title', expect.stringContaining('Answered, not resumed yet'));
    expect(screen.getByTestId('worker-dot')).not.toHaveClass('bg-warning');
    expect(screen.getByTestId('task-card')).not.toHaveAttribute('data-agent');
  });

  it('should_show_authorship_without_dot_and_the_pr_link_after_submit', () => {
    const lastWorker: LastWorker = { ...WORKER, claimedAt: ago(60), submittedAt: ago(5), pr: { url: 'https://github.com/o/r/pull/231', number: 231 } };
    card({ ...TASK, worker: null, lastWorker, prUrl: 'https://github.com/o/r/pull/231' });
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'authorship');
    expect(screen.queryByTestId('worker-dot')).toBeNull();
    expect(screen.getByTestId('worker-pr')).toHaveAttribute('href', 'https://github.com/o/r/pull/231');
    expect(screen.getByTestId('worker-pr')).toHaveTextContent('PR #231');
  });

  it('should_say_how_the_pr_is_going_in_words_and_how_many_files_it_changes', () => {
    const lastWorker: LastWorker = { ...WORKER, claimedAt: ago(60), submittedAt: ago(5), pr: { url: 'https://github.com/o/r/pull/231', number: 231 } };
    card({ ...TASK, key: 'WEB-1', worker: null, lastWorker, prUrl: lastWorker.pr!.url, pullRequest: { status: 'failing', failing: 2, files: 6 } });
    expect(screen.getByRole('link', { name: /PR #231: .*2 checks failing/ })).toHaveAttribute('href', 'https://github.com/o/r/pull/231');
    expect(screen.getByTestId('pull-request-pill')).toHaveAttribute('data-status', 'failing');
    expect(screen.getByTestId('pull-request-files')).toHaveTextContent('6 files changed');
  });

  it('should_underline_the_text_of_the_pr_link_and_not_its_icon', () => {
    const lastWorker: LastWorker = { ...WORKER, claimedAt: ago(60), submittedAt: ago(5), pr: { url: 'https://github.com/o/r/pull/231', number: 231 } };
    card({ ...TASK, worker: null, lastWorker });
    // An underline on the link would be drawn under each child, at the baseline of each.
    expect(screen.getByTestId('worker-pr').className).not.toMatch(/underline/);
    expect(screen.getByText('call_merge').className).not.toMatch(/underline/);
    expect(screen.getByText('PR #231')).toHaveClass('group-hover/pr:underline');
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

describe('an issue assigned to a harness', () => {
  it('shows the monogram of the harness, not the initials of a person', () => {
    render(<TaskCard task={{ ...TASK, assigned: 'Codex' }} column="todo" />);
    expect(screen.getByTestId('harness-avatar')).toHaveTextContent('X');
    expect(screen.queryByTestId('avatar')).not.toBeInTheDocument();
    expect(screen.getByTestId('assigned-name')).toHaveTextContent('Codex');
  });
});

