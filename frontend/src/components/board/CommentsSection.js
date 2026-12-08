import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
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
 * Questions and answers are only those of a run of Prism's own executor: an external agent
 * asks in its own harness, and its comments here are notes.
 *
 * ADR-1 (task-comments): reads task.comments[] (embedded in Task, returned by GET task).
 * Wire-up: caller supplies spaceId/taskId/comments and callbacks so this component stays pure.
 */
import React, { useCallback, useState } from 'react';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { WorkerMark } from '@/components/shared/WorkerChip';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { useNow } from '@/hooks/useNow';
import { workerTitle } from '@/utils/workers';
import { Button } from '@/components/shared/Button';
import { useAuthStore, useCanEdit } from '@/stores/useAuthStore';
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function unresolvedQuestionCount(comments) {
    return comments.filter((c) => c.type === 'question' && !c.resolved).length;
}
function CommentBubble({ comment, isAnswer, onResolveToggle, disabled }) {
    const now = useNow(60_000);
    const isQuestion = comment.type === 'question';
    return (_jsxs("div", { className: ['flex gap-3', isAnswer ? 'ml-5 pl-3 border-l border-border' : ''].filter(Boolean).join(' '), "data-testid": "comment-bubble", children: [comment.worker ? (_jsx("span", { className: "mt-0.5", title: workerTitle(comment.worker), children: _jsx(WorkerMark, { worker: comment.worker, size: "avatar" }) })) : (_jsx("div", { className: "w-8 h-8 rounded-full bg-primary/15 text-primary text-[13px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5 select-none", children: comment.author[0].toUpperCase() })), _jsxs("div", { className: [
                    'flex flex-col gap-2 flex-1 min-w-0 px-3 py-2.5 rounded-lg border',
                    isQuestion && comment.resolved
                        ? 'bg-surface border-border opacity-60'
                        : isQuestion
                            ? 'bg-warning/[0.06] border-warning/20'
                            : 'bg-surface-elevated border-border',
                ].join(' '), children: [_jsxs("div", { className: "flex items-baseline gap-2 flex-wrap", children: [_jsx("span", { className: "text-[13px] font-semibold text-text-primary leading-none", "data-testid": "comment-author", children: comment.worker
                                    ? _jsxs(_Fragment, { children: [comment.worker.harnessLabel, _jsx("span", { className: "font-normal text-text-tertiary", children: " \u00B7 " }), _jsx("span", { className: "font-normal text-text-secondary", children: comment.worker.member.name })] })
                                    : comment.author }), _jsx("time", { dateTime: comment.createdAt, title: formatTimestamp(comment.createdAt), className: "text-[11px] text-text-tertiary leading-none", children: formatRelativeTime(comment.createdAt, now) }), isQuestion && (_jsx("span", { "data-testid": "comment-type-badge", className: `inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide leading-none ${comment.resolved ? 'bg-success/[0.12] text-success' : 'bg-warning/[0.15] text-warning'}`, children: comment.resolved ? 'resolved' : 'question' })), isQuestion && onResolveToggle && !disabled && (_jsx("button", { type: "button", onClick: () => onResolveToggle(comment.id, !comment.resolved), "aria-label": comment.resolved ? 'Mark as unresolved' : 'Resolve without answering', title: comment.resolved ? 'Mark as unresolved' : 'Resolve without answering', className: "ml-auto flex-shrink-0 flex items-center justify-center w-5 h-5 rounded-full hover:bg-surface-variant text-text-secondary hover:text-primary focus:outline-hidden focus:ring-2 focus:ring-primary transition-colors duration-fast", children: _jsx("span", { className: "material-symbols-outlined text-[14px] leading-none", "aria-hidden": "true", children: comment.resolved ? 'undo' : 'check_circle' }) }))] }), _jsx("p", { className: "text-[13px] text-text-secondary leading-relaxed whitespace-pre-wrap break-words", children: comment.text })] })] }));
}
function AddCommentForm({ onSubmit, onRequestChanges, disabled }) {
    const initial = useAuthStore((s) => s.status?.user?.name?.[0]?.toUpperCase()) ?? 'Y';
    const [text, setText] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const handleSubmit = useCallback(async () => {
        const trimmed = text.trim();
        if (!trimmed || submitting || disabled)
            return;
        setSubmitting(true);
        try {
            await onSubmit('note', trimmed);
            setText('');
        }
        finally {
            setSubmitting(false);
        }
    }, [text, onSubmit, submitting, disabled]);
    const handleRequestChanges = useCallback(async () => {
        const trimmed = text.trim();
        if (!trimmed || submitting || disabled || !onRequestChanges)
            return;
        setSubmitting(true);
        try {
            await onRequestChanges(trimmed);
            setText('');
        }
        catch {
            // The store already showed the error as a toast. Keep the draft to retry.
        }
        finally {
            setSubmitting(false);
        }
    }, [text, onRequestChanges, submitting, disabled]);
    const handleKeyDown = useCallback((e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSubmit();
        }
    }, [handleSubmit]);
    return (_jsxs("div", { className: "flex flex-col gap-2 pt-4 border-t border-border", "data-testid": "add-comment-form", children: [_jsxs("div", { className: "flex gap-3", children: [_jsx("div", { className: "w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center flex-shrink-0 mt-1", children: initial }), _jsx("textarea", { value: text, onChange: (e) => setText(e.target.value), onKeyDown: handleKeyDown, disabled: disabled || submitting, rows: 1, placeholder: "Write a comment...", "aria-label": "Write a comment", className: "flex-1 min-w-0 bg-surface-elevated border border-border rounded-lg px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary resize-none focus:outline-none focus:ring-1 focus:ring-primary/50 focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed transition-ui duration-fast" })] }), onRequestChanges && (_jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { variant: "ghost", size: "sm", disabled: disabled || submitting || !text.trim(), onClick: () => { void handleSubmit(); }, children: "Just comment" }), _jsx(Button, { variant: "primary", size: "sm", disabled: disabled || submitting || !text.trim(), onClick: () => { void handleRequestChanges(); }, children: "Request changes" })] }))] }));
}
function AnswerForm({ questionId, questionAuthor, onAnswer, disabled }) {
    const [text, setText] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const trimmed = text.trim();
    const handleSubmit = useCallback(async () => {
        if (!trimmed || submitting || disabled)
            return;
        setSubmitting(true);
        try {
            await onAnswer(questionId, trimmed);
            setText('');
        }
        catch {
            // The store action already surfaced the failure as a toast; keep the
            // draft so the user can retry without retyping their answer.
            console.warn('[CommentsSection] answer submit failed — draft preserved');
        }
        finally {
            setSubmitting(false);
        }
    }, [questionId, trimmed, submitting, disabled, onAnswer]);
    const handleKeyDown = useCallback((e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void handleSubmit();
        }
    }, [handleSubmit]);
    return (_jsxs("div", { className: "ml-11 pl-3 border-l border-border/60 mt-2 flex items-start gap-2", "data-testid": "answer-form", children: [_jsx("textarea", { value: text, onChange: (e) => setText(e.target.value), onKeyDown: handleKeyDown, disabled: disabled || submitting, rows: 1, placeholder: `Write an answer…`, "aria-label": `Answer to question from ${questionAuthor}`, className: "flex-1 min-w-0 bg-surface border border-warning/25 rounded-lg px-3 py-2 text-[13px] text-text-primary placeholder:text-text-tertiary resize-none focus:outline-none focus:ring-1 focus:ring-warning/50 focus:border-warning/50 disabled:opacity-50 disabled:cursor-not-allowed transition-ui duration-fast" }), _jsx(Button, { variant: "primary", size: "sm", disabled: disabled || submitting || !trimmed, onClick: () => { void handleSubmit(); }, children: submitting ? 'Answering…' : 'Answer' })] }));
}
// ---------------------------------------------------------------------------
// CommentsSection — main export
// ---------------------------------------------------------------------------
export function CommentsSection({ comments, onCommentCreated, onCommentUpdated, onAnswerQuestion, onRequestChanges, disabled: disabledProp, }) {
    // The server signs comments with who is signed in.
    const author = 'user';
    const canEdit = useCanEdit();
    const disabled = disabledProp || !canEdit;
    const handleSubmit = useCallback((type, text) => onCommentCreated({ author, text, type }), [onCommentCreated]);
    const handleResolveToggle = useCallback((commentId, resolved) => onCommentUpdated(commentId, { resolved }), [onCommentUpdated]);
    // Build a lookup: questionId → answers[]
    const answersByParent = {};
    for (const c of comments) {
        if (c.type === 'answer' && c.parentId) {
            if (!answersByParent[c.parentId])
                answersByParent[c.parentId] = [];
            answersByParent[c.parentId].push(c);
        }
    }
    // Top-level items: notes + questions (answers are nested under questions)
    const topLevel = comments.filter((c) => c.type !== 'answer' || !c.parentId);
    const unresolved = unresolvedQuestionCount(comments);
    return (_jsxs("div", { className: "flex flex-col gap-4", "data-testid": "comments-section", children: [unresolved > 0 && (_jsx("div", { children: _jsxs("span", { className: "inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-warning/[0.15] text-warning leading-none", "data-testid": "unresolved-badge", "aria-label": `${unresolved} unresolved question${unresolved !== 1 ? 's' : ''}`, children: [unresolved, " pending"] }) })), topLevel.length > 0 && (_jsx("div", { className: "flex flex-col gap-4", "aria-label": "Comment thread", children: topLevel.map((comment) => (_jsxs(React.Fragment, { children: [_jsx(CommentBubble, { comment: comment, isAnswer: false, onResolveToggle: comment.type === 'question' ? handleResolveToggle : undefined, disabled: disabled }), comment.type === 'question' && !comment.resolved && !disabled && onAnswerQuestion && (_jsx(AnswerForm, { questionId: comment.id, questionAuthor: comment.author, onAnswer: onAnswerQuestion })), (answersByParent[comment.id] ?? []).map((answer) => (_jsx(CommentBubble, { comment: answer, isAnswer: true, disabled: disabled }, answer.id)))] }, comment.id))) })), canEdit && _jsx(AddCommentForm, { onSubmit: handleSubmit, onRequestChanges: onRequestChanges, disabled: disabled })] }));
}
