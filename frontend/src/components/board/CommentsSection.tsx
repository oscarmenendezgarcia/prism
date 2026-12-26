/**
 * CommentsSection — threaded comment list + new-comment form for the TaskDetailPanel.
 *
 * Layout:
 *   - Notes, and the questions of agents, which say so; each answer indented under its question.
 *     One still open is answered at the top of the detail (WaitPanel), and comes here after.
 *   - Add-comment form: textarea for notes
 *
 * ADR-1 (task-comments): reads task.comments[] (embedded in Task, returned by GET task).
 * Wire-up: caller supplies spaceId/taskId/comments and callbacks so this component stays pure.
 */

import React, { useCallback, useState } from 'react';
import type { Comment } from '@/types';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { WorkerMark } from '@/components/shared/WorkerChip';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { useNow } from '@/hooks/useNow';
import { workerTitle } from '@/utils/workers';
import { useAuthStore, useCanEdit } from '@/stores/useAuthStore';
import { getGradient } from '@/utils/avatar';
import { NOTE_FIELD } from '@/components/shared/fieldClasses';
import { keepFieldFocus } from '@/utils/touch';
import { unsent } from '@/utils/unsent';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CommentsSectionProps {
  spaceId: string;
  taskId: string;
  comments: Comment[];
  /** Called after a new comment is submitted so the parent can refresh the task. */
  onCommentCreated: (payload: { author: string; text: string; type: Comment['type']; parentId?: string }) => Promise<void>;
  /** Whether interactions are disabled (e.g. while a mutation is in flight). */
  disabled?: boolean;
}

// ---------------------------------------------------------------------------
// CommentBubble — renders one comment
// ---------------------------------------------------------------------------

interface CommentBubbleProps {
  comment: Comment;
  isAnswer: boolean;
}

function CommentBubble({ comment, isAnswer }: CommentBubbleProps) {
  const now = useNow(60_000);

  return (
    <div
      className={['flex gap-2.5', isAnswer ? 'ml-5 pl-3 border-l border-border' : ''].filter(Boolean).join(' ')}
      data-testid="comment-bubble"
    >
      {/* Avatar: an agent's harness mark, so its name is said once, in the header */}
      {comment.worker ? (
        <span className="flex-shrink-0" title={workerTitle(comment.worker)}><WorkerMark worker={comment.worker} size="avatar" /></span>
      ) : (
        <div className={`w-6 h-6 rounded-full ${getGradient(comment.author)} text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0 select-none`}>
          {comment.author[0].toUpperCase()}
        </div>
      )}

      {/* Content. «B · Papel»: text beside its author, with no box. */}
      <div className="flex flex-col gap-px flex-1 min-w-0">
        {/* Name + timestamp row */}
        <div className="flex items-baseline gap-1.5 flex-wrap">
          <span className="text-[13px] font-bold text-text-primary" data-testid="comment-author">
            {comment.worker
              ? <>{comment.worker.harnessLabel} <span className="font-medium text-text-secondary">· {comment.worker.member.name}</span></>
              : comment.author}
          </span>
          <time dateTime={comment.createdAt} title={formatTimestamp(comment.createdAt)} className="text-[12px] text-text-tertiary">
            {formatRelativeTime(comment.createdAt, now)}
          </time>

          {comment.type === 'question' && (
            <span data-testid="comment-type-badge" className="inline-flex items-center h-5 px-2 rounded-full bg-surface-variant text-text-secondary text-[11px] font-bold leading-none">Question</span>
          )}
          {/* Seen, it is under its question. */}
          {isAnswer && <span className="sr-only">Answer</span>}
        </div>

        {/* Body */}
        <MarkdownViewer content={comment.text} variant="comment" />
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
    // «B · Papel»: a sheet of 40px with a hairline, and nothing beside it.
    <div className="flex flex-col gap-2 pt-3" data-testid="add-comment-form" {...unsent(text.trim() !== '' && !submitting)}>
    {/* The label carries the thumb's zone on the phone, and a tap on it focuses the field. */}
    <label className="flex max-sm:touch-hit" onMouseDown={keepFieldFocus}>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled || submitting}
        rows={1}
        placeholder="Write a comment…"
        aria-label="Write a comment"
        className={`flex-1 min-w-0 h-10 ${NOTE_FIELD}`}
      />
    </label>
    </div>
  );
}

// ---------------------------------------------------------------------------
// CommentsSection — main export
// ---------------------------------------------------------------------------

export function CommentsSection({
  comments,
  onCommentCreated,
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

  return (
    <div className="flex flex-col gap-4" data-testid="comments-section">
      {/* The headings of a comment go under this one. */}
      <h3 className="sr-only">Comments</h3>

      {/* Thread */}
      {topLevel.length > 0 && (
        <div className="flex flex-col gap-3" aria-label="Comment thread">
          {topLevel.map((comment) => (
            <React.Fragment key={comment.id}>
              <CommentBubble comment={comment} isAnswer={false} />
              {/* Nested answers — indented under parent */}
              {(answersByParent[comment.id] ?? []).map((answer) => (
                <CommentBubble key={answer.id} comment={answer} isAnswer />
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
