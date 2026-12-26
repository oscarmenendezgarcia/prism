/**
 * The harnesses an external agent can work from, and how the board names them. It is what a
 * member declares when making an agent token: Prism cannot verify it.
 *
 * Not to be mixed with utils/agents.js, which is about the CLIs Prism itself launches.
 */

'use strict';

const DEFAULT_HARNESSES = [
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'codex',       label: 'Codex' },
  { id: 'opencode',    label: 'OpenCode' },
  { id: 'pi',          label: 'pi' },
  { id: 'hermes',      label: 'Hermes' },
  { id: 'codync',      label: 'Codync' },
  { id: 'cursor',      label: 'Cursor' },
  { id: 'gemini',      label: 'Gemini CLI' },
];

const OTHER = { id: 'other', label: 'Other' };

/**
 * More harnesses this installation knows, from PRISM_HARNESSES: «id:Label» separated by commas,
 * such as «aider:Aider,goose:Goose». An id is lowercase letters, digits and dashes.
 */
function extraHarnesses(env = process.env.PRISM_HARNESSES) {
  if (!env) return [];
  return String(env).split(',').map((entry) => {
    const [id, ...rest] = entry.split(':');
    const clean = id.trim().toLowerCase();
    const label = rest.join(':').trim() || clean;
    return /^[a-z0-9][a-z0-9-]{0,39}$/.test(clean) ? { id: clean, label: label.slice(0, 40) } : null;
  }).filter(Boolean);
}

/** The ones we know, those of this installation, and «Other» last for any other. */
function workerHarnesses() {
  const list = [...DEFAULT_HARNESSES];
  for (const extra of extraHarnesses()) {
    const taken = [...list, OTHER].some((h) => h.id === extra.id || h.label.toLowerCase() === extra.label.toLowerCase());
    if (!taken) list.push(extra);
  }
  return [...list, OTHER];
}

const isWorkerHarness = (id) => workerHarnesses().some((harness) => harness.id === id);

/** @returns {string} The name to show, or the id itself if it is not one we know. */
const harnessLabel = (id) => workerHarnesses().find((harness) => harness.id === id)?.label ?? String(id ?? '');

/**
 * The harness an assignee names, by id or name in any case: an issue assigned to «Codex» is
 * for whoever works from Codex to take. «Other» is not one: it names nobody in particular.
 *
 * @returns {{ id: string, label: string }|null}
 */
function harnessOfAssignee(name) {
  if (typeof name !== 'string') return null;
  const clean = name.trim().toLowerCase();
  if (!clean) return null;
  return workerHarnesses().find((h) => h.id !== OTHER.id && (h.id === clean || h.label.toLowerCase() === clean)) ?? null;
}

/**
 * What is kept of who worked, wherever it is shown: not the token it came with.
 *
 * @param {{ harness: string, member: { id: string, name: string }, model?: string|null, label?: string|null }} worker
 */
function workerSnapshot({ harness, member, model = null, label = null }) {
  return { harness, harnessLabel: harnessLabel(harness), member: { id: member.id, name: member.name }, model: model ?? null, label: label ?? null };
}

module.exports = { workerSnapshot, workerHarnesses, extraHarnesses, isWorkerHarness, harnessLabel, harnessOfAssignee };
