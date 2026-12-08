/**
 * How an external agent on an issue reads: its state in words, the tone of its harness and
 * how long ago it gave a sign.
 */
/** A claim that stays this long without a sign, while the agent works, is quiet. */
export const STALE_AFTER_MS = 10 * 60_000;
/** Words for each state: the chip never tells it by colour alone. A blocked agent waits for a person. */
export const WORKER_STATE_TEXT = {
    working: 'Working',
    blocked: 'Waiting for you',
    stale: 'No signal',
};
/** Tone of the words of each state. */
export const WORKER_STATE_TONE = {
    working: 'text-text-secondary',
    blocked: 'text-warning-on',
    stale: 'text-text-tertiary',
};
/** «Waiting for you: <reason>» for a blocked agent, else the state in words. */
export const workerStateLine = (worker, view) => view === 'blocked' && worker.blockReason ? `${WORKER_STATE_TEXT.blocked}: ${worker.blockReason}` : WORKER_STATE_TEXT[view];
/** The state to show. Only a working agent can be quiet: one that waits for a person is expected to be. */
export function workerView(worker, now = Date.now()) {
    if (worker.state !== 'working')
        return worker.state;
    const seen = Date.parse(worker.lastSeenAt);
    return Number.isFinite(seen) && now - seen > STALE_AFTER_MS ? 'stale' : 'working';
}
/** The monogram of each harness, on its own tone: the only colour that tells one from another. */
export const HARNESS_TONES = {
    'claude-code': { mark: 'C', className: 'bg-[#E8875A]' },
    codex: { mark: 'X', className: 'bg-[#9AA4B2]' },
    pi: { mark: 'π', className: 'bg-[#5FB3C9]' },
    opencode: { mark: 'O', className: 'bg-[#A78BFA]' },
    hermes: { mark: 'H', className: 'bg-[#E2B341]' },
    codync: { mark: 'Y', className: 'bg-[#4FC08D]' },
    cursor: { mark: 'Cu', className: 'bg-[#C9CED6]' },
    gemini: { mark: 'G', className: 'bg-[#7BA7F0]' },
    other: { mark: '?', className: 'bg-[#B8B8C4]' },
};
/** Dark ink on every monogram: the tones are all light, so one ink reads on all of them. */
export const MARK_INK = 'text-[#0A0A0F]';
/** How the board names each harness, for a filter token before the list of them has loaded. */
export const HARNESS_NAMES = {
    'claude-code': 'Claude Code', codex: 'Codex', opencode: 'OpenCode', pi: 'pi', hermes: 'Hermes',
    codync: 'Codync', cursor: 'Cursor', gemini: 'Gemini CLI', other: 'Other',
};
/** «Codex · Pam». */
export const workerName = (who) => `${who.harnessLabel} · ${who.member.name}`;
/** For a tooltip: who, which model and agent, and since when. */
export function workerTitle(who, extra = []) {
    return [workerName(who), who.label, who.model, ...extra].filter(Boolean).join('\n');
}
