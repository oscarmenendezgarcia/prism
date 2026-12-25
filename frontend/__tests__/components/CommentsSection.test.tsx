/**
 * Unit tests for CommentsSection component.
 * Covers: empty state, note/question/answer rendering, threading,
 *         add-comment form (type selector, submit, ⌘↵ shortcut), disabled state.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CommentsSection } from '../../src/components/board/CommentsSection';
import type { Comment } from '../../src/types';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const NOTE: Comment = {
  id: 'c-note-1',
  author: 'senior-architect',
  text: 'This is a note about the design.',
  type: 'note',
  resolved: false,
  createdAt: '2026-04-16T10:00:00.000Z',
};

const QUESTION: Comment = {
  id: 'c-q-1',
  author: 'developer-agent',
  text: 'What is the SLA requirement?',
  type: 'question',
  resolved: false,
  createdAt: '2026-04-16T11:00:00.000Z',
};

const ANSWER: Comment = {
  id: 'c-a-1',
  author: 'user',
  text: 'p99 < 200 ms',
  type: 'answer',
  parentId: 'c-q-1',
  resolved: false,
  createdAt: '2026-04-16T11:30:00.000Z',
};



// ---------------------------------------------------------------------------
// Default props factory
// ---------------------------------------------------------------------------

function makeProps(comments: Comment[] = [], overrides = {}) {
  return {
    spaceId: 'space-1',
    taskId: 'task-1',
    comments,
    onCommentCreated: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

describe('CommentsSection — empty state', () => {
  it('shows the add-comment form when comments array is empty (no empty-state text)', () => {
    render(<CommentsSection {...makeProps()} />);
    expect(screen.queryByTestId('comments-empty')).toBeNull();
    expect(screen.queryByText('No comments yet')).toBeNull();
    // Input is still present
    expect(screen.getByPlaceholderText(/write a comment/i)).toBeInTheDocument();
  });

  it('renders the add-comment form', () => {
    render(<CommentsSection {...makeProps()} />);
    expect(screen.getByTestId('add-comment-form')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Comment rendering
// ---------------------------------------------------------------------------

describe('CommentsSection — rendering comments', () => {
  it('renders a note bubble', () => {
    render(<CommentsSection {...makeProps([NOTE])} />);
    expect(screen.getByText('This is a note about the design.')).toBeInTheDocument();
    // Notes don't show a type badge — only questions do
    expect(screen.queryByTestId('comment-type-badge')).toBeNull();
  });

  it('says which is a question, answered or not, and offers nothing on it', () => {
    render(<CommentsSection {...makeProps([QUESTION, { ...QUESTION, id: 'c-q-2', resolved: true }])} />);
    expect(screen.getAllByTestId('comment-type-badge').map((badge) => badge.textContent)).toEqual(['Question', 'Question']);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('puts each answer under its question, whatever was said in between', () => {
    const second: Comment = { ...QUESTION, id: 'c-q-2', text: 'And the budget?' };
    render(<CommentsSection {...makeProps([QUESTION, NOTE, second, ANSWER, { ...ANSWER, id: 'c-a-2', parentId: 'c-q-2', text: 'None' }])} />);
    const order = [QUESTION.text, ANSWER.text, NOTE.text, second.text, 'None'];
    screen.getAllByTestId('comment-bubble').forEach((bubble, i) => expect(bubble).toHaveTextContent(order[i]));
    expect(screen.getAllByText('Answer')).toHaveLength(2);
  });

});

// ---------------------------------------------------------------------------
// Add-comment form
// ---------------------------------------------------------------------------

describe('CommentsSection — add-comment form', () => {
  it('renders a textarea with "Write a comment" placeholder', () => {
    render(<CommentsSection {...makeProps()} />);
    const textarea = screen.getByRole('textbox', { name: /write a comment/i });
    expect(textarea).toBeInTheDocument();
  });

  it('submits comment via Enter key', async () => {
    const onCommentCreated = vi.fn().mockResolvedValue(undefined);
    render(<CommentsSection {...makeProps([], { onCommentCreated })} />);

    const textarea = screen.getByRole('textbox', { name: /write a comment/i });
    fireEvent.change(textarea, { target: { value: 'Hello world' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    await waitFor(() => {
      expect(onCommentCreated).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'Hello world', type: 'note' }),
      );
    });
  });

  it('does not submit on Shift+Enter', async () => {
    const onCommentCreated = vi.fn().mockResolvedValue(undefined);
    render(<CommentsSection {...makeProps([], { onCommentCreated })} />);

    const textarea = screen.getByRole('textbox', { name: /write a comment/i });
    fireEvent.change(textarea, { target: { value: 'Multiline' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });

    await new Promise((r) => setTimeout(r, 50));
    expect(onCommentCreated).not.toHaveBeenCalled();
  });

  it('clears the textarea after successful submit', async () => {
    const onCommentCreated = vi.fn().mockResolvedValue(undefined);
    render(<CommentsSection {...makeProps([], { onCommentCreated })} />);

    const textarea = screen.getByRole('textbox', { name: /write a comment/i });
    fireEvent.change(textarea, { target: { value: 'Will be cleared' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    await waitFor(() => {
      expect((textarea as HTMLTextAreaElement).value).toBe('');
    });
  });
});


// ---------------------------------------------------------------------------
// Disabled state
// ---------------------------------------------------------------------------

describe('CommentsSection — disabled state', () => {
  it('disables the textarea when disabled=true', () => {
    render(<CommentsSection {...makeProps([], { disabled: true })} />);
    const textarea = screen.getByRole('textbox', { name: /write a comment/i });
    expect(textarea).toBeDisabled();
  });
});

describe('CommentsSection — notes from an agent', () => {
  const FROM_AGENT: Comment = {
    ...NOTE,
    worker: { harness: 'codex', harnessLabel: 'Codex', member: { id: 'm1', name: 'Pam' }, model: null, label: null },
  };

  it('should_name_the_agent_once_with_its_mark_and_offer_no_answer', () => {
    render(<CommentsSection {...makeProps([FROM_AGENT])} />);
    expect(screen.queryByTestId('worker-chip')).toBeNull();
    expect(screen.getAllByTestId('worker-mark')).toHaveLength(1);
    expect(screen.getByTestId('comment-author')).toHaveTextContent(`${FROM_AGENT.worker!.harnessLabel} · ${FROM_AGENT.worker!.member.name}`);
    expect(screen.queryByTestId('answer-form')).toBeNull();
  });
});

describe('CommentsSection — dates', () => {
  it('should_show_how_long_ago_with_the_exact_date_on_hover', () => {
    const createdAt = new Date(Date.now() - 5 * 60_000).toISOString();
    render(<CommentsSection {...makeProps([{ ...NOTE, createdAt }])} />);
    const time = screen.getByText('5 min ago');
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('title', expect.stringMatching(/\d{4} - \d{2}:\d{2}$/));
  });
});

