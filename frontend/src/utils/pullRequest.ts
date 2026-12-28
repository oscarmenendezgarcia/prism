/**
 * How the pull request of an issue reads: its state in words and colour, its tests, and why Prism
 * could not read it.
 */

import type { Comment, LastWorker, PullRequestCheck, PullRequestProblem, PullRequestState } from '@/types';
import { formatRelativeTime } from '@/utils/formatRelativeTime';

const NEUTRAL = 'bg-surface-variant text-text-secondary';

/** The state of each, never by its colour alone. */
const LOOKS: Record<PullRequestState['status'], { label: string; icon: string; tone: string }> = {
  running: { label: 'Tests running', icon: 'schedule', tone: 'bg-info-container text-info-on' },
  failing: { label: 'Failing', icon: 'close', tone: 'bg-error-container text-error' },
  changes: { label: 'Changes requested', icon: 'undo', tone: 'bg-warning-container text-warning-on' },
  ready: { label: 'Ready to review', icon: 'check', tone: 'bg-success-container text-success' },
  merged: { label: 'Merged', icon: 'call_merge', tone: 'bg-primary-container text-on-primary-container' },
  open: { label: 'Open', icon: 'adjust', tone: NEUTRAL },
  draft: { label: 'Draft', icon: 'edit', tone: NEUTRAL },
  closed: { label: 'Closed', icon: 'block', tone: NEUTRAL },
};

export function pullRequestLook({ status, failing }: PullRequestState) {
  const look = LOOKS[status];
  return status === 'failing' ? { ...look, label: `${failing} ${failing === 1 ? 'check' : 'checks'} failing` } : look;
}

export const filesText = (files: number) => `${files} ${files === 1 ? 'file' : 'files'}`;

/** «3 min 39 s». Empty when it is not known. */
function lasted({ startedAt, completedAt }: PullRequestCheck): string {
  const seconds = Math.round((Date.parse(completedAt ?? '') - Date.parse(startedAt ?? '')) / 1000);
  if (!(seconds > 0)) return '';
  const minutes = Math.floor(seconds / 60);
  return [minutes && `${minutes} min`, seconds % 60 && `${seconds % 60} s`].filter(Boolean).join(' ');
}

const NAMES_MAX = 4;

/** «Backend tests, 3 min 39 s · Frontend build & tests, 1 min 1 s». */
function namesOf(checks: PullRequestCheck[], total = checks.length): string {
  const names = checks.slice(0, NAMES_MAX).map((check) => [check.name, lasted(check)].filter(Boolean).join(', '));
  return [...names, total > NAMES_MAX && `${total - NAMES_MAX} more`].filter(Boolean).join(' · ');
}

const VERBS = { failed: 'failed', cancelled: 'was cancelled' };

/** What the tests of the last commit say: a name to stress when there is one, the rest of the sentence, and which they are. `isAll`: there are no others. */
export function checksLine(checks: PullRequestCheck[], total: number, isAll: boolean): { state: 'running' | 'failed' | 'passed'; name?: string; text: string; detail: string } {
  const failed = checks.filter((check) => check.outcome === 'failed' || check.outcome === 'cancelled');
  if (failed.length === 1) {
    const [{ name, outcome }] = failed;
    return { state: 'failed', name, text: VERBS[outcome as keyof typeof VERBS], detail: lasted(failed[0]) && `After ${lasted(failed[0])}` };
  }
  if (failed.length > 1) return { state: 'failed', text: `${failed.length} checks failed`, detail: namesOf(failed) };
  const running = checks.filter((check) => check.outcome === 'running');
  if (running.length > 0) return { state: 'running', text: 'Checks running', detail: running.map((check) => check.name).slice(0, NAMES_MAX).join(' · ') };
  const text = total === 1 ? '1 check passed' : !isAll ? `${total} checks passed` : total === 2 ? 'Both checks passed' : `All ${total} checks passed`;
  return { state: 'passed', text, detail: namesOf(checks, total) };
}

const PROBLEMS: Record<Exclude<PullRequestProblem['code'], 'limit'>, string> = {
  'not-found': 'GitHub does not find it. If its repository is private, whoever runs this Prism has to give it a key that can read it.',
  'no-access': 'The GitHub key of this Prism cannot read this repository.',
  'key-refused': 'GitHub does not accept the key of this Prism, which may have expired. Whoever runs it can change it.',
  'not-github': 'Prism only reads pull requests of GitHub: open it to see how it is going.',
  unreachable: 'GitHub is not answering. Prism will try again.',
};

/** Why Prism could not read it, and from when is what it shows, if it shows anything. */
export function problemText({ code, until }: PullRequestProblem, readAt: string | null, now: number): string {
  const time = until && new Date(until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const why = code === 'limit' ? `GitHub takes no more requests from this Prism${time ? ` until ${time}` : ' for now'}.` : PROBLEMS[code];
  return readAt ? `${why} What you see is from ${formatRelativeTime(readAt, now)}.` : why;
}

/** The server writes the summary of a delivery and the delivery in one go, some milliseconds apart. */
const SAME_DELIVERY_MS = 1000;

/** What the agent wrote when it delivered, which stays among the comments. */
export function deliverySummary(comments: Comment[], lastWorker: LastWorker | null | undefined): string | null {
  if (!lastWorker) return null;
  const delivered = Date.parse(lastWorker.submittedAt);
  const summary = [...comments].reverse().find(({ worker, createdAt }) => {
    const before = delivered - Date.parse(createdAt);
    return worker?.member.id === lastWorker.member.id && before >= 0 && before < SAME_DELIVERY_MS;
  });
  return summary?.text ?? null;
}
