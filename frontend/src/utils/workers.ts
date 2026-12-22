/**
 * How an external agent on an issue reads: its state in words, the tone of its harness and
 * how long ago it gave a sign.
 */

import type { Worker, WorkerHarnessId, WorkerIdentity } from '@/types';

/** A claim that stays this long without a sign, while the agent works, is quiet. */
export const STALE_AFTER_MS = 10 * 60_000;

export type WorkerView = 'working' | 'blocked' | 'stale';

/** Words for each state: the chip never tells it by colour alone. A blocked agent waits for a person. */
export const WORKER_STATE_TEXT: Record<WorkerView, string> = {
  working: 'Working',
  blocked: 'Waiting for you',
  stale: 'No signal',
};

/** Tone of the words of each state. */
export const WORKER_STATE_TONE: Record<WorkerView, string> = {
  working: 'text-text-secondary',
  blocked: 'text-warning-on',
  stale: 'text-text-tertiary',
};

/** «Waiting for you: <reason>» for a blocked agent, else the state in words. */
export const workerStateLine = (worker: Pick<Worker, 'blockReason'>, view: WorkerView) =>
  view === 'blocked' && worker.blockReason ? `${WORKER_STATE_TEXT.blocked}: ${worker.blockReason}` : WORKER_STATE_TEXT[view];

/** The state to show. Only a working agent can be quiet: one that waits for a person is expected to be. */
export function workerView(worker: Pick<Worker, 'state' | 'lastSeenAt'>, now = Date.now()): WorkerView {
  if (worker.state !== 'working') return worker.state;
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
