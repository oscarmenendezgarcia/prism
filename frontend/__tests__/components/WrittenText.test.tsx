/**
 * What people and agents write is Markdown: where it is read whole it shows its format, and where
 * only its start shows, one line without symbols. With the comment of PB-61 in every place.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CommentsSection } from '../../src/components/board/CommentsSection';
import { IssueHistory } from '../../src/components/board/IssueHistory';
import { TaskCard } from '../../src/components/board/TaskCard';
import { WaitNote } from '../../src/components/board/WaitNote';
import { WaitPanel } from '../../src/components/board/WaitPanel';
import { Notifications } from '../../src/components/layout/Notifications';
import { CommandBarSuggestion } from '../../src/components/modals/CommandBarSuggestion';
import { GlobalSearchModal } from '../../src/components/modals/GlobalSearchModal';
import { useWaitingStore } from '../../src/stores/useWaitingStore';
import * as api from '../../src/api/client';
import { waitLine } from '../../src/utils/waits';
import type { Comment, HistoryEntry, IssueWait, SearchResult, Task, Worker } from '../../src/types';
import { MARKDOWN_COMMENT, SYMBOLS } from '../helpers/markdownComment';

vi.mock('../../src/api/client', () => ({ getTaskHistory: vi.fn(), searchTasks: vi.fn(), searchArtifacts: vi.fn().mockResolvedValue({ results: [] }), getCommandBar: vi.fn() }));

const now = new Date().toISOString();
const IRIS = { id: 'iris', name: 'Iris' };
const WAIT: IssueWait = { kind: 'question', member: null, from: IRIS, text: MARKDOWN_COMMENT, since: now };
const COMMENT: Comment = { id: 'c1', author: 'Iris', text: MARKDOWN_COMMENT, type: 'note', resolved: false, createdAt: now };
const TASK: Task = { id: 't1', key: 'PB-61', title: 'Settings', type: 'chore', createdAt: now, updatedAt: now };
const WORKER = { harness: 'codync', harnessLabel: 'Codync', member: IRIS, state: 'working', claimedAt: now, lastSeenAt: now, expiresAt: now, lastProgress: { text: MARKDOWN_COMMENT, at: now } } as Worker;

beforeEach(() => {
  vi.mocked(api.getCommandBar).mockResolvedValue({ model: false });
});

describe('read whole, it has its format', () => {
  it.each([
    ['a note', [COMMENT]],
    ['a question', [{ ...COMMENT, type: 'question' as const }]],
    ['an answer', [{ ...COMMENT, text: 'Which?', type: 'question' as const }, { ...COMMENT, id: 'c2', type: 'answer' as const, parentId: 'c1' }]],
  ])('%s in the comments', (_, comments) => {
    render(<CommentsSection spaceId="s1" taskId="t1" comments={comments} onCommentCreated={vi.fn()} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByTestId('comments-section').textContent).not.toMatch(SYMBOLS);
  });

  it('what a wait says, in the issue', () => {
    render(<WaitPanel wait={WAIT} spaceId="s1" taskId="t1" onAnswered={vi.fn()} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByTestId('wait-panel').textContent).not.toMatch(SYMBOLS);
  });

  it('the comment that ⌘K suggests', () => {
    const issue = { id: 't1', key: 'PB-61', title: 'Settings', statusId: 'todo', assigned: null, labels: [] };
    const action = { tool: 'kanban_add_comment' as const, args: { spaceId: 's1', taskId: 't1', text: MARKDOWN_COMMENT, type: 'note' as const } };
    render(<CommandBarSuggestion state={{ step: 'suggested', spaceId: 's1', accepting: false, error: null, suggestion: { id: 'p1', action, issue } } as never} onAccept={vi.fn()} onAskAgain={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});

describe('where only its start shows, it is text without symbols', () => {
  const START = 'Recomendación: a Settings movería solo API tokens.';

  it('the note of a card, and its tooltip', () => {
    render(<WaitNote wait={WAIT} />);
    const note = screen.getByTestId('wait-note');
    for (const text of [note.textContent, note.title]) {
      expect(text).toContain(`: ${START}`);
      expect(text).not.toMatch(SYMBOLS);
    }
  });

  it('a wait with nothing to read is only whom it waits for', () => {
    expect(waitLine({ ...WAIT, text: '---' }, null)).toBe(waitLine({ ...WAIT, text: null }, null));
    render(<WaitNote wait={{ ...WAIT, text: '---' }} />);
    expect(screen.getByTestId('wait-note').textContent).not.toMatch(/:/);
  });

  it('a line of the bell', () => {
    useWaitingStore.setState({ issues: [{ ...WAIT, id: 't1', key: 'PB-61', title: 'Settings', spaceId: 's1', spaceName: 'Prism beta' }], total: 1 });
    render(<Notifications />);
    fireEvent.click(screen.getByTestId('notifications-button'));
    // The first one is open: closed, it is a line.
    fireEvent.click(screen.getByTestId('notification'));
    expect(screen.getByTestId('notification')).toHaveTextContent(START);
    expect(screen.getByTestId('notification').textContent).not.toMatch(SYMBOLS);
  });

  it('the last progress of an agent on a card', () => {
    render(<TaskCard task={{ ...TASK, worker: WORKER }} column="in-progress" />);
    expect(screen.getByTestId('worker-progress')).toHaveTextContent(START);
    expect(screen.getByTestId('worker-progress').textContent).not.toMatch(SYMBOLS);
  });

  it.each(['progress', 'blocked', 'released', 'returned', 'answered'])('the history: %s', async (field) => {
    vi.mocked(api.getTaskHistory).mockResolvedValue({ history: [{ id: 1, actor: 'Iris', field, oldValue: 'Hefesto', newValue: MARKDOWN_COMMENT, createdAt: now } as HistoryEntry] });
    render(<IssueHistory spaceId="s1" taskId="t1" />);
    const entry = await screen.findByTestId('history-entry');
    expect(entry).toHaveTextContent(START);
    expect(entry.textContent).not.toMatch(SYMBOLS);
  });

  it('a result of the search', async () => {
    const result = { task: { ...TASK, description: MARKDOWN_COMMENT }, spaceId: 's1', spaceName: 'Prism beta', column: 'todo' } as SearchResult;
    vi.mocked(api.searchTasks).mockResolvedValue({ query: 'settings', count: 1, results: [result] });
    render(<GlobalSearchModal open onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('combobox', { name: /search/i }), { target: { value: 'settings' } });
    const option = await screen.findByRole('option', { name: /PB-61/ });
    expect(option).toHaveTextContent(START);
    expect(option.textContent).not.toMatch(SYMBOLS);
  });
});
