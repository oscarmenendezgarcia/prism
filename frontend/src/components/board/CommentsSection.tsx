/**
 * CommentsSection — threaded comment list + new-comment form for the TaskDetailPanel.
 *
 * Layout:
 *   - Questions: amber/yellow pill header + "pending" / "resolved" badge + body text
 *   - Answers: 12px left-indent, grey-neutral colour, nested under their parent question
 *   - Notes: grey-neutral, no threading badge
 *   - Answer form: inline textarea + submit, rendered under every open (unresolved) question
 *   - Add-comment form: textarea for loose notes
 *
 * ADR-1 (task-comments): reads task.comments[] (embedded in Task, returned by GET task).
 * Wire-up: caller supplies spaceId/taskId/comments and callbacks so this component stays pure.
 */

import React, { useCallback, useState } from 'react';
import type { Comment } from '@/types';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { WorkerMark } from '@/components/shared/WorkerChip';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { useNow } from '@/hooks/useNow';
import { workerTitle } from '@/utils/workers';
import { Button } from '@/components/shared/Button';
import { useAuthStore, useCanEdit } from '@/stores/useAuthStore';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CommentsSectionProps {
  spaceId: string;
  taskId: string;
  comments: Comment[];
  /** Called after a new comment is submitted so the parent can refresh the task. */
  onCommentCreated: (payload: { author: string; text: string; type: Comment['type']; parentId?: string }) => Promise<void>;
  /** Called when a question is resolved/un-resolved. */
  onCommentUpdated: (commentId: string, patch: { resolved?: boolean; text?: string }) => Promise<void>;
  /** Called when an open question is answered (posts the answer + resolves the question). */
  onAnswerQuestion: (commentId: string, text: string) => Promise<void>;
  /** When set, the comment form also offers to send the text to the agent as changes to make. */
  onRequestChanges?: (text: string) => Promise<void>;
  /** Whether interactions are disabled (e.g. while a mutation is in flight). */
  disabled?: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function unresolvedQuestionCount(comments: Comment[]): number {
  return comments.filter((c) => c.type === 'question' && !c.resolved).length;
}

// ---------------------------------------------------------------------------
// CommentBubble — renders one comment
// ---------------------------------------------------------------------------

interface CommentBubbleProps {
  comment: Comment;
  isAnswer: boolean;
  onResolveToggle?: (commentId: string, resolved: boolean) => void;
  disabled?: boolean;
}

function CommentBubble({ comment, isAnswer, onResolveToggle, disabled }: CommentBubbleProps) {
  const now = useNow(60_000);
  const isQuestion = comment.type === 'question';

  return (
    <div
      className={['flex gap-3', isAnswer ? 'ml-5 pl-3 border-l border-border' : ''].filter(Boolean).join(' ')}
      data-testid="comment-bubble"
    >
      {/* Avatar: an agent's harness mark, so its name is said once, in the header */}
      {comment.worker ? (
        <span className="mt-0.5" title={workerTitle(comment.worker)}><WorkerMark worker={comment.worker} size="avatar" /></span>
      ) : (
        <div className="w-8 h-8 rounded-full bg-primary/15 text-primary text-[13px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5 select-none">
          {comment.author[0].toUpperCase()}
        </div>
      )}

      {/* Content */}
      <div className={[
        'flex flex-col gap-2 flex-1 min-w-0 px-3 py-2.5 rounded-lg border',
        isQuestion && comment.resolved
          ? 'bg-surface border-border opacity-60'
          : isQuestion
          ? 'bg-warning/[0.06] border-warning/20'
          : 'bg-surface-elevated border-border',
      ].join(' ')}>
        {/* Name + timestamp row */}
        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="text-[13px] font-semibold text-text-primary leading-none" data-testid="comment-author">
            {comment.worker
              ? <>{comment.worker.harnessLabel}<span className="font-normal text-text-tertiary"> · </span><span className="font-normal text-text-secondary">{comment.worker.member.name}</span></>
              : comment.author}
          </span>
          <time dateTime={comment.createdAt} title={formatTimestamp(comment.createdAt)} className="text-[11px] text-text-tertiary leading-none">
            {formatRelativeTime(comment.createdAt, now)}
          </time>

          {/* Badges */}
          {isQuestion && (
            <span
              data-testid="comment-type-badge"
              className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide leading-none ${
                comment.resolved ? 'bg-success/[0.12] text-success' : 'bg-warning/[0.15] text-warning'
              }`}
            >
              {comment.resolved ? 'resolved' : 'question'}
            </span>
          )}

          {/* Resolve toggle */}
          {isQuestion && onResolveToggle && !disabled && (
            <button
              type="button"
              onClick={() => onResolveToggle(comment.id, !comment.resolved)}
              aria-label={comment.resolved ? 'Mark as unresolved' : 'Resolve without answering'}
              title={comment.resolved ? 'Mark as unresolved' : 'Resolve without answering'}
              className="ml-auto flex-shrink-0 flex items-center justify-center w-5 h-5 rounded-full hover:bg-surface-variant text-text-secondary hover:text-primary focus:outline-hidden focus:ring-2 focus:ring-primary transition-colors duration-fast"
            >
              <span className="material-symbols-outlined text-[14px] leading-none" aria-hidden="true">
                {comment.resolved ? 'undo' : 'check_circle'}
              </span>
            </button>
          )}
        </div>

        {/* Body */}
        <p className="text-[13px] text-text-secondary leading-relaxed whitespace-pre-wrap break-words">
          {comment.text}
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AddCommentForm — inline form to post a new comment
// ---------------------------------------------------------------------------

interface AddCommentFormProps {
  onSubmit: (type: Comment['type'], text: string) => Promise<void>;
  onRequestChanges?: (text: string) => Promise<void>;
  disabled?: boolean;
}

function AddCommentForm({ onSubmit, onRequestChanges, disabled }: AddCommentFormProps) {
  const initial = useAuthStore((s) => s.status?.user?.name?.[0]?.toUpperCase()) ?? 'Y';
  const [text, setText]             = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed || submitting || disabled) return;
    setSubmitting(true);
    try {
      await onSubmit('note', trimmed);
      setText('');
    } finally {
      setSubmitting(false);
    }
  }, [text, onSubmit, submitting, disabled]);

  const handleRequestChanges = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed || submitting || disabled || !onRequestChanges) return;
    setSubmitting(true);
    try {
      await onRequestChanges(trimmed);
      setText('');
    } catch {
      // The store already showed the error as a toast. Keep the draft to retry.
    } finally {
      setSubmitting(false);
    }
  }, [text, onRequestChanges, submitting, disabled]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }, [handleSubmit]);

  return (
    <div className="flex flex-col gap-2 pt-4 border-t border-border" data-testid="add-comment-form">
    <div className="flex gap-3">
      {/* Avatar */}
      <div className="w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center flex-shrink-0 mt-1">
        {initial}
      </div>
      {/* Textarea */}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled || submitting}
        rows={1}
        placeholder="Write a comment..."
        aria-label="Write a comment"
        className="flex-1 min-w-0 bg-surface-elevated border border-border rounded-lg px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary resize-none focus:outline-none focus:ring-1 focus:ring-primary/50 focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed transition-ui duration-fast"
      />
    </div>
    {onRequestChanges && (
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" disabled={disabled || submitting || !text.trim()} onClick={() => { void handleSubmit(); }}>
          Just comment
        </Button>
        <Button variant="primary" size="sm" disabled={disabled || submitting || !text.trim()} onClick={() => { void handleRequestChanges(); }}>
          Request changes
        </Button>
      </div>
    )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// AnswerForm — inline form to answer an open question
// ---------------------------------------------------------------------------

interface AnswerFormProps {
  questionId: string;
  questionAuthor: string;
  /** Answers the agent that asked suggests: one click sends one. */
  options?: string[];
  onAnswer: (commentId: string, text: string) => Promise<void>;
  disabled?: boolean;
}

function AnswerForm({ questionId, questionAuthor, options, onAnswer, disabled }: AnswerFormProps) {
  const [text, setText]           = useState('');
  const [submitting, setSubmitting] = useState(false);

  const trimmed = text.trim();

  const handleSubmit = useCallback(async () => {
    if (!trimmed || submitting || disabled) return;
    setSubmitting(true);
    try {
      await onAnswer(questionId, trimmed);
      setText('');
    } catch {
      // The store action already surfaced the failure as a toast; keep the
      // draft so the user can retry without retyping their answer.
      console.warn('[CommentsSection] answer submit failed — draft preserved');
    } finally {
      setSubmitting(false);
    }
  }, [questionId, trimmed, submitting, disabled, onAnswer]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  }, [handleSubmit]);

  const sendOption = (option: string) => {
    if (submitting || disabled) return;
    setSubmitting(true);
    onAnswer(questionId, option)
      .catch(() => console.warn('[CommentsSection] quick answer failed'))
      .finally(() => setSubmitting(false));
  };

  return (
    <div className="ml-11 pl-3 border-l border-border/60 mt-2 flex flex-col gap-2">
      {options && options.length > 0 && (
        <div role="group" aria-label="Suggested answers" className="flex flex-wrap gap-1.5" data-testid="answer-options">
          {options.map((option) => (
            <Button key={option} variant="outlined" size="sm" disabled={disabled || submitting} onClick={() => sendOption(option)}>
              {option}
            </Button>
          ))}
        </div>
      )}
    <div
      className="flex items-start gap-2"
      data-testid="answer-form"
    >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled || submitting}
        rows={1}
        placeholder={`Write an answer…`}
        aria-label={`Answer to question from ${questionAuthor}`}
        className="flex-1 min-w-0 bg-surface border border-warning/25 rounded-lg px-3 py-2 text-[13px] text-text-primary placeholder:text-text-tertiary resize-none focus:outline-none focus:ring-1 focus:ring-warning/50 focus:border-warning/50 disabled:opacity-50 disabled:cursor-not-allowed transition-ui duration-fast"
      />
      <Button
        variant="primary"
        size="sm"
        disabled={disabled || submitting || !trimmed}
        onClick={() => { void handleSubmit(); }}
      >
        {submitting ? 'Answering…' : 'Answer'}
      </Button>
    </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// CommentsSection — main export
// ---------------------------------------------------------------------------

export function CommentsSection({
  comments,
  onCommentCreated,
  onCommentUpdated,
  onAnswerQuestion,
  onRequestChanges,
  disabled: disabledProp,
}: CommentsSectionProps): React.ReactElement {
  // The server signs comments with who is signed in.
  const author = 'user';
  const canEdit = useCanEdit();
  const disabled = disabledProp || !canEdit;

  const handleSubmit = useCallback(
    (type: Comment['type'], text: string) =>
      onCommentCreated({ author, text, type }),
    [onCommentCreated],
  );

  const handleResolveToggle = useCallback(
    (commentId: string, resolved: boolean) =>
      onCommentUpdated(commentId, { resolved }),
    [onCommentUpdated],
  );

  // Build a lookup: questionId → answers[]
  const answersByParent: Record<string, Comment[]> = {};
  for (const c of comments) {
    if (c.type === 'answer' && c.parentId) {
      if (!answersByParent[c.parentId]) answersByParent[c.parentId] = [];
      answersByParent[c.parentId].push(c);
    }
  }

  // Top-level items: notes + questions (answers are nested under questions)
  const topLevel = comments.filter((c) => c.type !== 'answer' || !c.parentId);

  const unresolved = unresolvedQuestionCount(comments);

  return (
    <div className="flex flex-col gap-4" data-testid="comments-section">
      {unresolved > 0 && (
        <div>
          <span
            className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-warning/[0.15] text-warning leading-none"
            data-testid="unresolved-badge"
            aria-label={`${unresolved} unresolved question${unresolved !== 1 ? 's' : ''}`}
          >
            {unresolved} pending
          </span>
        </div>
      )}

      {/* Thread */}
      {topLevel.length > 0 && (
        <div className="flex flex-col gap-4" aria-label="Comment thread">
          {topLevel.map((comment) => (
            <React.Fragment key={comment.id}>
              <CommentBubble
                comment={comment}
                isAnswer={false}
                onResolveToggle={comment.type === 'question' ? handleResolveToggle : undefined}
                disabled={disabled}
              />
              {/* Inline answer form — only for open questions */}
              {comment.type === 'question' && !comment.resolved && !disabled && onAnswerQuestion && (
                <AnswerForm
                  questionId={comment.id}
                  questionAuthor={comment.author}
                  options={comment.options}
                  onAnswer={onAnswerQuestion}
                />
              )}
              {/* Nested answers — indented under parent */}
              {(answersByParent[comment.id] ?? []).map((answer) => (
                <CommentBubble
                  key={answer.id}
                  comment={answer}
                  isAnswer={true}
                  disabled={disabled}
                />
              ))}
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Add-comment form */}
      {canEdit && <AddCommentForm onSubmit={handleSubmit} onRequestChanges={onRequestChanges} disabled={disabled} />}
    </div>
  );
}
