/**
 * What has changed in an issue, newest first.
 */

import React, { useEffect, useState } from 'react';
import { getTaskHistory } from '@/api/client';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { formatDueDate, priorityOf } from '@/utils/issues';
import { assigneeLabel } from '@/utils/agents';
import { plainText } from '@/utils/plainText';
import { WorkerChip } from '@/components/shared/WorkerChip';
import { useAuthStore } from '@/stores/useAuthStore';
import type { HistoryEntry, Priority } from '@/types';

/** The name for a field in "changed the …". */
const FIELD_NAMES: Record<string, string> = {
  status: 'status',
  category: 'category of its status',
  priority: 'priority',
  type: 'type',
  title: 'title',
  labels: 'labels',
  dueDate: 'due date',
  parentId: 'parent',
  dependsOn: 'dependencies',
};

/** The server keeps it for whoever writes it through the API, and nothing on screen shows it. */
const isShown = ({ field }: HistoryEntry) => field !== 'estimate';

function readable(field: string, value: string | null): string | null {
  if (value === null) return null;
  if (field === 'priority') return priorityOf(value as Priority).label;
  if (field === 'dueDate') return formatDueDate(value);
  if (field === 'category') return { todo: 'To do', 'in-progress': 'In progress', done: 'Done' }[value] ?? value;
  return value;
}

/** What someone says, between quotes and in one line. */
const said = (text: string | null) => (text ? <> <q className="text-text-primary">{plainText(text)}</q></> : null);

const whom = (who: string | null) => <b className="font-medium text-text-primary">{who}</b>;

interface HistoryLineProps {
  entry: HistoryEntry;
  /** Whether it was done by whoever is looking. */
  isYou: boolean;
}

/** What happens to the claim of an agent, and to whom the issue waits for, in the words of the events the server records. */
function ClaimLine({ entry, isYou }: HistoryLineProps) {
  const { field, oldValue, newValue, actorMeta } = entry;
  switch (field) {
    case 'claimed': return <>took it{actorMeta?.model && <> with <span className="font-mono text-xs">{actorMeta.model}</span></>}{oldValue && <> from {whom(oldValue)}, not seen for too long</>}</>;
    case 'progress': return <>reported{said(newValue)}</>;
    case 'blocked': return <>is blocked{oldValue && <>, waiting for {oldValue === 'process' ? 'something to finish' : whom(oldValue)}</>}{newValue && <>: {plainText(newValue)}</>}</>;
    case 'released': {
      if (newValue === 'no-token') return <>lost the issue: its token was deleted</>;
      // A claim ends by a move of the issue, or with the reason of whoever ended it.
      const why = newValue === 'moved' ? <> by moving it</> : said(newValue);
      return !actorMeta && oldValue
        ? <>ended the claim of <b className="font-medium text-text-primary">{oldValue}</b>{why}</>
        : <>released it{why}</>;
    }
    // Only in histories from before a quiet agent kept its issue.
    case 'expired': return <>lost the issue: not seen for too long{oldValue && <> ({oldValue})</>}</>;
    case 'submitted': return <>delivered it{newValue && <> <a href={newValue} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">pull request</a></>}</>;
    case 'review-asked': return <>asked {whom(newValue)} for a review</>;
    case 'review-dropped': return <>ended the review of {whom(oldValue)}, not approved</>;
    case 'approved': return <>approved {!actorMeta && entry.actor === oldValue ? `${isYou ? 'your' : 'their'} own work` : <>the work of {whom(oldValue)}</>}</>;
    case 'returned': return <>sent it back to {whom(oldValue)}{said(newValue)}</>;
    case 'answered': return <>answered {whom(oldValue)}{said(newValue)}</>;
    default: return null;
  }
}

const CLAIM_EVENTS = ['claimed', 'progress', 'blocked', 'released', 'expired', 'submitted', 'review-asked', 'review-dropped', 'approved', 'returned', 'answered'];

function HistoryLine({ entry, isYou }: HistoryLineProps) {
  const { field, oldValue, newValue } = entry;
  if (CLAIM_EVENTS.includes(field)) return <ClaimLine entry={entry} isYou={isYou} />;
  if (field === 'created') return <>created it</>;
  if (field === 'description') return <>changed the description</>;
  if (field === 'sourceArtifactId') return <>{newValue ? <>linked it to its source <b className="font-medium text-text-primary">{newValue}</b></> : <>unlinked its source <span className="line-through text-text-disabled">{oldValue}</span></>}</>;
  if (field === 'artifact') return <>{newValue ? <>added the result <b className="font-medium text-text-primary">{newValue}</b></> : <>deleted the result <span className="line-through text-text-disabled">{oldValue}</span></>}</>;
  if (field === 'assigned') return <>{newValue ? <>assigned it to <b className="font-medium text-text-primary">{assigneeLabel(newValue)}</b></> : 'unassigned it'}</>;

  const before = readable(field, oldValue);
  const after = readable(field, newValue);
  return (
    <>
      changed {FIELD_NAMES[field] ?? field}
      {before && <> <span className="line-through text-text-disabled">{before}</span></>}
      {before && after && ' →'}
      {after ? <> <b className="font-medium text-text-primary">{after}</b></> : <> to none</>}
    </>
  );
}

interface IssueHistoryProps {
  spaceId: string;
  taskId: string;
  /** Changes when the issue does, so that the list follows it. */
  version?: string;
}

export function IssueHistory({ spaceId, taskId, version }: IssueHistoryProps) {
  const me = useAuthStore((a) => a.status?.user?.name);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    getTaskHistory(spaceId, taskId)
      .then((data) => { if (current) { setHistory(data.history.filter(isShown)); setFailed(false); } })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [spaceId, taskId, version]);

  if (failed) return <p className="text-sm text-error">Could not load the history.</p>;
  if (!history) return <p className="text-sm text-text-tertiary">Loading…</p>;
  if (history.length === 0) {
    return <p className="text-sm text-text-tertiary">Nothing recorded yet. Changes appear here from now on.</p>;
  }

  return (
    <ul className="flex flex-col" data-testid="issue-history">
      {history.map((entry) => (
        <li key={entry.id} className="flex items-baseline gap-2 py-2 border-b border-border/30 last:border-b-0 text-sm text-text-secondary" data-testid="history-entry">
          <span className="min-w-0">
            {entry.actorMeta
              ? <WorkerChip worker={entry.actorMeta} compact className="align-middle" />
              : <b className="font-medium text-text-primary">{entry.actor === me ? 'You' : entry.actor}</b>}
            {entry.actorKind === 'command_bar' && ', with ⌘K,'}{' '}
            <HistoryLine entry={entry} isYou={entry.actor === me} />
          </span>
          <time dateTime={entry.createdAt} title={formatTimestamp(entry.createdAt)} className="ml-auto flex-shrink-0 text-xs text-text-tertiary">
            {formatRelativeTime(entry.createdAt)}
          </time>
        </li>
      ))}
    </ul>
  );
}
