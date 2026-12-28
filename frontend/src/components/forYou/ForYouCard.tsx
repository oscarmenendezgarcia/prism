/**
 * One of what waits for you: who asks, about which issue and since when, all it says, and under it the answer.
 * A question is answered with one of the answers its agent proposes, or with another one written here. Work
 * is approved, or sent back with what has to change; approving it without having opened it asks first. What
 * only tells something, such as an agent that did not go on, opens its issue.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import * as api from '@/api/client';
import { ResultList } from '@/components/artifacts/IssueArtifacts';
import { AnswerForm } from '@/components/board/AnswerForm';
import { AnswerOptions } from '@/components/board/AnswerOptions';
import { PullRequestPill } from '@/components/board/PullRequestPill';
import { ReviewActions } from '@/components/board/ReviewActions';
import { NotesToSend } from '@/components/board/WaitPanel';
import { Button } from '@/components/shared/Button';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { HarnessMark } from '@/components/shared/WorkerChip';
import { useNow } from '@/hooks/useNow';
import { usePolled } from '@/hooks/usePolled';
import { focusKeeper, type Sender } from '@/hooks/useSend';
import { keepAnswerDraft, useAnswerDraft } from '@/stores/useAnswerDrafts';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useForYou, useStillWaits, waitKey } from '@/stores/useForYou';
import { useWaitingStore } from '@/stores/useWaitingStore';
import type { WaitingIssue } from '@/types';
import { getGradient, getInitial } from '@/utils/avatar';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { askedBy, isOwnWork, mayAnswer, sideName } from '@/utils/waits';

/** What the agent reads as the answer, when it was given where Prism does not see it. */
const ANSWERED_IN_CHAT = 'Already answered in your chat. If you do not have the answer there, ask again.';

/** The longest first paragraph that reads as a title: over it, all of it is text. */
const LEAD_MAX = 160;

/** Its first paragraph, or its heading, as the title of the rest. */
const LEAD =
  'text-text-secondary [&>div>:is(p,h4,h5,h6):first-child]:text-lg [&>div>:is(p,h4,h5,h6):first-child]:leading-snug ' +
  '[&>div>:is(p,h4,h5,h6):first-child]:font-bold [&>div>:is(p,h4,h5,h6):first-child]:text-text-primary';

const WIDE_BUTTON = 'flex-1 max-sm:touch-hit pointer-coarse:touch-hit';

/** Opens something of the issue in its space; «For you» waits under it. */
function show(issue: WaitingIssue, open: (app: ReturnType<typeof useAppStore.getState>) => void): void {
  const app = useAppStore.getState();
  useForYou.getState().markSeen();
  app.setActiveSpace(issue.spaceId);
  void app.loadBoard();
  open(app);
}

const openIssue = (issue: WaitingIssue) => show(issue, (app) => app.openDetailPanel({ id: issue.id, key: issue.key, title: issue.title, type: 'chore', createdAt: '', updatedAt: '' }));
const openResult = (issue: WaitingIssue, artifactId: string) => show(issue, (app) => app.openArtifact(artifactId, { kind: 'for-you', taskId: issue.id }));

/** Sends from here: what came of it is said over the next one, and why it was not sent, here. */
function useForYouSender(): Sender {
  const busy = useForYou((s) => s.isSending);
  const send: Sender['send'] = async (call, done) => {
    const giveBack = focusKeeper();
    await useForYou.getState().send(call, done);
    if (useForYou.getState().failure) giveBack();
  };
  return { busy, send };
}

/** Why the answer to this one was not sent. There before it says anything, or a screen reader might not say it. */
function Failure({ of, hasText }: { of: string; hasText: boolean }) {
  const why = useForYou(({ failure }) => (failure?.key === of ? failure.why : null));
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (why) ref.current?.scrollIntoView?.({ block: 'nearest' }); }, [why]);
  return <p ref={ref} role="alert" className="px-3 py-2 rounded-note bg-error-container text-sm text-error empty:sr-only">{why && `It was not sent. ${why}${hasText ? ' What you wrote is still here.' : ''}`}</p>;
}

/** Who asks: an agent by the mark of its harness, a person by their initial. */
function Mark({ issue: { from } }: { issue: WaitingIssue }) {
  if (from.agent) return <HarnessMark harness={from.agent.harness} />;
  return <span aria-hidden="true" className={`flex-shrink-0 grid place-items-center w-[18px] h-[18px] rounded-full text-[10px] font-bold leading-none text-harness-ink ${getGradient(from.name)}`}>{getInitial(from.name)}</span>;
}

/** What is asked, or what was handed in, whole. */
function Says({ id, text }: { id: string; text: string }) {
  const [lead] = text.split(/^#{1,6}\s/.test(text) ? '\n' : /\n\s*\n/, 1);
  const hasLead = lead.length <= LEAD_MAX && !lead.includes('\n');
  return (
    <div id={id} className={`[&>div]:text-[15px] leading-normal ${hasLead ? LEAD : 'text-text-primary'}`}>
      <MarkdownViewer content={text} variant="comment" />
    </div>
  );
}

interface FrameProps {
  issue: WaitingIssue;
  saysId: string;
  /** Under what it says, on the same sheet. */
  children?: ReactNode;
  actions: ReactNode;
}

/** The sheet with what waits, and what can be done about it at the end of the screen. */
function Frame({ issue, saysId, children, actions }: FrameProps) {
  const me = useAuthStore((s) => s.status?.user);
  const now = useNow(60_000);
  const ref = useRef<HTMLElement>(null);
  const leadId = useId();
  // The one before went with its focus.
  useEffect(() => { requestAnimationFrame(() => ref.current?.focus({ preventScroll: true })); }, []);
  return (
    <>
      <section ref={ref} tabIndex={-1} aria-labelledby={leadId} aria-describedby={issue.text ? saysId : undefined} data-testid="for-you-card" className={`flex-shrink-0 flex flex-col gap-3 rounded-doc bg-surface px-4 py-4 outline-none animate-fade-in-up ${mayAnswer(issue, me) ? 'shadow-card-waiting' : 'shadow-card'}`}>
        <p className="flex items-center gap-2 text-[13.5px] font-semibold text-text-secondary">
          <Mark issue={issue} />
          <span id={leadId} className="min-w-0 break-words">{askedBy(issue, me)}</span>
          <time dateTime={issue.since} title={formatTimestamp(issue.since)} className="ml-auto flex-shrink-0 font-medium">{formatRelativeTime(issue.since, now)}</time>
        </p>
        {issue.text && <Says id={saysId} text={issue.text} />}
        {children}
        <button type="button" onClick={() => openIssue(issue)} aria-label={`Open ${issue.key}, ${issue.title}, in ${issue.spaceName}`} data-testid="for-you-issue" className="flex items-center gap-2 -mx-4 -mb-4 px-4 py-3 max-sm:touch-hit border-t border-border-subtle rounded-b-doc text-left hover:bg-surface-sunken focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary transition-colors duration-fast">
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-text-tertiary tabular-nums truncate">{issue.key} · {issue.spaceName}</span>
            <span className="block text-[13.5px] font-semibold text-text-primary line-clamp-2 break-words">{issue.title}</span>
          </span>
          <span className="material-symbols-outlined text-[18px] leading-none text-text-tertiary flex-shrink-0" aria-hidden="true">chevron_right</span>
        </button>
      </section>
      <div className="flex-shrink-0 flex flex-col gap-3 mt-auto pt-4">{actions}</div>
    </>
  );
}

function Later({ busy = false }: { busy?: boolean }) {
  return <Button variant="ghost" className={`${WIDE_BUTTON} text-text-secondary`} disabled={busy} onClick={useForYou.getState().leaveForLater}>Later</Button>;
}

function Question({ issue }: { issue: WaitingIssue }) {
  const key = waitKey(issue);
  const draft = useAnswerDraft(key);
  const { busy, send } = useForYouSender();
  const { options } = issue;
  const [writes, setWrites] = useState(!options || draft !== '');
  // The field takes the keyboard when it is asked for, not when it is there from the start.
  const [isAsked, setIsAsked] = useState(false);
  const writeRef = useRef<HTMLButtonElement>(null);
  const saysId = useId();
  const sameIssue = useWaitingStore((s) => s.issues.filter(({ id, kind }) => id === issue.id && kind === 'question').length);

  const answer = (text: string, done = `Answer sent to ${sideName(issue.from)}`) =>
    void send(() => api.answerWait(issue.spaceId, issue.id, { text, questionId: issue.questionId }), done);

  return (
    <Frame
      issue={issue}
      saysId={saysId}
      actions={(
        <>
          {options && <AnswerOptions options={options} busy={busy} onPick={answer} describedBy={saysId} />}
          {writes ? (
            <AnswerForm
              label="Your answer"
              action="Answer"
              size="lg"
              busy={busy}
              describedBy={saysId}
              draft={draft}
              onDraft={(text) => keepAnswerDraft(key, text)}
              isKept
              autoFocus={isAsked}
              onCancel={options && (() => { setWrites(false); requestAnimationFrame(() => writeRef.current?.focus()); })}
              onSend={answer}
            />
          ) : (
            <Button ref={writeRef} variant="ghost" className="max-sm:touch-hit pointer-coarse:touch-hit" disabled={busy} onClick={() => { setIsAsked(true); setWrites(true); }}>Write another answer…</Button>
          )}
          <Failure of={key} hasText={draft !== ''} />
          <div className="flex gap-2">
            <Later busy={busy} />
            <Button variant="ghost" className={`${WIDE_BUTTON} text-text-secondary`} disabled={busy} title="You told its agent in your chat" onClick={() => answer(ANSWERED_IN_CHAT, 'Its agent will look for your answer in the chat')}>Already answered in chat</Button>
          </div>
        </>
      )}
    >
      {sameIssue > 1 && <p className="text-xs text-text-secondary">One of {sameIssue} questions about this issue.</p>}
    </Frame>
  );
}

function Review({ issue }: { issue: WaitingIssue }) {
  const { spaceId, id, key: issueKey } = issue;
  const key = waitKey(issue);
  const me = useAuthStore((s) => s.status?.user);
  const draft = useAnswerDraft(key);
  const [step, setStep] = useState<'choose' | 'send-back' | 'approve'>(draft ? 'send-back' : 'choose');
  const sender = useForYouSender();
  const isSeen = useForYou((s) => s.seen.includes(key));
  const { data: task } = usePolled(`${spaceId}/${id}`, (etag) => api.getTaskForPanel(spaceId, id, etag));
  const { data: made, failed } = usePolled(`${spaceId}/${id}`, (etag) => api.listArtifacts(spaceId, id, etag));
  const saysId = useId();

  const results = made?.artifacts ?? null;
  const prUrl = task?.prUrl;
  const hasNothing = results?.length === 0 && task !== null && !prUrl;
  const caution = isSeen ? undefined
    : hasNothing ? 'It has no result to open: all there is to see is here. Approving finishes the issue.'
      : 'You have not opened the result. Approving finishes the issue.';

  return (
    <Frame
      issue={issue}
      saysId={saysId}
      actions={(
        <>
          <NotesToSend taskId={id} />
          <ReviewActions state={{ step, setStep, draft, setDraft: (text) => keepAnswerDraft(key, text) }} isKept wait={issue} spaceId={spaceId} taskId={id} sender={sender} caution={caution} wide size="lg" />
          <Failure of={key} hasText={draft !== ''} />
          <div className="flex"><Later busy={sender.busy} /></div>
        </>
      )}
    >
      {isOwnWork(issue, me) && <p className="text-xs text-text-secondary">This is your own work: the history will say that you approved it.</p>}
      {results === null && !failed && <div role="status" className="h-14 rounded-[14px] bg-surface-variant/60 motion-safe:animate-pulse"><span className="sr-only">Loading results</span></div>}
      {failed && <p className="text-xs text-text-secondary">The results could not be loaded yet.</p>}
      {results !== null && results.length > 0 && <ResultList spaceId={spaceId} results={results} onOpen={(artifactId) => openResult(issue, artifactId)} />}
      {prUrl && (
        <a href={prUrl} target="_blank" rel="noopener noreferrer" onClick={useForYou.getState().markSeen} aria-label={`Open the pull request of ${issueKey}`} data-testid="for-you-pr" className="flex items-center flex-wrap gap-2 max-sm:touch-hit rounded-xs text-[13.5px] font-semibold text-on-primary-container underline-offset-2 hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary">
          {task?.pullRequest && <PullRequestPill pullRequest={task.pullRequest} />}
          Open the pull request
          <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">open_in_new</span>
        </a>
      )}
    </Frame>
  );
}

/** Nothing to answer: to whoever only looks, or what an agent has to pick up. */
function Notice({ issue }: { issue: WaitingIssue }) {
  return (
    <Frame
      issue={issue}
      saysId={useId()}
      actions={(
        <>
          <Button variant="primary" size="lg" className="max-sm:touch-hit pointer-coarse:touch-hit" onClick={() => openIssue(issue)}>Open the issue</Button>
          <div className="flex"><Later /></div>
        </>
      )}
    />
  );
}

/** Someone else settled it while an answer was being written: what was written is not thrown away in silence. */
function NoLongerWaits({ issue }: { issue: WaitingIssue }) {
  const [draft] = useState(useAnswerDraft(waitKey(issue)));
  const ref = useRef<HTMLElement>(null);
  const headingId = useId();
  const hasMore = useWaitingStore((s) => s.issues.some(({ id }) => id === issue.id));
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <section ref={ref} tabIndex={-1} aria-labelledby={headingId} data-testid="for-you-gone" className="flex flex-col gap-3 rounded-doc bg-surface shadow-card px-4 py-4 outline-none">
      <h3 id={headingId} className="text-lg font-bold leading-snug text-text-primary">{issue.key} {hasMore ? 'has changed' : 'no longer waits for you'}</h3>
      <p className="text-sm text-text-secondary">{hasMore ? 'What you were answering no longer waits for you.' : 'It was settled somewhere else while you were writing.'} This was not sent:</p>
      <blockquote className="pl-3 border-l-2 border-border text-[15px] text-text-primary whitespace-pre-wrap break-words">{draft}</blockquote>
      <div className="flex gap-2 mt-1">
        <Button variant="outlined" size="lg" className={WIDE_BUTTON} onClick={() => openIssue(issue)}>Open the issue</Button>
        <Button variant="primary" size="lg" className={WIDE_BUTTON} onClick={useForYou.getState().goOn}>Go on</Button>
      </div>
    </section>
  );
}

export function ForYouCard({ issue }: { issue: WaitingIssue }) {
  const me = useAuthStore((s) => s.status?.user);
  const stillWaits = useStillWaits(issue);
  const isSending = useForYou((s) => s.isSending);
  if (!stillWaits && !isSending) return <NoLongerWaits issue={issue} />;
  if (!mayAnswer(issue, me)) return <Notice issue={issue} />;
  return issue.kind === 'review' ? <Review issue={issue} /> : <Question issue={issue} />;
}
