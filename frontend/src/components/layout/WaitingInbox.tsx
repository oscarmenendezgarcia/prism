/**
 * What waits for you, in every space: a button with how many there are, and the list under it.
 * Opening one goes to its issue, where it is reviewed or answered.
 */

import { useRef } from 'react';
import type { WaitingIssue } from '@/types';
import { useAppStore } from '@/stores/useAppStore';
import { useWaitingStore } from '@/stores/useWaitingStore';
import { useDismiss } from '@/hooks/useDismiss';
import { useNow } from '@/hooks/useNow';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { waitLead } from '@/utils/waits';
import { BAR_BUTTON, BAR_BUTTON_COUNT, BAR_BUTTON_ICON, BAR_BUTTON_IDLE, BAR_BUTTON_WAITING, BAR_ICON, BAR_PANEL } from './barButton';

/** Who wants what of you. */
function askedBy(issue: WaitingIssue): string {
  switch (issue.kind) {
    case 'review': return `${issue.from.name} asks for your review`;
    case 'question': return `${issue.from.name} asks`;
    default: return waitLead(issue, null);
  }
}

export function WaitingInbox({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const issues = useWaitingStore((s) => s.issues);
  const total = useWaitingStore((s) => s.total);
  const setActiveSpace = useAppStore((s) => s.setActiveSpace);
  const loadBoard = useAppStore((s) => s.loadBoard);
  const openDetailPanel = useAppStore((s) => s.openDetailPanel);
  const now = useNow(60_000, open);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useDismiss(open, () => onOpenChange(false), rootRef, buttonRef);

  const openIssue = async (issue: WaitingIssue) => {
    onOpenChange(false);
    // The panel gives the focus back to what had it when it opened.
    buttonRef.current?.focus();
    setActiveSpace(issue.spaceId);
    await loadBoard();
    openDetailPanel({ id: issue.id, key: issue.key, title: issue.title, type: 'chore', createdAt: '', updatedAt: '' });
  };

  return (
    <div ref={rootRef} className="relative flex-shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={total > 0 ? `Waiting for you · ${total}` : 'Waiting for you'}
        data-testid="waiting-button"
        className={`${BAR_BUTTON} ${total > 0 ? `${BAR_BUTTON_WAITING} ${BAR_BUTTON_COUNT}` : `${BAR_BUTTON_IDLE} ${BAR_BUTTON_ICON}`}`}
      >
        <span className={`${BAR_ICON} ${total > 0 ? '' : 'text-text-secondary'}`} aria-hidden="true">hourglass_top</span>
        <span className="hidden sm:inline">Waiting for you</span>{total > 0 && <span className="tabular-nums"><span className="hidden sm:inline"> · </span>{total}</span>}
      </button>

      {open && (
        <div role="dialog" aria-label="Waiting for you" data-testid="waiting-panel" className={`${BAR_PANEL} sm:w-96 p-1.5`}>
          {issues.length === 0 ? (
            <p className="px-2.5 py-3 text-[13px] leading-[1.45] text-text-secondary">Nothing waits for you. Work to review and questions from your team show up here.</p>
          ) : (
            <ul className="flex flex-col">
              {issues.map((issue) => (
                <li key={issue.id}>
                  <button
                    type="button"
                    onClick={() => void openIssue(issue)}
                    data-testid="waiting-issue"
                    className="flex flex-col gap-0.5 w-full min-h-touch px-2.5 py-2 rounded-xl text-left hover:bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary press"
                  >
                    <span className="flex items-baseline gap-2 w-full text-xs text-text-secondary">
                      <span className="font-semibold text-warning-on truncate">{askedBy(issue)}</span>
                      <time dateTime={issue.since} className="ml-auto flex-shrink-0">{formatRelativeTime(issue.since, now)}</time>
                    </span>
                    <span className="text-[13.5px] font-semibold leading-[1.35] text-text-primary line-clamp-2 break-words">{issue.title}</span>
                    {issue.text && <span className="text-xs leading-[1.4] text-text-secondary line-clamp-2 break-words">{issue.text}</span>}
                    <span className="w-full truncate text-xs text-text-tertiary tabular-nums">{issue.key} · {issue.spaceName}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {total > issues.length && <p className="px-2.5 py-2 text-xs text-text-secondary">And {total - issues.length} more.</p>}
        </div>
      )}
    </div>
  );
}
