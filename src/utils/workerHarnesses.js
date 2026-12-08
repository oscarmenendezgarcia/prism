/**
 * The harnesses an external agent can work from, and how the board names them. It is what a
 * member declares when making an agent token: Prism cannot verify it.
 *
 * Not to be mixed with utils/agents.js, which is about the CLIs Prism itself launches.
 */

'use strict';

const WORKER_HARNESSES = [
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'codex',       label: 'Codex' },
  { id: 'opencode',    label: 'OpenCode' },
  { id: 'pi',          label: 'pi' },
  { id: 'hermes',      label: 'Hermes' },
  { id: 'codync',      label: 'Codync' },
  { id: 'cursor',      label: 'Cursor' },
  { id: 'gemini',      label: 'Gemini CLI' },
  { id: 'other',       label: 'Otro' },
];

const WORKER_HARNESS_IDS = WORKER_HARNESSES.map((harness) => harness.id);

const isWorkerHarness = (id) => WORKER_HARNESS_IDS.includes(id);

/** @returns {string} The name to show, or the id itself if it is not one we know. */
const harnessLabel = (id) => WORKER_HARNESSES.find((harness) => harness.id === id)?.label ?? String(id ?? '');

/**
 * What is kept of who worked, wherever it is shown: not the token it came with.
 *
 * @param {{ harness: string, member: { id: string, name: string }, model?: string|null, label?: string|null }} worker
 */
function workerSnapshot({ harness, member, model = null, label = null }) {
  return { harness, harnessLabel: harnessLabel(harness), member: { id: member.id, name: member.name }, model: model ?? null, label: label ?? null };
}

module.exports = { workerSnapshot, WORKER_HARNESSES, WORKER_HARNESS_IDS, isWorkerHarness, harnessLabel };
