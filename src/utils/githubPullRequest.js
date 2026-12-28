/**
 * What Prism keeps of a pull request of GitHub and what it says of it, from the answers of its API.
 * Nothing here asks for anything. Every text is of whoever wrote it there: one line of plain text,
 * cut short, never to be read as HTML or as orders.
 */

'use strict';

const TEXT_MAX = 300;
/** How much of a comment is looked at for its first line. */
const BODY_MAX = 4000;
const EVENTS_MAX = 50;
const CHECKS_MAX = 50;

const ADDRESS = /^\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})\/pull\/([1-9]\d{0,9})(?:\/|$)/;

/**
 * The pull request an address is of. Only its names and its number are used, never the address.
 *
 * @param {string|null} url
 * @returns {{ owner: string, repo: string, number: number }|null} Null when it is not one of GitHub.
 */
function githubPullRequest(url) {
  if (!url || !URL.canParse(url)) return null;
  const { hostname, pathname } = new URL(url);
  const [, owner, repo, number] = (['github.com', 'www.github.com'].includes(hostname) && ADDRESS.exec(pathname)) || [];
  return owner && !/^\.+$/.test(repo) ? { owner, repo, number: Number(number) } : null;
}

/** The first line of a text, without what would hide or reorder it. */
function firstLine(text) {
  const visible = String(text ?? '').slice(0, BODY_MAX).replace(/<!--[\s\S]*?(?:-->|$)/g, '').replace(/[\u202a-\u202e\u2066-\u2069]/g, '');
  const line = visible.split(/[\r\n]+/).map((part) => part.replace(/[\s\p{Cc}]+/gu, ' ').trim()).find(Boolean) ?? '';
  return line.slice(0, TEXT_MAX);
}

const loginOf = (user) => firstLine(user?.login) || null;

// ---------------------------------------------------------------------------
// What is kept of each answer
// ---------------------------------------------------------------------------

/** GET /repos/:owner/:repo/pulls/:number */
const keepPull = (pull) => ({
  state: pull.merged ? 'merged' : pull.state === 'closed' ? 'closed' : 'open',
  isDraft: pull.draft === true,
  // For GitHub, nothing of its last commit failed or is running.
  isClean: pull.mergeable_state === 'clean',
  head: pull.head.sha,
  branch: firstLine(pull.head.ref),
  base: firstLine(pull.base.ref),
  openedBy: loginOf(pull.user),
  openedAt: pull.created_at,
  additions: pull.additions,
  deletions: pull.deletions,
  files: pull.changed_files,
  updatedAt: pull.updated_at,
});

const outcomeOf = (status, conclusion) => {
  if (status !== 'completed') return 'running';
  if (conclusion === 'success' || conclusion === 'neutral') return 'passed';
  if (conclusion === 'skipped') return 'skipped';
  return conclusion === 'cancelled' ? 'cancelled' : 'failed';
};

/** Only the last one of each counts: the ones before it were run again. Two may have the same name and not be the same. */
function lastOfEach(runs, keyOf, startOf) {
  const last = new Map();
  for (const run of runs) {
    const key = JSON.stringify(keyOf(run));
    if (!last.has(key) || String(startOf(run)) >= String(startOf(last.get(key)))) last.set(key, run);
  }
  return [...last.values()];
}

/** GET /repos/:owner/:repo/commits/:sha/check-runs */
const keepCheckRuns = ({ check_runs: runs }) => lastOfEach(runs, (run) => [run.check_suite?.id, run.name], (run) => run.started_at).map((run) => ({
  name: firstLine(run.name), outcome: outcomeOf(run.status, run.conclusion), startedAt: run.started_at, completedAt: run.completed_at,
}));

/** GET /repos/:owner/:repo/actions/runs?head_sha=:sha: the same by workflow, for a key that cannot read the checks. */
const keepWorkflowRuns = ({ workflow_runs: runs }) => lastOfEach(runs, (run) => [run.workflow_id, run.event], (run) => run.run_started_at).map((run) => ({
  name: firstLine(run.name), outcome: outcomeOf(run.status, run.conclusion), startedAt: run.run_started_at, completedAt: run.status === 'completed' ? run.updated_at : null,
}));

/** GET /repos/:owner/:repo/commits/:sha/status: what other services say of a commit, the last of each. */
const keepStatuses = ({ statuses }) => statuses.map((status) => ({
  name: firstLine(status.context), outcome: { pending: 'running', success: 'passed' }[status.state] ?? 'failed', startedAt: null,
  completedAt: status.state === 'pending' ? null : status.updated_at,
}));

const TESTS = /(?:^|\/)(?:tests?|__tests__|specs?|e2e|cypress)\/|[._-](?:test|spec)\.[^/]+$|_test\.[^/]+$|(?:^|\/)test_[^/]+$/i;
const DOCS = /\.(?:md|mdx|markdown|rst|adoc|txt)$|(?:^|\/)docs?\//i;
const groupOf = (path) => (TESTS.test(path) ? 'tests' : DOCS.test(path) ? 'docs' : 'code');

/** GET /repos/:owner/:repo/pulls/:number/files: how much changes of each kind. Null when they are not all there. */
function keepFiles(files, total) {
  if (files.length < total) return null;
  return ['code', 'tests', 'docs'].flatMap((name) => {
    const own = files.filter((file) => groupOf(file.filename) === name);
    const sum = (field) => own.reduce((all, file) => all + file[field], 0);
    return own.length > 0 ? [{ name, files: own.length, additions: sum('additions'), deletions: sum('deletions') }] : [];
  });
}

const REVIEWS = { approved: 'approved', changes_requested: 'changes', commented: 'reviewed', dismissed: 'dismissed' };

/** An event of a pull request, or nothing if Prism does not tell it. */
function keepEvent(event) {
  const who = loginOf(event.actor ?? event.user);
  switch (event.event) {
    case 'committed': return [{ kind: 'commit', at: event.committer.date, text: firstLine(event.message) }];
    // A review that only carries notes on lines has no text of its own.
    case 'reviewed': return REVIEWS[event.state] ? [{ kind: REVIEWS[event.state], at: event.submitted_at, who, text: firstLine(event.body) }] : [];
    case 'commented': return [{ kind: 'comment', at: event.created_at, who, text: firstLine(event.body) }];
    case 'merged': case 'closed': case 'reopened': return [{ kind: event.event, at: event.created_at, who }];
    default: return [];
  }
}

/** GET /repos/:owner/:repo/issues/:number/timeline, the last page of it. */
const keepEvents = (events) => events.flatMap(keepEvent);

// ---------------------------------------------------------------------------
// What is said of it
// ---------------------------------------------------------------------------

/**
 * What is known of the tests of its last commit, leaving out those that did not have to run. They
 * come from two places, and one that could not be read, or not to its end, may have more. So may the
 * workflows, which are not all the checks there are, unless GitHub says that the commit is clean.
 *
 * @returns {{ ran: object[], isAll: boolean }}
 */
function checksOf({ pull, checks, workflows, statuses }) {
  const known = [checks?.data ? checks : workflows, statuses].filter((part) => part?.of === pull.data.head && part.data);
  return { ran: known.flatMap((part) => part.data).filter((check) => check.outcome !== 'skipped'), isAll: known.length === 2 && !known.some((part) => part.isCut) && Boolean(checks?.data || pull.data.isClean) };
}

const isFailure = ({ outcome }) => outcome === 'failed' || outcome === 'cancelled';

/** Whether someone's last word on it is that it has to change. */
function asksForChanges(events) {
  const last = new Map();
  for (const { kind, who } of events ?? []) if (['approved', 'changes', 'dismissed'].includes(kind)) last.set(who, kind);
  return [...last.values()].includes('changes');
}

function statusOf({ pull: { data: pull }, events }, { ran, isAll }) {
  if (pull.state !== 'open') return pull.state;
  // One that failed is known before the rest finish.
  if (ran.some(isFailure)) return 'failing';
  if (ran.some((check) => check.outcome === 'running')) return 'running';
  if (asksForChanges(events?.data)) return 'changes';
  if (pull.isDraft) return 'draft';
  // Only with nothing left to read: there may be a test that failed, or someone who asked for changes.
  return ran.length > 0 && isAll && events?.data && !events.isCut ? 'ready' : 'open';
}

/**
 * What a card says of a pull request: numbers and names of ours, none of its texts.
 *
 * @param {object} parts - What was kept of each answer, as `{ of, data, isCut }`: `pull`, `checks`, `workflows`, `statuses`, `events` and `groups`.
 * @returns {{ status: string, failing: number, files: number }} status: `open` (it has no tests, or Prism
 *   could not read it all), `draft`, `running`, `failing`, `changes`, `ready`, `merged` or `closed`.
 */
function cardOf(parts) {
  const checks = checksOf(parts);
  return {
    status: statusOf(parts, checks),
    failing: checks.ran.filter(isFailure).length,
    files: parts.pull.data.files,
  };
}

const latest = (times) => times.filter(Boolean).sort().at(-1) ?? null;

/** The tests of the last commit, as one more thing that happened to it. */
function checksEvent({ ran }) {
  if (ran.length === 0) return [];
  const isRunning = ran.some((check) => check.outcome === 'running');
  const times = isRunning ? ran.map((check) => check.startedAt) : ran.map((check) => check.completedAt);
  return [{ kind: 'checks', at: latest(times), checks: ran.slice(0, CHECKS_MAX), total: ran.length }];
}

/** What happened to it, the last first. What it was opened with goes in one line. */
function activityOf(parts) {
  const pull = parts.pull.data;
  const events = parts.events?.data ?? [];
  const isMerged = pull.state === 'merged';
  const before = events.filter((event) => event.kind === 'commit' && event.at <= pull.openedAt);
  const after = events.filter((event) => !before.includes(event) && !(isMerged && event.kind === 'closed'));
  const opened = { kind: 'opened', at: pull.openedAt, who: pull.openedBy, commits: before.length };
  const all = [opened, ...after, ...checksEvent(checksOf(parts))];
  // In the order they came when the time is the same: a merge is after what it merges.
  return all.map((event, i) => [event, i]).sort(([a, i], [b, j]) => String(b.at ?? '').localeCompare(String(a.at ?? '')) || j - i).map(([event]) => event).slice(0, EVENTS_MAX);
}

/** All that the detail of an issue says of its pull request. */
function detailOf(parts) {
  const pull = parts.pull.data;
  const { ran, isAll } = checksOf(parts);
  return {
    ...cardOf(parts),
    branch: pull.branch, base: pull.base, additions: pull.additions, deletions: pull.deletions,
    /** By kind, when all its files are known. */
    groups: parts.groups?.of === pull.head ? parts.groups.data : null,
    /** Null when there may be some that Prism could not read. */
    hasChecks: isAll ? ran.length > 0 : null,
    activity: activityOf(parts),
  };
}

module.exports = { cardOf, detailOf, githubPullRequest, keepCheckRuns, keepEvents, keepFiles, keepPull, keepStatuses, keepWorkflowRuns };
