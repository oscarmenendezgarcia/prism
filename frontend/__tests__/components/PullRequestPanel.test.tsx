import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { PullRequestPanel } from '../../src/components/board/PullRequestPanel';
import * as api from '../../src/api/client';
import type { Comment, LastWorker, PullRequestCheck, PullRequestDetail, PullRequestEvent, PullRequestFacts, PullRequestProblem, Task } from '../../src/types';

vi.mock('../../src/api/client', () => ({ getPullRequest: vi.fn() }));

const URL_7 = 'https://github.com/acme/web/pull/7';
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const LAST: LastWorker = {
  harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: null, label: null,
  branch: 'feat/export', claimedAt: ago(90), submittedAt: ago(5), pr: { url: URL_7, number: 7 },
};
const TASK: Task & { prUrl: string } = { id: 't1', title: 'Export', type: 'feature', createdAt: '', updatedAt: '', prUrl: URL_7, lastWorker: LAST };

const START = '2026-12-28T09:00:00.000Z';
const passed = (name: string, seconds: number): PullRequestCheck => ({
  name, outcome: 'passed', startedAt: START, completedAt: new Date(Date.parse(START) + seconds * 1000).toISOString(),
});
const opened: PullRequestEvent = { kind: 'opened', at: ago(60), who: 'nina', commits: 1 };
const FACTS: PullRequestFacts = {
  status: 'ready', failing: 0, files: 6, branch: 'feat/export', base: 'main', additions: 191, deletions: 16, hasChecks: true,
  groups: [{ name: 'code', files: 1, additions: 55, deletions: 14 }, { name: 'tests', files: 1, additions: 125, deletions: 0 }],
  activity: [opened],
};
const READ = { url: URL_7, number: 7, readAt: ago(1), problem: null };

const show = (data: PullRequestDetail, task = TASK) => {
  vi.mocked(api.getPullRequest).mockResolvedValue({ data, etag: null });
  return render(<PullRequestPanel task={task} spaceId="s1" />);
};
const showFacts = (facts: Partial<PullRequestFacts> = {}, task = TASK) => show({ ...READ, ...FACTS, ...facts }, task);

beforeEach(() => { vi.clearAllMocks(); });

describe('PullRequestPanel', () => {
  it('should_say_how_it_is_going_and_how_much_it_changes', async () => {
    showFacts();
    expect(await screen.findByTestId('pull-request-pill')).toHaveTextContent('Checks passed');
    expect(screen.getByRole('link', { name: '#7 on GitHub' })).toHaveAttribute('href', URL_7);
    expect(screen.getByTestId('pull-request-changes')).toHaveTextContent('+191 −16 in 6 files');
  });

  it('should_say_how_much_it_changes_of_each_kind_when_asked', async () => {
    showFacts();
    const total = await screen.findByRole('button', { name: '+191 −16 in 6 files' });
    const kinds = document.getElementById(total.getAttribute('aria-controls')!)!;
    expect(total).toHaveAttribute('aria-expanded', 'false');
    expect(kinds).toHaveClass('invisible');
    fireEvent.click(total);
    expect(total).toHaveAttribute('aria-expanded', 'true');
    expect(kinds).not.toHaveClass('invisible');
    expect(within(kinds).getAllByRole('listitem').map((kind) => kind.textContent)).toEqual(['Code+55−14', 'Tests+125']);
    fireEvent.click(total);
    expect(kinds).toHaveClass('invisible');
  });

  it('should_only_give_the_total_when_it_is_all_of_one_kind', async () => {
    showFacts({ groups: [FACTS.groups![0]], files: 1, additions: 55, deletions: 14 });
    expect(await screen.findByText(/in 1 file/)).toHaveTextContent('+55 −14 in 1 file');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('should_give_the_total_when_the_files_are_not_all_known', async () => {
    showFacts({ groups: null, files: 340 });
    expect(await screen.findByText(/in 340 files/)).toHaveTextContent('+191 −16 in 340 files');
  });

  const failed: PullRequestCheck = { ...passed('Backend tests', 60), outcome: 'failed' };
  it.each<[string, PullRequestEvent, string]>([
    ['passed', { kind: 'checks', at: ago(2), total: 2, checks: [passed('Backend tests', 219), passed('Frontend', 61)] }, 'Both checks passedBackend tests, 3 min 39 s · Frontend, 1 min 1 s'],
    ['runs', { kind: 'checks', at: ago(2), total: 1, checks: [{ name: 'Backend tests', outcome: 'running', startedAt: ago(2), completedAt: null }] }, 'Checks runningBackend tests'],
    ['failed', { kind: 'checks', at: ago(2), total: 2, checks: [passed('Lint', 5), failed] }, 'Backend tests failedAfter 1 min'],
    ['was_merged', { kind: 'merged', at: ago(2), who: 'nina' }, 'Merged into mainnina'],
    ['has_to_change', { kind: 'changes', at: ago(2), who: 'leo', text: '**Rename** it' }, 'leo asked for changesRename it'],
    ['has_a_comment', { kind: 'comment', at: ago(2), who: 'leo', text: 'Nice' }, 'leo commentedNice'],
  ])('should_tell_that_it_%s', async (_name, event, text) => {
    showFacts({ activity: [event, opened] });
    const [first, last] = within(await screen.findByTestId('pull-request-activity')).getAllByRole('listitem');
    expect(first).toHaveTextContent(text);
    expect(last).toHaveTextContent('nina opened #7feat/export · 1 commit');
  });

  it('should_show_the_text_of_github_as_text', async () => {
    const { container } = showFacts({
      activity: [{ kind: 'comment', at: ago(2), who: '<b>x</b>', text: '<img src=x onerror=alert(1)>' }, { kind: 'commit', at: ago(3), text: '<script>alert(1)</script>' }],
    });
    await screen.findByTestId('pull-request-activity');
    expect(container.querySelector('img, script')).toBeNull();
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument();
  });

  it('should_show_the_last_things_and_the_rest_when_asked', async () => {
    showFacts({ activity: Array.from({ length: 8 }, (_, i) => ({ kind: 'commit' as const, at: ago(i), text: `Commit ${i}` })) });
    const list = await screen.findByTestId('pull-request-activity');
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show 3 more' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(8);
  });

  describe('the summary of the agent', () => {
    const before = (ms: number) => new Date(Date.parse(LAST.submittedAt) - ms).toISOString();
    const comment = (text: string, createdAt: string, memberId = 'm1') =>
      ({ id: text, author: 'Pam', text, type: 'note', createdAt, worker: { ...LAST, member: { id: memberId, name: 'Pam' } } }) as unknown as Comment;

    it('should_be_what_it_wrote_when_it_delivered_and_not_another_note', async () => {
      showFacts({}, { ...TASK, comments: [comment('A progress note', before(60_000)), comment('Exports to CSV.', before(3)), comment('Of another', before(2), 'm2')] });
      expect(await screen.findByText('Exports to CSV.')).toBeInTheDocument();
      expect(screen.queryByText('A progress note')).toBeNull();
      expect(screen.queryByText('Of another')).toBeNull();
    });

    it('should_not_be_twice_when_the_review_already_says_it', async () => {
      const waitingFor = { kind: 'review' as const, member: null, from: { id: 'm1', name: 'Pam', agent: null }, text: 'Exports to CSV.', since: ago(5) };
      showFacts({}, { ...TASK, waitingFor, comments: [comment('Exports to CSV.', before(3))] });
      await screen.findByTestId('pull-request-pill');
      expect(screen.queryByText('Exports to CSV.')).toBeNull();
    });
  });

  describe('when it could not be read', () => {
    it.each<[PullRequestProblem['code'], RegExp]>([
      ['not-found', /GitHub does not find it/],
      ['no-access', /cannot read this repository/],
      ['key-refused', /does not accept the key/],
      ['unreachable', /GitHub is not answering/],
      ['limit', /no more requests/],
    ])('should_say_why_and_no_state_for_%s', async (code, text) => {
      show({ ...READ, readAt: null, problem: { code } });
      expect(await screen.findByText(text)).toHaveAttribute('role', 'status');
      expect(screen.queryByTestId('pull-request-pill')).toBeNull();
      expect(screen.queryByTestId('pull-request-activity')).toBeNull();
      expect(screen.getByRole('link', { name: '#7 on GitHub' })).toBeInTheDocument();
    });

    it('should_not_say_that_another_site_is_github', async () => {
      const prUrl = 'https://gitlab.com/a/b/-/merge_requests/3';
      show({ url: prUrl, number: null, readAt: null, problem: { code: 'not-github' } }, { ...TASK, prUrl, lastWorker: { ...LAST, pr: { url: prUrl, number: 3 } } });
      expect(await screen.findByText(/Prism only reads pull requests of GitHub/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '#3' })).toHaveAttribute('href', prUrl);
    });

    it('should_say_from_when_is_what_it_shows', async () => {
      show({ ...READ, ...FACTS, readAt: ago(40), problem: { code: 'unreachable' } });
      expect(await screen.findByText('What you see is from 40 min ago.')).toBeInTheDocument();
      // Not where a screen reader would say it again every minute.
      expect(screen.getByRole('status')).toHaveTextContent(/^GitHub is not answering. Prism will try again.$/);
      expect(screen.getByTestId('pull-request-pill')).toHaveTextContent('Checks passed');
    });

    it.each([[false, 'Nothing tests it on GitHub.'], [null, 'Prism could not read all its tests.']])('should_tell_no_tests_from_unknown_ones_%s', async (hasChecks, text) => {
      showFacts({ status: 'open', hasChecks });
      expect(await screen.findByText(text)).toBeInTheDocument();
    });

    it('should_not_say_all_passed_when_there_may_be_more', async () => {
      showFacts({ status: 'open', hasChecks: null, activity: [{ kind: 'checks', at: ago(2), total: 2, checks: [passed('Lint', 5), passed('Tests', 9)] }] });
      expect(await screen.findByText('2 checks passed')).toBeInTheDocument();
    });

    it('should_say_that_prism_itself_did_not_answer', async () => {
      vi.mocked(api.getPullRequest).mockRejectedValue(new Error('no'));
      render(<PullRequestPanel task={TASK} spaceId="s1" />);
      expect(await screen.findByText(/Prism could not load it/)).toBeInTheDocument();
    });
  });
});
