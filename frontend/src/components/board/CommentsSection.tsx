/**
 * CommentsSection — threaded comment list + new-comment form for the TaskDetailPanel.
 *
 * Layout:
 *   - Notes: grey-neutral, no threading badge
 *   - Questions and answers of the old executor, still shown: amber pill header + "pending" /
 *     "resolved" badge; answers indented under their question. Nothing asks or answers them now:
 *     an agent asks in its own harness, and its comments here are notes.
 *   - Add-comment form: textarea for notes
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
import { useAuthStore, useCanEdit } from '@/stores/useAuthStore';
import { getGradient } from '@/utils/avatar';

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
        <div className={`w-8 h-8 rounded-full ${getGradient(comment.author)} text-white text-[13px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5 select-none`}>
          {comment.author[0].toUpperCase()}
        </div>
      )}

      {/* Content */}
      <div className={[
        // «B · Papel»: a note is text beside its author; only a question has a box, in amber.
        'flex flex-col gap-1 flex-1 min-w-0',
        isQuestion && comment.resolved
          ? 'px-3 py-2.5 rounded-note bg-surface-variant opacity-70'
          : isQuestion
          ? 'px-3 py-2.5 rounded-note bg-warning-container'
          : 'pt-0.5',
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
              className={`inline-flex items-center h-5 px-2 rounded-full text-[11px] font-bold leading-none ${
                comment.resolved ? 'bg-success-container text-success' : 'bg-surface text-warning-on'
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
              aria-label={comment.resolved ? 'Mark as unresolved' : 'Resolve'}
              title={comment.resolved ? 'Mark as unresolved' : 'Resolve'}
              className="ml-auto flex-shrink-0 flex items-center justify-center w-5 h-5 rounded-full hover:bg-surface-variant text-text-secondary hover:text-primary focus:outline-hidden focus:ring-2 focus:ring-primary transition-colors duration-fast"
            >
              <span className="material-symbols-outlined text-[14px] leading-none" aria-hidden="true">
                {comment.resolved ? 'undo' : 'check_circle'}
              </span>
            </button>
          )}
        </div>

        {/* Body */}
        <p className="text-[13.5px] text-text-primary leading-[1.5] whitespace-pre-wrap break-words">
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
  disabled?: boolean;
}

function AddCommentForm({ onSubmit, disabled }: AddCommentFormProps) {
  const name = useAuthStore((s) => s.status?.user?.name) ?? 'You';
  const initial = name[0]?.toUpperCase() ?? 'Y';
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
      <div className={`w-7 h-7 rounded-full ${getGradient(name)} text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-1.5`}>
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
        className="flex-1 min-w-0 bg-surface border border-border rounded-xl px-3.5 py-2.5 text-[13.5px] text-text-primary placeholder:text-text-tertiary resize-none focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed transition-ui duration-fast"
      />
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
            className="inline-flex items-center h-5 px-2 rounded-full text-[11px] font-bold bg-warning-container text-warning-on leading-none"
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
      {canEdit && <AddCommentForm onSubmit={handleSubmit} disabled={disabled} />}
    </div>
  );
}
