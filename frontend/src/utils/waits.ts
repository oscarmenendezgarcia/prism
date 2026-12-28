/**
 * How it reads that an issue waits for someone, and for whom of those who may be looking.
 */

import type { IssueWait, User, WaitingIssue, WaitSide } from '@/types';
import { plainText } from '@/utils/plainText';

type Me = Pick<User, 'id' | 'role'> | null | undefined;

/** «Hermes · Nina», or «Nina» in person. */
export const sideName = ({ name, agent }: WaitSide) => (agent ? `${agent.name} · ${name}` : name);

/** Who did something, as the start of a sentence. */
const doer = (side: WaitSide, me: Me) => (!side.agent && side.id === me?.id ? 'You' : sideName(side));

/** A wait as one question at a time, for each that has no answer yet: with one, itself. */
export function openQuestions(wait: IssueWait): IssueWait[] {
  if (wait.kind !== 'question') return [];
  const { questions, ...rest } = wait;
  if (!questions) return [wait];
  return questions.filter((q) => !q.answer).map(({ id, member, text, since, options }) => ({ ...rest, member, text, since, options, questionId: id }));
}

/** Whether it waits for whoever is looking: by name, or for any person. What is for an agent of theirs waits for the agent, and for them once it is late. */
function isTurnOf({ kind, member }: IssueWait, me: Me): boolean {
  if (member === null) return kind !== 'process';
  return member.id === me?.id && member.agent?.turn !== 'expected';
}

/** The question whoever is looking is told about: the first that is theirs to answer, or the first. */
const toldOf = (wait: IssueWait, me: Me): IssueWait => openQuestions(wait).find((question) => isTurnOf(question, me)) ?? wait;

/** The same of an issue: of several questions, that any is theirs. */
export const isYours = (wait: IssueWait, me: Me) => (wait.kind === 'question' ? openQuestions(wait).some((question) => isTurnOf(question, me)) : isTurnOf(wait, me));

/** Whether it takes a review or an answer: what is answered or sent back is for whoever asked to go on. */
export const isOpen = (wait: IssueWait) => wait.kind !== 'answered' && wait.kind !== 'returned';

/** Whether whoever is looking may answer: the rule of the server (services/waits.js). What waits for no one by name, any person. */
export const mayAnswer = (wait: IssueWait, me: Me) => isOpen(wait) && me?.role !== 'viewer' && (wait.member === null || isYours(wait, me) || me?.role === 'admin');

/** Whether what waits to be reviewed was done by whoever is looking, in person. */
export const isOwnWork = ({ from }: IssueWait, me: Me) => from.id === me?.id && !from.agent;

/** The agent an issue was sent back to, with its member. */
export const fixerOf = ({ kind, member }: IssueWait) => (kind === 'returned' && member?.agent ? { name: sideName(member), isGone: member.agent.turn === 'gone' } : null);

/** «Waiting for Hefesto to review», without what it says. */
export function waitLead(wait: IssueWait, me: Me): string {
  const yours = isYours(wait, me);
  if (wait.kind === 'answered' && (wait.questions?.length ?? 0) > 1) return `All ${wait.questions!.length} questions are answered`;
  switch (wait.kind) {
    case 'review': return yours ? 'Waiting for your review' : `Waiting for ${wait.member!.name} to review`;
    case 'question': {
      if (!yours) return `Waiting for ${toldOf(wait, me).member!.name}`;
      const count = openQuestions(wait).filter((question) => isTurnOf(question, me)).length;
      return count > 1 ? `${count} questions wait for you` : 'Waiting for you';
    }
    case 'process': return 'Waiting';
    case 'answered': return `${doer(wait.from, me)} answered`;
    case 'returned': return `${doer(wait.from, me)} sent it back`;
  }
}

/** Since when what waitLead says waits: of several questions, the one whoever is looking is told about. */
export const waitSince = (wait: IssueWait, me: Me) => toldOf(wait, me).since;

const LATE_MS = 24 * 60 * 60_000;
/** Whether it has waited over a day for whoever is looking, and is easy to have missed. */
export const isLate = (wait: IssueWait, me: Me, now: number) => isYours(wait, me) && now - new Date(waitSince(wait, me)).getTime() >= LATE_MS;

/** Who wants what of whoever is signed in, or which agent of theirs has something waiting. */
export function askedBy(issue: WaitingIssue, me: Me): string {
  switch (issue.kind) {
    case 'review': return `${sideName(issue.from)} asks for your review`;
    case 'question': return `${sideName(issue.from)} asks`;
    default: {
      const agent = issue.member?.agent;
      if (!agent) return waitLead(issue, me);
      return agent.turn === 'gone' ? `${agent.name} has no agent token left` : `${agent.name} has not picked it up`;
    }
  }
}

/** The start of what it says, for where it is not read whole. */
export const waitPreview = (wait: IssueWait, me: Me) => plainText(toldOf(wait, me).text ?? '');

/** Whom it waits for and the start of what it says, in one line. */
export const waitLine = (wait: IssueWait, me: Me) => [waitLead(wait, me), waitPreview(wait, me)].filter(Boolean).join(': ');

/** The colours of the box of a wait and of its first words: amber when it waits for whoever is looking. */
export const waitBoxTone = (yours: boolean) => (yours ? 'bg-warning-container text-warning-ink' : 'bg-surface-variant text-text-secondary');
export const waitLeadTone = (yours: boolean) => (yours ? 'text-warning-on' : 'text-text-primary');
