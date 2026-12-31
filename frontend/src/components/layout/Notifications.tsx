/**
 * The bell of the header: how many things wait for you, in every space, and under it the list of them, a
 * line each. Only one is open, to answer it there (NotificationRow); once it is, the next one opens.
 */

import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import type { WaitingIssue } from '@/types';
import { useAnswers, type GivenAnswer } from '@/stores/useAnswers';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { usePhoneAlerts } from '@/stores/usePhoneAlerts';
import { useWaitingStore } from '@/stores/useWaitingStore';
import { useCardMotion } from '@/hooks/useCardMotion';
import { useDismiss } from '@/hooks/useDismiss';
import { useNoStrayTaps } from '@/hooks/useNoStrayTaps';
import { useNow } from '@/hooks/useNow';
import { useVisibleArea } from '@/hooks/useVisibleArea';
import { NotificationRow } from './NotificationRow';
import { PhoneAlerts } from './PhoneAlerts';
import { PANEL } from '@/components/shared/panel';
import { BAR_BUTTON, BAR_BUTTON_FILLED, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';
import { waitKey } from '@/utils/waits';

/** The most the badge has room for. */
const BADGE_MAX = 99;

const keyOfGiven = ({ issue }: GivenAnswer) => waitKey(issue);

interface WaitingListProps {
  panelRef: RefObject<HTMLDivElement | null>;
  /** Opens an issue, or something it made. */
  onOpen: (issue: WaitingIssue, artifactId?: string) => void;
}

function WaitingList({ panelRef, onOpen }: WaitingListProps) {
  const listed = useWaitingStore((s) => s.issues);
  const { given, sent, failed, drafts } = useAnswers();
  const { give, takeBack } = useAnswers.getState();
  const me = useAuthStore((s) => s.status?.user);
  const now = useNow(60_000);
  const listRef = useRef<HTMLUListElement>(null);

  const isGiven = (issue: WaitingIssue) => given.some((one) => keyOfGiven(one) === waitKey(issue));
  const waiting = listed.filter((issue) => !sent.includes(waitKey(issue)));
  const [current, setCurrent] = useState(() => waiting.find((issue) => !isGiven(issue)) ?? null);
  const currentKey = current && waitKey(current);

  // Settled by someone else, what was being answered here stays in its place.
  const isListed = (issue: WaitingIssue) => waiting.some((one) => waitKey(one) === waitKey(issue));
  const written = Object.values(drafts).filter(({ issue, text }) => text.trim() && !isGiven(issue));
  const kept = [...given, ...written].map(({ issue }) => issue).filter((issue) => !isListed(issue));
  const rows = [...waiting, ...kept].sort((a, b) => Date.parse(a.since) - Date.parse(b.since));

  const order = rows.map(waitKey).join();
  useCardMotion(listRef, { [currentKey ?? '']: rows.map((issue) => ({ id: waitKey(issue) })) }, 'waiting');
  // What is pressed gives way to something else in its place.
  const onClickCapture = useNoStrayTaps(`${currentKey} ${order}`);
  // What had the focus may have gone, with its row or from it.
  useEffect(() => { if (document.activeElement === document.body) panelRef.current?.focus(); });

  /** The first control of a row, or of its answer. */
  const focusOn = (issue: WaitingIssue | null, within = '') => requestAnimationFrame(() => {
    const row = [...(listRef.current?.children ?? [])].find((el) => issue && (el as HTMLElement).dataset.id === waitKey(issue));
    (row?.querySelector<HTMLElement>(`${within} :is(button, textarea)`) ?? panelRef.current)?.focus({ preventScroll: true });
  });

  const next = (issue: WaitingIssue) => {
    const left = rows.filter((one) => one !== issue && !isGiven(one) && isListed(one));
    return left.find((one) => rows.indexOf(one) > rows.indexOf(issue)) ?? left[0] ?? null;
  };

  return (
    <>
      <p role="status" className="sr-only">{given.map(({ says, issue }) => `${says}: ${issue.key}`).at(-1)}</p>
      {rows.length === 0 ? (
        <p className="px-2.5 pb-2.5 text-[13px] leading-[1.45] text-text-secondary">Nothing waits for you. Work to review and questions from your team show up here.</p>
      ) : (
        <ul ref={listRef} role="list" onClickCapture={onClickCapture} className="flex flex-col">
          {rows.map((issue) => {
            const key = waitKey(issue);
            return (
              <NotificationRow
                key={key}
                issue={issue}
                me={me}
                now={now}
                isOpen={key === currentKey}
                given={given.find((one) => keyOfGiven(one) === key)}
                failure={failed[key]}
                isGone={!isListed(issue)}
                onToggle={() => setCurrent(key === currentKey ? null : issue)}
                onGive={(answer, says, notes = []) => {
                  const after = next(issue);
                  give({ issue, answer, says, notes });
                  setCurrent(after);
                  focusOn(after);
                }}
                onTakeBack={() => {
                  takeBack(key);
                  setCurrent(issue);
                  focusOn(issue, '[data-answer]');
                }}
                onOpen={(artifactId) => onOpen(issue, artifactId)}
              />
            );
          })}
        </ul>
      )}
    </>
  );
}

export function Notifications() {
  const [open, setOpen] = useState(false);
  const issues = useWaitingStore((s) => s.issues);
  const total = useWaitingStore((s) => s.total);
  // Those that were answered, though the server may not know yet.
  const answered = useAnswers(({ given, sent }) => issues.filter((issue) => sent.includes(waitKey(issue)) || given.some((one) => keyOfGiven(one) === waitKey(issue))).length);
  const count = total - answered;
  const setActiveSpace = useAppStore((s) => s.setActiveSpace);
  const loadBoard = useAppStore((s) => s.loadBoard);
  const openDetailPanel = useAppStore((s) => s.openDetailPanel);
  const openArtifact = useAppStore((s) => s.openArtifact);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDismiss(open, () => setOpen(false), rootRef, buttonRef);
  useVisibleArea(panelRef, open);
  useEffect(() => { void usePhoneAlerts.getState().resume(); }, []);
  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.focus();
    // Closed, there is nowhere to take an answer back.
    return () => useAnswers.getState().sendNow();
  }, [open]);

  const show = async (issue: WaitingIssue, artifactId?: string) => {
    setOpen(false);
    // What was pressed goes with the list, and what opens gives the focus back to what had it.
    buttonRef.current?.focus();
    setActiveSpace(issue.spaceId);
    await loadBoard();
    if (artifactId) openArtifact(artifactId, { kind: 'board', taskId: issue.id });
    else openDetailPanel({ id: issue.id, key: issue.key, title: issue.title, type: 'chore', createdAt: '', updatedAt: '' });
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
        aria-label={count > 0 ? `For you · ${count}` : 'For you'}
        data-testid="notifications-button"
        className={`relative ${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_FILLED} ${count > 0 ? 'text-text-primary' : 'text-text-secondary'}`}
      >
        <span className={BAR_ICON} aria-hidden="true">notifications</span>
        {count > 0 && (
          // On the corner of the circle, off the bell; more digits grow inwards, away from the account.
          <span
            data-testid="notifications-badge"
            className="absolute -top-1 -right-1 min-w-4 h-4 px-0.5 rounded-full bg-primary text-on-primary ring-2 ring-background text-[10px] font-bold leading-4 text-center tabular-nums"
          >
            {count > BADGE_MAX ? `${BADGE_MAX}+` : count}
          </span>
        )}
      </button>

      {open && (
        // From 0.25rem below the header (3.5rem) to 0.5rem from the end of what is in sight at most, over a phone's keyboard.
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={-1}
          data-testid="notifications-panel"
          className={`${PANEL} top-[calc(var(--visible-top,0px)+3.75rem)] max-h-[calc(var(--visible-height,100dvh)-4.25rem)] sm:top-10 sm:right-0 sm:w-96 sm:max-h-[min(70dvh,var(--visible-height,100dvh)-4.25rem)] sm:origin-[calc(100%-1.125rem)_top] overscroll-contain p-1.5 outline-none`}
        >
          <h2 id={titleId} className="px-2.5 pt-2 pb-1.5 text-sm font-semibold text-text-primary">For you</h2>
          <WaitingList panelRef={panelRef} onOpen={(issue, artifactId) => void show(issue, artifactId)} />
          {total > issues.length && <p className="px-2.5 py-2 text-xs text-text-secondary">And {total - issues.length} more.</p>}
          <PhoneAlerts panelRef={panelRef} />
        </div>
      )}
    </div>
  );
}
