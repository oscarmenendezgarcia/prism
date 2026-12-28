import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { WorkerPanel } from '../../src/components/board/WorkerPanel';
import * as api from '../../src/api/client';
import type { LastWorker, Task, Worker } from '../../src/types';

vi.mock('../../src/api/client', () => ({ releaseClaim: vi.fn() }));

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const WORKER: Worker = {
  harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: 'gpt-5.3-codex', label: 'Codex del portátil',
  state: 'working', blockReason: null, branch: 'pam/web-5', claimedAt: ago(40), lastSeenAt: ago(2), expiresAt: ago(-28),
};
const TASK: Task = { id: 't1', title: 'T', type: 'feature', createdAt: '', updatedAt: '', worker: WORKER };

const renderPanel = (task: Task, canEdit = true) => {
  const onChanged = vi.fn();
  render(<WorkerPanel task={task} spaceId="s1" canEdit={canEdit} onChanged={onChanged} />);
  return onChanged;
};

beforeEach(() => { vi.clearAllMocks(); });

describe('WorkerPanel', () => {
  it('should_show_who_works_since_when_and_the_branch', () => {
    renderPanel(TASK);
    expect(screen.getByRole('region', { name: 'Working now' })).toBeInTheDocument();
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'working');
    expect(screen.getByTestId('worker-state')).toHaveTextContent('Working · last seen 2 min ago');
    expect(screen.getByText('gpt-5.3-codex')).toBeInTheDocument();
    expect(screen.getByText('pam/web-5')).toBeInTheDocument();
    expect(screen.getByText('40 min ago')).toHaveAttribute('title', expect.stringMatching(/\d{2}:\d{2}$/));
    expect(screen.getByTestId('worker-expires')).toHaveTextContent('Another agent can take it in 28m if this one stays quiet');
  });

  it('should_ask_before_releasing_and_call_releaseClaim_on_confirm', async () => {
    vi.mocked(api.releaseClaim).mockResolvedValue(TASK);
    const onChanged = renderPanel(TASK);
    fireEvent.click(screen.getByTestId('worker-release'));
    expect(api.releaseClaim).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('release-confirm'));
    await waitFor(() => expect(api.releaseClaim).toHaveBeenCalledWith('s1', 't1'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('should_say_a_blocked_agent_waits_and_keeps_the_issue_and_can_be_released', () => {
    renderPanel({ ...TASK, worker: { ...WORKER, state: 'blocked', blockReason: 'No SMTP key', lastSeenAt: ago(90), expiresAt: ago(60) } });
    const state = screen.getByTestId('worker-state');
    expect(state).toHaveTextContent('Waiting for an answer · last seen 1h ago');
    expect(state).toHaveClass('text-warning-on');
    expect(screen.getByTestId('worker-expires')).toHaveTextContent('Kept until the agent resumes');
    expect(screen.getByTestId('worker-release')).toBeInTheDocument();
  });

  it('should_say_since_when_an_agent_is_quiet_and_that_another_can_take_the_issue', () => {
    renderPanel({ ...TASK, worker: { ...WORKER, state: 'quiet', lastSeenAt: ago(45), expiresAt: ago(15) } });
    expect(screen.getByTestId('worker-state')).toHaveTextContent(/^Last seen 45 min ago$/);
    expect(screen.getByTestId('worker-expires')).toHaveTextContent(/^Another agent can take it$/);
    expect(screen.getByTestId('worker-release')).toBeInTheDocument();
  });

  it('should_say_in_grey_that_an_agent_waits_for_a_process', () => {
    renderPanel({ ...TASK, waitingFor: { kind: 'process', member: null, from: { ...WORKER.member, agent: null }, text: 'The build', since: ago(5) }, worker: { ...WORKER, state: 'blocked', blockReason: 'The build', lastSeenAt: ago(5) } });
    expect(screen.getByTestId('worker-state')).toHaveTextContent(/^Waiting · last seen 5 min ago$/);
    expect(screen.getByTestId('worker-state')).not.toHaveClass('text-warning-on');
    expect(screen.getByTestId('worker-expires')).toHaveTextContent('Kept until the agent resumes');
  });

  it('should_say_in_grey_that_the_agent_has_its_answer_and_did_not_resume', () => {
    const from = { id: 'm2', name: 'Bea', agent: null };
    renderPanel({ ...TASK, waitingFor: { kind: 'answered', member: { ...WORKER.member, agent: { harness: 'codex', harnessLabel: 'Codex', label: null, name: 'Codex', turn: 'expected' } }, from, text: 'Harborpay', since: ago(1) }, worker: { ...WORKER, state: 'blocked', blockReason: 'Which one?', lastSeenAt: ago(5) } });
    expect(screen.getByTestId('worker-state')).toHaveTextContent(/^Answered, not resumed yet · last seen 5 min ago$/);
    expect(screen.getByTestId('worker-state')).not.toHaveClass('text-warning-on');
    expect(screen.getByTestId('worker-panel')).not.toHaveClass('shadow-card-waiting');
    expect(screen.getByTestId('worker-panel')).not.toHaveTextContent(/wait/i);
  });

  it('should_say_only_when_a_quiet_agent_was_last_seen', () => {
    renderPanel({ ...TASK, worker: { ...WORKER, lastSeenAt: ago(28) } });
    expect(screen.getByTestId('worker-state')).toHaveTextContent(/^Last seen 28 min ago$/);
  });

  it('should_hide_actions_from_who_cannot_edit', () => {
    renderPanel(TASK, false);
    expect(screen.queryByTestId('worker-release')).toBeNull();
  });

  it('should_show_delivered_by_with_the_pr_after_submit', () => {
    const lastWorker: LastWorker = { ...WORKER, claimedAt: ago(90), submittedAt: ago(5), pr: { url: 'https://github.com/o/r/pull/9', number: 9 } };
    renderPanel({ ...TASK, worker: null, lastWorker, prUrl: lastWorker.pr!.url });
    expect(screen.getByRole('region', { name: 'Delivered by' })).toBeInTheDocument();
    expect(screen.getByTestId('worker-chip')).toHaveAttribute('data-state', 'authorship');
    expect(screen.getByTestId('worker-pr')).toHaveAttribute('href', 'https://github.com/o/r/pull/9');
    expect(screen.queryByTestId('worker-release')).toBeNull();
  });

  it('should_show_delivered_by_without_a_pr_when_the_work_had_none', () => {
    renderPanel({ ...TASK, worker: null, lastWorker: { ...WORKER, claimedAt: ago(90), submittedAt: ago(5) }, prUrl: null });
    expect(screen.getByRole('region', { name: 'Delivered by' })).toBeInTheDocument();
    expect(screen.queryByTestId('worker-pr')).toBeNull();
  });

  it('should_render_nothing_without_an_agent', () => {
    renderPanel({ ...TASK, worker: null });
    expect(screen.queryByTestId('worker-panel')).toBeNull();
  });
});
