/**
 * How it reads that an issue waits for someone, and for whom of those who may be looking.
 */

import type { IssueWait, User } from '@/types';

type Me = Pick<User, 'id' | 'role'> | null | undefined;

/** Whether it waits for whoever is looking: by name, or for any person. */
export const isYours = (wait: IssueWait, me: Me) => wait.member === null || wait.member.id === me?.id;

/** Whether someone has to review it or answer, and not whoever asked to go on. */
export const isOpen = (wait: IssueWait) => wait.kind === 'review' || wait.kind === 'question';

/** Whether whoever is looking may answer: the rule of the server (services/waits.js). */
export const mayAnswer = (wait: IssueWait, me: Me) => isOpen(wait) && me?.role !== 'viewer' && (isYours(wait, me) || me?.role === 'admin');

/** «Waiting for Hefesto to review», without what it says. */
export function waitLead(wait: IssueWait, me: Me): string {
  const yours = isYours(wait, me);
  switch (wait.kind) {
    case 'review': return yours ? 'Waiting for your review' : `Waiting for ${wait.member!.name} to review`;
    case 'question': return `Waiting for ${yours ? 'you' : wait.member!.name}`;
    case 'answered': return `${wait.from.name} answered`;
    case 'returned': return `${wait.from.name} sent it back`;
  }
}

/** The same, with what it says. */
export const waitLine = (wait: IssueWait, me: Me) => [waitLead(wait, me), wait.text].filter(Boolean).join(': ');

/** The colours of the box of a wait and of its first words: amber when it waits for whoever is looking. */
export const waitBoxTone = (yours: boolean) => (yours ? 'bg-warning-container text-warning-ink' : 'bg-surface-variant text-text-secondary');
export const waitLeadTone = (yours: boolean) => (yours ? 'text-warning-on' : 'text-text-primary');
