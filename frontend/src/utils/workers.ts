/**
 * How an external agent on an issue reads: its state in words, the tone of its harness and
 * how long ago it gave a sign.
 */

import type { Task, Worker, WorkerHarnessId, WorkerIdentity } from '@/types';
import { formatRelativeTime } from '@/utils/formatRelativeTime';

/** An agent that works and stays this long without a sign reads as when it was last seen: before Prism counts it as quiet, and others may take its issue. */
export const STALE_AFTER_MS = 10 * 60_000;

/** blocked waits for an answer; answered has it and did not go on yet; paused waits for a process. */
export type WorkerView = 'working' | 'blocked' | 'answered' | 'paused' | 'stale';

/** When an agent last gave a sign. */
export const lastSeen = ({ lastSeenAt }: Pick<Worker, 'lastSeenAt'>, now: number) => `Last seen ${formatRelativeTime(lastSeenAt, now)}`;

/** Words for each state: the chip never tells it by colour alone. Whom or what it waits for is in waits.ts. */
const STATE_TEXT = { working: 'Working', blocked: 'Waiting for an answer', answered: 'Answered, not resumed yet', paused: 'Waiting' };

/** The state in words. Of a quiet agent, all that is known is when it was last seen. */
export const workerStateText = (view: WorkerView, worker: Pick<Worker, 'lastSeenAt'>, now: number) => (view === 'stale' ? lastSeen(worker, now) : STATE_TEXT[view]);

/** Tone of the words of each state. */
export const WORKER_STATE_TONE: Record<WorkerView, string> = {
  working: 'text-text-secondary',
  blocked: 'text-warning-on',
  answered: 'text-text-secondary',
  paused: 'text-text-secondary',
  stale: 'text-text-tertiary',
};

/** The dot of each state. */
export const WORKER_STATE_DOT: Record<WorkerView, string> = {
  working: 'bg-success-dot motion-safe:animate-run-pulse',
  blocked: 'bg-warning',
  answered: 'bg-text-tertiary',
  paused: 'bg-text-tertiary',
  stale: 'border-[1.5px] border-text-tertiary',
};

/**
 * The state to show. Only a working agent can be quiet: one that waits is expected to be. Its claim
 * stays blocked until it goes on, so what it waits for says whether it was answered.
 */
export function workerView(worker: Pick<Worker, 'state' | 'lastSeenAt'>, wait: Task['waitingFor'], now: number): WorkerView {
  if (worker.state === 'blocked') {
    if (wait?.kind === 'process') return 'paused';
    return wait?.kind === 'answered' ? 'answered' : 'blocked';
  }
  if (worker.state === 'quiet') return 'stale';
  const seen = Date.parse(worker.lastSeenAt);
  return Number.isFinite(seen) && now - seen > STALE_AFTER_MS ? 'stale' : 'working';
}

/** The monogram of each harness, on its own tone: the only colour that tells one from another. */
export const HARNESS_TONES: Record<WorkerHarnessId, { mark: string; className: string }> = {
  'claude-code': { mark: 'C', className: 'bg-harness-claude-code' },
  codex:         { mark: 'X', className: 'bg-harness-codex' },
  pi:            { mark: 'π', className: 'bg-harness-pi' },
  opencode:      { mark: 'O', className: 'bg-harness-opencode' },
  hermes:        { mark: 'H', className: 'bg-harness-hermes' },
  codync:        { mark: 'Y', className: 'bg-harness-codync' },
  cursor:        { mark: 'Cu', className: 'bg-harness-cursor' },
  gemini:        { mark: 'G', className: 'bg-harness-gemini' },
  other:         { mark: '?', className: 'bg-harness-other' },
};

/** White ink on every monogram: the tones are all deep, so one ink reads on all of them. */
export const MARK_INK = 'text-harness-ink';

/** How the board names each harness, for a filter token before the list of them has loaded. */
export const HARNESS_NAMES: Record<WorkerHarnessId, string> = {
  'claude-code': 'Claude Code', codex: 'Codex', opencode: 'OpenCode', pi: 'pi', hermes: 'Hermes',
  codync: 'Codync', cursor: 'Cursor', gemini: 'Gemini CLI', other: 'Other',
};

/** «Codex · Pam». */
export const workerName = (who: Pick<WorkerIdentity, 'harnessLabel' | 'member'>) => `${who.harnessLabel} · ${who.member.name}`;

/** For a tooltip: who, which model and agent, and since when. */
export function workerTitle(who: WorkerIdentity, extra: string[] = []): string {
  return [workerName(who), who.label, who.model, ...extra].filter(Boolean).join('\n');
}
