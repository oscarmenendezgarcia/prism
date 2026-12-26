/** How the ⌘K bar says, in plain words, what it would do and what stops it. */

import { ApiError } from '@/api/client';
import type { BarAnswer, BarIssue, ChangeAction, Status } from '@/types';
import { assigneeLabel } from '@/utils/agents';

export interface Change {
  /** What accepting does, in one sentence. */
  sentence: string;
  /** The button that accepts it. */
  accept: string;
  /** What it says once done. */
  done: string;
  /** The value it replaces and the new one. */
  from?: string;
  to?: string;
  /** The issue is already like that: there is nothing to accept. */
  already?: string;
}

const listed = (labels: string[]) => labels.join(', ') || 'No labels';
const plural = (labels: string[]) => (labels.length === 1 ? 'label' : 'labels');

function describeLabels(name: string, before: string[], after: string[]): Change {
  const added = after.filter((label) => !before.includes(label));
  const removed = before.filter((label) => !after.includes(label));
  const sentence = removed.length === 0 ? `Add the ${plural(added)} ${listed(added)} to ${name}`
    : added.length === 0 ? `Remove the ${plural(removed)} ${listed(removed)} from ${name}`
      : `Change the labels of ${name}`;
  return {
    sentence, accept: 'Change labels', done: `Labels of ${name} changed`, from: listed(before), to: listed(after),
    ...(added.length + removed.length === 0 && { already: `${name} already has those labels.` }),
  };
}

function describeAssignee(name: string, before: string | null, after: string): Change {
  const from = before ? assigneeLabel(before) : 'Unassigned';
  if (!after) {
    return { sentence: `Unassign ${name}`, accept: 'Unassign', done: `${name} unassigned`, from, to: 'Unassigned', ...(!before && { already: `${name} is assigned to nobody.` }) };
  }
  const to = assigneeLabel(after);
  return { sentence: `Assign ${name} to ${to}`, accept: 'Assign', done: `${name} assigned to ${to}`, from, to, ...(before === after && { already: `${name} is already assigned to ${to}.` }) };
}

/** @param issue - The one it changes; null only for a new one. */
export function describeChange(action: ChangeAction, issue: BarIssue | null, statuses: Status[]): Change {
  if (action.tool === 'kanban_create_task') return { sentence: 'Create an issue', accept: 'Create issue', done: 'Issue created' };
  const name = issue?.key ?? 'the issue';
  if (action.tool === 'kanban_add_comment') return { sentence: `Comment on ${name}`, accept: 'Comment', done: `Comment added to ${name}` };
  if (action.tool === 'kanban_update_task') {
    const { assigned, labels } = action.args;
    return assigned === undefined ? describeLabels(name, issue?.labels ?? [], labels ?? []) : describeAssignee(name, issue?.assigned ?? null, assigned);
  }
  const statusName = (id: string | undefined) => statuses.find((s) => s.id === id)?.name ?? id;
  const to = statusName(action.args.to);
  return {
    sentence: `Move ${name} to ${to}`, accept: 'Move issue', done: `${name} moved to ${to}`, from: statusName(issue?.statusId), to,
    ...(issue?.statusId === action.args.to && { already: `${name} is already in ${to}.` }),
  };
}

/** Why there is no suggestion, and what to do about it. */
export function explainAnswer({ result, question, problem }: BarAnswer): { title: string; hint: string } {
  if (result === 'clarify') return { title: question || 'Something is missing.', hint: 'Add it to your phrase and ask again.' };
  if (result !== 'unresolved' || !problem) {
    return { title: 'I did not get that.', hint: 'I can create, find, move, assign, label and comment on issues. For example: “move WEB-12 to Done”.' };
  }
  const { kind, said, issues = [], total = 0 } = problem;
  const change = 'Change your phrase and ask again.';
  switch (kind) {
    case 'many_issues': return {
      title: `${total} issues match “${said}”. Which one?`,
      hint: total > issues.length ? `These are the first ${issues.length}. If it is not here, say its key.` : 'Nothing changes yet: you will see the suggestion first.',
    };
    case 'no_person': return { title: `Nobody here is called “${said}”.`, hint: change };
    case 'no_status': return { title: `This space has no status “${said}”.`, hint: change };
    case 'no_issue': return {
      title: said ? `No issue in this space matches “${said}”.` : 'I do not know which issue you mean.',
      hint: 'Say its key, such as WEB-12, or other words of its title. Or choose another space.',
    };
  }
}

/** Why the model could not be asked. */
export function explainAskError(err: unknown): string {
  const code = err instanceof ApiError ? err.code : undefined;
  if (code === 'COMMAND_BAR_MODEL_TIMEOUT') return 'The model is taking too long.';
  if (code === 'COMMAND_BAR_MODEL_ERROR' || code === 'COMMAND_BAR_MODEL_OFF') return 'The model is not answering.';
  return err instanceof ApiError ? err.message : 'Prism could not be reached.';
}

/** Why a suggestion could not be accepted. */
export function explainAcceptError(err: unknown): { message: string; /** It can no longer be accepted: only asked again. */ over: boolean } {
  if (!(err instanceof ApiError)) return { message: 'Prism could not be reached. You can try again: it is never done twice.', over: false };
  if (err.code === 'PROPOSAL_STALE') return { message: 'The issue has changed since, so nothing was done. Ask again to see it as it is now.', over: true };
  if (err.code === 'PROPOSAL_USED') return { message: 'This suggestion was already used. It has not been done again.', over: true };
  // It may have failed after writing, so the server does not take it again.
  if (err.status >= 500) return { message: 'Prism failed while doing it. Look at the issue before asking again.', over: true };
  return { message: err.message, over: false };
}
