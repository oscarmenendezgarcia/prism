/**
 * The bell of the header: what waits for you, in every space, with how many there are, and the
 * list under it. Opening one goes to its issue, where it is reviewed or answered, and it is gone
 * once it is.
 */

import { useEffect, useId, useRef, useState } from 'react';
import type { User, WaitingIssue } from '@/types';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useWaitingStore } from '@/stores/useWaitingStore';
import { useDismiss } from '@/hooks/useDismiss';
import { useNow } from '@/hooks/useNow';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { sideName, waitLead, waitPreview } from '@/utils/waits';
import { PANEL } from '@/components/shared/panel';
import { BAR_BUTTON, BAR_BUTTON_FILLED, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';

/** The most the badge has room for. */
const BADGE_MAX = 99;

/** Who wants what of you, or which agent of yours has something waiting. */
function askedBy(issue: WaitingIssue, me: User | null | undefined): string {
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

export function Notifications() {
  const [open, setOpen] = useState(false);
  const issues = useWaitingStore((s) => s.issues);
  const total = useWaitingStore((s) => s.total);
  const me = useAuthStore((s) => s.status?.user);
  const setActiveSpace = useAppStore((s) => s.setActiveSpace);
  const loadBoard = useAppStore((s) => s.loadBoard);
  const openDetailPanel = useAppStore((s) => s.openDetailPanel);
  const now = useNow(60_000, open);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDismiss(open, () => setOpen(false), rootRef, buttonRef);
  useEffect(() => { if (open) panelRef.current?.focus(); }, [open]);

  const openIssue = async (issue: WaitingIssue) => {
    setOpen(false);
    // What was pressed goes with the list, and the issue gives the focus back to what had it.
    buttonRef.current?.focus();
    setActiveSpace(issue.spaceId);
    await loadBoard();
    openDetailPanel({ id: issue.id, key: issue.key, title: issue.title, type: 'chore', createdAt: '', updatedAt: '' });
  };

  return (
    <div
      ref={rootRef}
      // Tab past its last control closes it, as a menu.
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      className="relative flex-shrink-0"
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={total > 0 ? `Notifications · ${total}` : 'Notifications'}
        data-testid="notifications-button"
        className={`relative ${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_FILLED} ${total > 0 ? 'text-text-primary' : 'text-text-secondary'}`}
      >
        <span className={BAR_ICON} aria-hidden="true">notifications</span>
        {total > 0 && (
          // On the corner of the circle, off the bell; more digits grow inwards, away from the account.
          <span
            data-testid="notifications-badge"
            className="absolute -top-1 -right-1 min-w-4 h-4 px-0.5 rounded-full bg-primary text-on-primary ring-2 ring-background text-[10px] font-bold leading-4 text-center tabular-nums"
          >
            {total > BADGE_MAX ? `${BADGE_MAX}+` : total}
          </span>
        )}
      </button>

      {open && (
        // From 0.25rem below the header (3.5rem) to 0.5rem from the end of what is in sight at most.
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={-1}
          data-testid="notifications-panel"
          className={`${PANEL} top-15 max-h-[calc(100dvh-4.25rem)] sm:top-10 sm:right-0 sm:w-96 sm:max-h-[70dvh] sm:origin-[calc(100%-1.125rem)_top] p-1.5 outline-none`}
        >
          <h2 id={titleId} className="px-2.5 pt-2 pb-1.5 text-sm font-semibold text-text-primary">Notifications</h2>
          {issues.length === 0 ? (
            <p className="px-2.5 pb-2.5 text-[13px] leading-[1.45] text-text-secondary">Nothing waits for you. Work to review and questions from your team show up here.</p>
          ) : (
            <ul className="flex flex-col">
              {issues.map((issue) => {
                const says = waitPreview(issue);
                return (
                  <li key={issue.id}>
                    <button
                      type="button"
                      onClick={() => void openIssue(issue)}
                      data-testid="notification"
                      className="flex flex-col gap-0.5 w-full max-sm:min-h-touch px-2.5 py-2 rounded-xl text-left hover:bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary press"
                    >
                      <span className="flex items-baseline gap-2 w-full text-xs text-text-secondary">
                        <span className="font-semibold text-warning-on min-w-0 break-words">{askedBy(issue, me)}</span>
                        <time dateTime={issue.since} className="ml-auto flex-shrink-0">{formatRelativeTime(issue.since, now)}</time>
                      </span>
                      <span className="text-[13.5px] font-semibold leading-[1.35] text-text-primary line-clamp-2 break-words">{issue.title}</span>
                      {says && <span className="text-xs leading-[1.4] text-text-secondary line-clamp-2 break-words">{says}</span>}
                      <span className="w-full truncate text-xs text-text-tertiary tabular-nums">{issue.key} · {issue.spaceName}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {total > issues.length && <p className="px-2.5 py-2 text-xs text-text-secondary">And {total - issues.length} more.</p>}
        </div>
      )}
    </div>
  );
}
