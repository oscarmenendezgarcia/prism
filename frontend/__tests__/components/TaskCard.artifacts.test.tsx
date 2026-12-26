/**
 * A card says, in a line at its foot, which document it came from and how many it produced:
 * each opens the page of that document, without opening the card.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TaskCard } from '../../src/components/board/TaskCard';
import { useAppStore } from '../../src/stores/useAppStore';
import * as api from '../../src/api/client';
import { ISSUE, PLAN, REPORT, SPACE, fresh } from '../helpers/artifacts';
import type { Task } from '../../src/types';

vi.mock('../../src/api/client', () => ({
  getTaskForPanel: vi.fn().mockResolvedValue(null),
  listArtifacts:   vi.fn(),
}));

const PLAIN: Task = { ...ISSUE, sourceArtifactId: null, source: undefined, resultCount: undefined };

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState());
  useAppStore.setState({ activeSpaceId: 'space-1', spaces: [SPACE], mutatingTaskIds: new Set<string>() } as never);
  vi.clearAllMocks();
  vi.mocked(api.listArtifacts).mockResolvedValue(fresh({ artifacts: [REPORT], used: 0, quota: 1 }));
});

describe('the foot of a card', () => {
  it('says which document it came from, and opens its page from the board without opening the card', () => {
    render(<TaskCard task={ISSUE} column="done" />);
    const from = screen.getByTestId('card-source');
    expect(from.tagName).toBe('BUTTON');
    // «B · Papel»: a document icon and the name without its extension; «From» is said to a screen
    // reader, and the whole name stays where a hover can read it.
    expect(from.textContent).toMatch(/Prism · Artifacts por tarea$/);
    expect(from).toHaveAccessibleName('From Prism · Artifacts por tarea');
    expect(from.textContent).not.toContain('.html');
    expect(from).toHaveAttribute('title', `From ${PLAN.name}`);
    fireEvent.click(from);
    expect(useAppStore.getState().artifactPage).toEqual({ id: PLAN.id, origin: { kind: 'board', taskId: ISSUE.id } });
    expect(useAppStore.getState().detailTask).toBeNull();
  });

  it('says how many results it has, and opens the newest', async () => {
    render(<TaskCard task={ISSUE} column="done" />);
    const results = screen.getByTestId('card-results');
    expect(results).toHaveAccessibleName('1 result');
    expect(results).toHaveTextContent(/1$/);
    fireEvent.click(results);
    await waitFor(() => expect(useAppStore.getState().artifactPage).toEqual({ id: REPORT.id, origin: { kind: 'board', taskId: ISSUE.id } }));
    expect(api.listArtifacts).toHaveBeenCalledWith('space-1', ISSUE.id);
    expect(useAppStore.getState().detailTask).toBeNull();
  });

  it('counts results in the plural', () => {
    render(<TaskCard task={{ ...PLAIN, resultCount: 2 }} column="done" />);
    expect(screen.getByTestId('card-results')).toHaveAccessibleName('2 results');
    expect(screen.queryByTestId('card-source')).not.toBeInTheDocument();
  });

  it('Enter on its links is theirs: the card does not open', () => {
    render(<TaskCard task={ISSUE} column="done" />);
    fireEvent.keyDown(screen.getByTestId('card-source'), { key: 'Enter' });
    expect(useAppStore.getState().detailTask).toBeNull();
  });

  it('is not there on a card with no document', () => {
    render(<TaskCard task={PLAIN} column="done" />);
    expect(screen.queryByTestId('card-artifacts')).not.toBeInTheDocument();
  });
});
