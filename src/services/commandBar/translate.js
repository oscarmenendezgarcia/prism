/**
 * Prism — from what prism-2b answers to a phrase, to an action of Prism, checked.
 *
 * The model speaks its own vocabulary (docs/command-bar-contract.md, «Interpretar»): one JSON
 * line with an `action` and a `confidence`. This turns it into a call to one of the tools of
 * ALLOWED (src/services/commandBarTools.js), with what it names (a task, a person, a status)
 * resolved against the space. Nothing here runs the call: it is only a suggestion.
 */

'use strict';

const { ALLOWED, commandBarTools } = require('../commandBarTools');

const CONFIDENCES = ['high', 'medium', 'low'];

/** The fields each action of the model may have, besides `action` and `confidence`. */
const MODEL_FIELDS = {
  create_task: { required: ['title', 'type'], optional: ['description', 'priority', 'labels', 'assignee'] },
  tag_task:    { required: ['ref', 'labels'], optional: ['mode'] },
  assign_task: { required: ['ref', 'assignee'], optional: [] },
  move_task:   { required: ['ref', 'to'], optional: [] },
  find_issues: { required: [], optional: ['filters'] },
  add_comment: { required: ['ref', 'text'], optional: ['type'] },
  clarify:     { required: ['question'], optional: [] },
  none:        { required: [], optional: [] },
};

const STRING_FIELDS = ['title', 'type', 'description', 'priority', 'assignee', 'ref', 'to', 'text', 'question'];

/** A key such as PRIS-112, as the router reads them. */
const KEY = /^[A-Za-z][A-Za-z0-9]{1,9}-\d+$/;

/** For comparing what people write: no case, no accents. */
const fold = (text) => String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/**
 * What people put before the task they mean («la de migrar…»), dropped from the start of a ref
 * before matching titles, again and again while one is there. Written folded, and tried in this
 * order, so «la tarea de» goes whole and not as «la» + «tarea de». Articles alone go too.
 */
const REF_LEADS = Object.freeze([
  'la tarea de', 'la tarea que', 'la tarea', 'the task', 'la de', 'el de', 'lo de', 'la que', 'el que',
  'los', 'las', 'el', 'la', 'lo', 'unos', 'unas', 'un', 'una', 'the', 'an', 'a',
]);

/**
 * Words that say nothing about which task (articles, prepositions, conjunctions, «tarea»), in
 * Spanish and English, folded. Matching by words leaves them out of the ref.
 */
const STOP_WORDS = Object.freeze([
  // es: artículos y contracciones
  'el', 'la', 'los', 'las', 'lo', 'un', 'una', 'unos', 'unas', 'al', 'del',
  // es: preposiciones
  'a', 'ante', 'bajo', 'con', 'contra', 'de', 'desde', 'durante', 'en', 'entre', 'hacia', 'hasta',
  'mediante', 'para', 'por', 'segun', 'sin', 'sobre', 'tras',
  // es: conjunciones
  'y', 'e', 'o', 'u', 'ni', 'que', 'pero', 'sino', 'si', 'como',
  // en: artículos, preposiciones, conjunciones
  'the', 'an', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'from', 'into', 'about', 'as',
  'and', 'or', 'nor', 'but', 'if', 'that',
  // la tarea misma
  'tarea', 'tareas', 'task', 'tasks',
]);
const STOP = new Set(STOP_WORDS);

/** At least this many words that say something, for matching by words: one alone matches too much. */
const MIN_WORDS = 2;

/** The ref without what goes before the task: «la de migrar el estado» → «migrar el estado». Folded. */
function stripLeads(ref) {
  let text = fold(ref).replace(/\s+/g, ' ');
  for (let changed = true; changed;) {
    changed = false;
    for (const lead of REF_LEADS) {
      if (text === lead || text.startsWith(`${lead} `)) {
        text = text.slice(lead.length).trim();
        changed = true;
        break;
      }
    }
  }
  return text;
}

/** The words of a text, folded, split on what is neither letter nor digit. */
const wordsOf = (text) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** When several issues match, the most that are offered to choose from. */
const MAX_CANDIDATES = 8;

const invalid = (reason) => ({ result: 'invalid', reason });
/** What the space does not have, for the log (reason) and for whoever tells the person (problem). */
const unresolved = ({ reason, problem }) => ({ result: 'unresolved', reason, problem });

const noPerson = (said) => ({ reason: `«${said}» is not on the team.`, problem: { kind: 'no_person', said } });
const noStatus = (said) => ({ reason: `This space has no status «${said}».`, problem: { kind: 'no_status', said } });
/** Without `said` when it is the model that named it: the person would not know what it is. */
const noIssue = (reason, said = null) => ({ reason, problem: { kind: 'no_issue', said } });

/**
 * Read the model's answer: one JSON object of the vocabulary above, nothing else.
 *
 * @param {string} raw
 * @returns {{ ok: true, output: object } | { ok: false, reason: string }}
 */
function parseModelOutput(raw) {
  let output;
  try {
    output = JSON.parse(String(raw ?? '').trim());
  } catch {
    return { ok: false, reason: 'The model did not answer one JSON object.' };
  }
  if (!output || typeof output !== 'object' || Array.isArray(output)) return { ok: false, reason: 'The model did not answer one JSON object.' };
  const fields = Object.hasOwn(MODEL_FIELDS, output.action) ? MODEL_FIELDS[output.action] : null;
  if (!fields) return { ok: false, reason: `Unknown action: ${JSON.stringify(output.action)}.` };
  if (!CONFIDENCES.includes(output.confidence)) return { ok: false, reason: `Unknown confidence: ${JSON.stringify(output.confidence)}.` };
  const allowed = new Set(['action', 'confidence', ...fields.required, ...fields.optional]);
  const extra = Object.keys(output).filter((key) => !allowed.has(key));
  if (extra.length) return { ok: false, reason: `${output.action} does not take ${extra.join(', ')}.` };
  const missing = fields.required.filter((key) => output[key] === undefined);
  if (missing.length) return { ok: false, reason: `${output.action} needs ${missing.join(', ')}.` };
  for (const key of STRING_FIELDS) {
    if (output[key] !== undefined && (typeof output[key] !== 'string' || !output[key].trim())) return { ok: false, reason: `${key} must be text.` };
  }
  if (output.labels !== undefined && (!Array.isArray(output.labels) || output.labels.some((l) => typeof l !== 'string'))) {
    return { ok: false, reason: 'labels must be a list of text.' };
  }
  if (output.mode !== undefined && output.mode !== 'replace') return { ok: false, reason: `Unknown mode: ${JSON.stringify(output.mode)}.` };
  if (output.filters !== undefined && (!output.filters || typeof output.filters !== 'object' || Array.isArray(output.filters))) {
    return { ok: false, reason: 'filters must be an object.' };
  }
  return { ok: true, output };
}

/** Whether a value fits a field of the served schema: types, enums and sizes. */
function fits(schema, value) {
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (schema.type === 'string') return typeof value === 'string';
  if (schema.type === 'array') {
    if (!Array.isArray(value)) return false;
    if (schema.maxItems !== undefined && value.length > schema.maxItems) return false;
    return !schema.items || value.every((item) => fits(schema.items, item));
  }
  return true;
}

/**
 * Whether a call is one the bar may suggest: a tool of ALLOWED, with only its fields (and the
 * space, which Prism puts), its required ones, and values its schema takes. Nothing else:
 * no deleting, no clearing a board.
 *
 * @param {string} tool
 * @param {object} args
 * @returns {string|null} What is wrong.
 */
function checkAllowed(tool, args) {
  const allowed = Object.hasOwn(ALLOWED, tool) ? ALLOWED[tool] : null;
  if (!allowed) return `${tool} is not a tool the ⌘K bar may use.`;
  const { spaceId, ...fields } = args;
  if (typeof spaceId !== 'string' || !spaceId) return `${tool} needs the space.`;
  const extra = Object.keys(fields).filter((field) => !allowed.fields.includes(field));
  if (extra.length) return `${tool} does not take ${extra.join(', ')}.`;
  const { parameters } = commandBarTools().tools.find((t) => t.function.name === tool).function;
  const missing = (parameters.required ?? []).filter((field) => fields[field] === undefined);
  if (missing.length) return `${tool} needs ${missing.join(', ')}.`;
  for (const [field, value] of Object.entries(fields)) {
    if (!fits(parameters.properties[field], value)) return `${tool}.${field} does not take ${JSON.stringify(value)}.`;
  }
  return null;
}

/**
 * The task a ref names. A key only counts if the phrase says it: the model was trained on a
 * board of example, and gives its keys for titles it recognises there, which here would be
 * another task.
 *
 * @returns {{ task: object } | { reason: string, problem: { kind: string, said: string|null, issues?: object[], total?: number } }}
 */
function resolveRef(ref, phrase, tasks) {
  const said = fold(ref);
  const wanted = stripLeads(ref);
  // A key, also after a lead («la WEB-12»).
  const asKey = [ref.trim(), wanted].find((text) => KEY.test(text));
  if (asKey) {
    const key = asKey.toUpperCase();
    const inPhrase = new RegExp(`(^|[^A-Za-z0-9])${key.replace('-', '\\-')}($|[^0-9])`, 'i').test(phrase);
    if (!inPhrase) return noIssue(`The model named ${key}, which the phrase does not say.`);
    const task = tasks.find((t) => t.key && t.key.toUpperCase() === key);
    return task ? { task } : noIssue(`There is no ${key} in this space.`, key);
  }
  // The whole title, as said or without what goes before it.
  const exact = tasks.filter((t) => [said, wanted].includes(fold(t.title)));
  if (exact.length === 1) return { task: exact[0] };
  // A piece of the title: as said, anywhere in it; without the lead, only whole words in a row,
  // so that what is left («ci» of «lo de CI») does not match inside a word («migración»).
  let found = exact.length ? exact : tasks.filter((t) => fold(t.title).includes(said));
  if (!found.length && wordsOf(wanted).some((word) => !STOP.has(word))) {
    found = tasks.filter((t) => containsRun(wordsOf(t.title), wordsOf(wanted)));
  }
  // Its words, all of them in the title, in any order and with others between.
  if (!found.length) found = byWords(wanted, tasks);
  if (found.length === 1) return { task: found[0] };
  if (!found.length) return noIssue(`No task of this space matches «${ref}».`, ref);
  const issues = found.slice(0, MAX_CANDIDATES).map(({ id, key, title }) => ({ id, key, title }));
  return { reason: `${found.length} tasks match «${ref}».`, problem: { kind: 'many_issues', said: ref, issues, total: found.length } };
}

/** Whether `run` is in `words`, one after another. */
function containsRun(words, run) {
  if (!run.length) return false;
  for (let i = 0; i + run.length <= words.length; i++) {
    if (run.every((word, j) => words[i + j] === word)) return true;
  }
  return false;
}

/** The tasks whose title has every word of the ref that says something, if it has enough of them. */
function byWords(ref, tasks) {
  const wanted = [...new Set(wordsOf(ref).filter((word) => !STOP.has(word)))];
  if (wanted.length < MIN_WORDS) return [];
  return tasks.filter((t) => {
    const title = new Set(wordsOf(t.title));
    return wanted.every((word) => title.has(word));
  });
}

/** Who a name is in the roster, written as the roster has it. */
function resolveAssignee(name, roster) {
  const found = roster.filter((person) => fold(person) === fold(name));
  return found.length === 1 ? found[0] : null;
}

/** A status of the space, by its id or its name. */
function resolveStatus(to, statuses) {
  return statuses.find((s) => s.id === to) ?? statuses.find((s) => fold(s.name) === fold(to)) ?? null;
}

/**
 * Turn the model's answer into a suggestion for this space.
 *
 * @param {string} raw - What the model answered.
 * @param {string} phrase - What the person typed.
 * @param {{ spaceId: string, tasks: Array<{ id: string, key: string|null, title: string, labels: string[] }>,
 *           statuses: Array<{ id: string, name: string }>, roster: string[], assignees?: string[], chosen?: object }} board
 *   roster: who issues may be assigned to. assignees: whoever has issues, who may have left, to
 *   find theirs. chosen: the task the person picked when the phrase matched several.
 * @returns {{ result: 'ok'|'invalid'|'unresolved'|'clarify'|'none', confidence?: string,
 *             action?: { tool: string, args: object }, issue?: object, question?: string, reason?: string, problem?: object }}
 *   issue: the task the action is about, as it is now.
 */
function translate(raw, phrase, board) {
  const parsed = parseModelOutput(raw);
  if (!parsed.ok) return invalid(parsed.reason);
  const { output } = parsed;
  const { confidence } = output;

  const built = build(output, phrase, board);
  if (built.result) return { ...built, confidence };
  if (built.question !== undefined) return { result: 'clarify', confidence, question: built.question };
  if (!built.tool) return { result: 'none', confidence };
  // The space is the request's, never the model's.
  if (Object.hasOwn(built.args, 'spaceId')) return { ...invalid(`${built.tool} does not take spaceId from the model.`), confidence };

  const args = { ...built.args, spaceId: board.spaceId };
  const problem = checkAllowed(built.tool, args);
  if (problem) return { ...invalid(problem), confidence };
  return { result: 'ok', confidence, action: { tool: built.tool, args }, ...(built.issue && { issue: built.issue }) };
}

/**
 * A search. Its keys are already the tool's, and are checked like any field; the statuses and
 * people it names, as this space has them: one it does not have would find nothing, unexplained.
 */
function findIssues(args, board) {
  if (isTexts(args.status)) {
    const statuses = args.status.map((said) => resolveStatus(said, board.statuses));
    if (statuses.includes(null)) return unresolved(noStatus(args.status[statuses.indexOf(null)]));
    args.status = statuses.map((status) => status.id);
  }
  if (isTexts(args.assignee)) {
    const known = [...new Set([...board.roster, ...(board.assignees ?? [])])];
    // An empty one is nobody: the issues with no assignee.
    const people = args.assignee.map((said) => (said === '' ? '' : resolveAssignee(said, known)));
    if (people.includes(null)) return unresolved(noPerson(args.assignee[people.indexOf(null)]));
    args.assignee = people;
  }
  return { tool: 'kanban_find_issues', args };
}

const isTexts = (value) => Array.isArray(value) && value.every((one) => typeof one === 'string');

/** The call for an action of the model, before it is checked. */
function build(output, phrase, board) {
  const refOf = () => (board.chosen ? { task: board.chosen } : resolveRef(output.ref, phrase, board.tasks));

  switch (output.action) {
    case 'clarify': return { question: output.question };
    case 'none': return {};

    case 'create_task': {
      const args = { title: output.title, type: output.type };
      for (const field of ['description', 'priority', 'labels']) if (output[field] !== undefined) args[field] = output[field];
      if (output.assignee !== undefined) {
        const assigned = resolveAssignee(output.assignee, board.roster);
        if (!assigned) return unresolved(noPerson(output.assignee));
        args.assigned = assigned;
      }
      return { tool: 'kanban_create_task', args };
    }

    case 'tag_task': {
      const ref = refOf();
      if (!ref.task) return unresolved(ref);
      // update_task replaces the labels: without mode, the model means to add them.
      const labels = [...new Set(output.mode === 'replace' ? output.labels : [...ref.task.labels, ...output.labels])];
      return { tool: 'kanban_update_task', args: { id: ref.task.id, labels }, issue: ref.task };
    }

    case 'assign_task': {
      const ref = refOf();
      if (!ref.task) return unresolved(ref);
      const assigned = resolveAssignee(output.assignee, board.roster);
      if (!assigned) return unresolved(noPerson(output.assignee));
      return { tool: 'kanban_update_task', args: { id: ref.task.id, assigned }, issue: ref.task };
    }

    case 'move_task': {
      const ref = refOf();
      if (!ref.task) return unresolved(ref);
      const status = resolveStatus(output.to, board.statuses);
      if (!status) return unresolved(noStatus(output.to));
      return { tool: 'kanban_move_task', args: { id: ref.task.id, to: status.id }, issue: ref.task };
    }

    case 'find_issues':
      return findIssues({ ...output.filters }, board);

    case 'add_comment': {
      const ref = refOf();
      if (!ref.task) return unresolved(ref);
      return { tool: 'kanban_add_comment', args: { taskId: ref.task.id, text: output.text, type: output.type ?? 'note' }, issue: ref.task };
    }

    default: return invalid(`Unknown action: ${output.action}.`);
  }
}

module.exports = { MIN_WORDS, MODEL_FIELDS, REF_LEADS, STOP_WORDS, checkAllowed, parseModelOutput, resolveRef, translate };
