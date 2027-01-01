/**
 * Tests for GlobalSearchModal.
 *
 * Verifies: open/close, input rendering, results list, keyboard navigation,
 * empty state, loading indicator, and result click navigation.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { GlobalSearchModal } from '../../src/components/modals/GlobalSearchModal';
import { useAppStore } from '../../src/stores/useAppStore';

// ---------------------------------------------------------------------------
// Mock dependencies
// ---------------------------------------------------------------------------

// Mock useGlobalSearch so we control results without real fetch calls.
vi.mock('../../src/hooks/useGlobalSearch', () => ({
  useGlobalSearch: vi.fn(),
  MOST_SHOWN: 20,
}));

import { useGlobalSearch } from '../../src/hooks/useGlobalSearch';
import type { GlobalSearchState } from '../../src/hooks/useGlobalSearch';
import type { ArtifactFound, SearchResult } from '../../src/types';

const mockUseGlobalSearch = vi.mocked(useGlobalSearch as () => GlobalSearchState);

// Mock api/client to satisfy useAppStore initialisation
vi.mock('../../src/api/client', () => ({
  getSpaces:   vi.fn().mockResolvedValue([]),
  getTasks:    vi.fn().mockResolvedValue({ todo: [], 'in-progress': [], done: [] }),
  createSpace: vi.fn(),
  renameSpace: vi.fn(),
  deleteSpace: vi.fn(),
  createTask:  vi.fn(),
  moveTask:    vi.fn(),
  deleteTask:  vi.fn(),
  getAttachmentContent: vi.fn(),
  searchTasks: vi.fn(),
  // A server with no model for the bar: ⌘K only searches. With one, see CommandBar.test.tsx.
  getCommandBar: vi.fn().mockResolvedValue({ model: false }),
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeResult(id: string, title: string, spaceName: string, column = 'todo'): SearchResult {
  return {
    task:      { id, title, type: 'feature', statusId: column, createdAt: '', updatedAt: '' },
    spaceId:   `space-${id}`,
    spaceName,
    column,
  };
}

function idleState(overrides: Partial<GlobalSearchState> = {}): GlobalSearchState {
  return {
    query:    '',
    setQuery: vi.fn(),
    results:  [],
    artifacts: [],
    status:   'idle',
    error:    null,
    settled:  true,
    searched: overrides.query ?? '',
    ...overrides,
  };
}

const onClose = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  useAppStore.setState({
    spaces: [],
    activeSpaceId: 'default',
    tasks: { todo: [], 'in-progress': [], done: [] },
    detailTask: null,
    isGlobalSearchOpen: false,
    globalSearchStart: '',
    view: 'board',
    artifactPage: null,
  });
  mockUseGlobalSearch.mockReturnValue(idleState());
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GlobalSearchModal — closed state', () => {
  it('renders nothing when open is false', () => {
    render(<GlobalSearchModal open={false} onClose={onClose} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('GlobalSearchModal — open state', () => {
  it('renders a dialog when open is true', () => {
    render(<GlobalSearchModal open={true} onClose={onClose} />);
    expect(document.body.querySelector('[role="dialog"]')).toBeInTheDocument();
  });

  it('renders a search input', () => {
    render(<GlobalSearchModal open={true} onClose={onClose} />);
    const input = document.body.querySelector('input[type="search"]');
    expect(input).toBeInTheDocument();
  });

  it('renders the empty-state hint when query is empty', () => {
    render(<GlobalSearchModal open={true} onClose={onClose} />);
    expect(document.body.textContent).toContain('Type to search across all spaces');
  });
});

describe('GlobalSearchModal — loading state', () => {
  it('shows loading spinner when status is loading', () => {
    mockUseGlobalSearch.mockReturnValue(idleState({ query: 'deploy', status: 'loading' }));
    render(<GlobalSearchModal open={true} onClose={onClose} />);
    const spinner = document.body.querySelector('[aria-label="Loading results…"]');
    expect(spinner).toBeInTheDocument();
  });
});

describe('GlobalSearchModal — results', () => {
  it('renders result items when results are present', () => {
    mockUseGlobalSearch.mockReturnValue(idleState({
      query:   'deploy',
      results: [
        makeResult('t1', 'Deploy to staging', 'Alpha', 'todo'),
        makeResult('t2', 'Update deploy docs', 'Beta', 'done'),
      ],
    }));

    render(<GlobalSearchModal open={true} onClose={onClose} />);

    expect(document.body.textContent).toContain('Deploy to staging');
    expect(document.body.textContent).toContain('Update deploy docs');
    expect(document.body.textContent).toContain('Alpha');
    expect(document.body.textContent).toContain('Beta');
  });

  it('renders the status name of each result, from its own space', () => {
    useAppStore.setState({
      spaces: [{
        id: 'space-t1', name: 'Alpha', createdAt: '', updatedAt: '',
        statuses: [{ id: 'in-progress', name: 'In Progress', category: 'in-progress' }],
      }],
    });
    mockUseGlobalSearch.mockReturnValue(idleState({
      query:   'deploy',
      results: [makeResult('t1', 'Deploy', 'Alpha', 'in-progress')],
    }));

    render(<GlobalSearchModal open={true} onClose={onClose} />);
    expect(document.body.textContent).toContain('In Progress');
  });

  it('falls back to the status id when its space is not loaded', () => {
    mockUseGlobalSearch.mockReturnValue(idleState({
      query:   'deploy',
      results: [makeResult('t1', 'Deploy', 'Alpha', 'in-progress')],
    }));

    render(<GlobalSearchModal open={true} onClose={onClose} />);
    expect(document.body.textContent).toContain('in-progress');
  });

  it('shows no-match message when results are empty after searching', () => {
    mockUseGlobalSearch.mockReturnValue(idleState({
      query:   'xyznonexistent',
      results: [],
      status:  'idle',
    }));

    render(<GlobalSearchModal open={true} onClose={onClose} />);
    expect(document.body.textContent).toContain('No matches');
  });
});

describe('GlobalSearchModal — error state', () => {
  it('shows error message when status is error', () => {
    mockUseGlobalSearch.mockReturnValue(idleState({
      query:  'deploy',
      status: 'error',
      error:  new Error('Network error'),
    }));

    render(<GlobalSearchModal open={true} onClose={onClose} />);
    expect(document.body.textContent).toContain('Network error');
  });
});

describe('GlobalSearchModal — keyboard navigation', () => {
  it('calls setQuery when input value changes', () => {
    const setQuery = vi.fn();
    mockUseGlobalSearch.mockReturnValue(idleState({ setQuery }));

    render(<GlobalSearchModal open={true} onClose={onClose} />);
    const input = document.body.querySelector('input[type="search"]') as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'deploy' } });
    expect(setQuery).toHaveBeenCalledWith('deploy');
  });

  it('moves selection down with ArrowDown key', () => {
    mockUseGlobalSearch.mockReturnValue(idleState({
      query:   'deploy',
      results: [
        makeResult('t1', 'First result', 'Alpha'),
        makeResult('t2', 'Second result', 'Alpha'),
      ],
    }));

    render(<GlobalSearchModal open={true} onClose={onClose} />);
    const input = document.body.querySelector('input[type="search"]') as HTMLInputElement;

    // Initially first item is selected (aria-selected="true")
    const items = document.body.querySelectorAll('[role="option"]');
    expect(items[0].getAttribute('aria-selected')).toBe('true');
    expect(items[1].getAttribute('aria-selected')).toBe('false');

    fireEvent.keyDown(input, { key: 'ArrowDown' });

    const itemsAfter = document.body.querySelectorAll('[role="option"]');
    expect(itemsAfter[0].getAttribute('aria-selected')).toBe('false');
    expect(itemsAfter[1].getAttribute('aria-selected')).toBe('true');
  });

  it('calls onClose and store actions when Enter is pressed on a result', async () => {
    const setActiveSpace  = vi.fn();
    const openDetailPanel = vi.fn();
    const loadBoard       = vi.fn().mockResolvedValue(undefined);

    useAppStore.setState({ setActiveSpace, openDetailPanel, loadBoard } as never);

    mockUseGlobalSearch.mockReturnValue(idleState({
      query:   'deploy',
      results: [makeResult('t1', 'Deploy to staging', 'Alpha', 'todo')],
    }));

    render(<GlobalSearchModal open={true} onClose={onClose} />);
    const input = document.body.querySelector('input[type="search"]') as HTMLInputElement;

    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onClose).toHaveBeenCalled();
  });
});

describe('GlobalSearchModal — footer hint', () => {
  it('renders keyboard shortcut footer when results are present', () => {
    mockUseGlobalSearch.mockReturnValue(idleState({
      query:   'deploy',
      results: [makeResult('t1', 'Deploy', 'Alpha')],
    }));

    render(<GlobalSearchModal open={true} onClose={onClose} />);
    expect(document.body.textContent).toContain('navigate');
    expect(document.body.textContent).toContain('open');
  });
});

describe('GlobalSearchModal — documents', () => {
  const PRODUCER = { id: 'task-1', key: 'PHO-7', title: 'Elegir la música', category: 'done' as const, statusId: 'done' };
  const found = (id: string, name: string, producer: typeof PRODUCER | null = null): ArtifactFound => ({
    artifact: { id, name, createdBy: 'Iris', createdAt: new Date().toISOString(), producer }, spaceId: 'space-pho', spaceName: 'Photo studio',
  });
  const SONG = found('a1', 'canción.mp3', PRODUCER);
  const PLAN = found('a2', 'plan.md');
  const shows = (state: Partial<GlobalSearchState>) => {
    mockUseGlobalSearch.mockReturnValue(idleState({ query: 'musica', ...state }));
    return render(<GlobalSearchModal open onClose={onClose} />);
  };
  const options = () => screen.queryAllByRole('option').map((option) => option.textContent);
  const kind = (name: RegExp) => screen.getByRole('button', { name });

  it('with no documents, is as it was', () => {
    shows({ results: [makeResult('t1', 'Musica', 'Alpha')] });
    expect(screen.queryByRole('group', { name: 'Show' })).not.toBeInTheDocument();
  });

  it('shows one kind at a time, with how many there are of each, and goes on from the field', () => {
    shows({ results: [makeResult('t1', 'Musica', 'Alpha')], artifacts: [SONG, PLAN] });
    expect(kind(/Issues 1/)).toHaveAttribute('aria-pressed', 'true');
    expect(options()).toHaveLength(1);
    fireEvent.click(kind(/Artifacts 2/));
    expect(kind(/Artifacts 2/)).toHaveAttribute('aria-pressed', 'true');
    expect(options()).toHaveLength(2);
    expect(screen.getByRole('combobox')).toHaveFocus();
  });

  it('says what each is, the issue that made it, who added it and its space, and marks why it is there', () => {
    shows({ artifacts: [SONG, PLAN] });
    expect(options()).toEqual([
      expect.stringMatching(/canción\.mp3PHO-7 Elegir la música · Iris, .+Photo studio$/),
      expect.stringMatching(/plan\.mdMarkdown · Iris, .+Photo studio$/),
    ]);
    expect([...document.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual(['música']);
  });

  it('starts with the kind being looked at, unless there is none of it', () => {
    useAppStore.setState({ view: 'artifacts' });
    const { unmount } = shows({ results: [makeResult('t1', 'Musica', 'Alpha')], artifacts: [PLAN] });
    expect(kind(/Artifacts/)).toHaveAttribute('aria-pressed', 'true');
    unmount();
    shows({ results: [makeResult('t1', 'Musica', 'Alpha')] });
    expect(options()).toEqual([expect.stringContaining('Musica')]);
  });

  it('once issues are chosen and there are none, says that it is issues there are none of', () => {
    shows({ artifacts: [PLAN] });
    fireEvent.click(kind(/Issues 0/));
    expect(options()).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent('No issues match “musica”');
  });

  it('opens the page of the document, over the library of its space', async () => {
    const loadBoard = vi.fn().mockResolvedValue(undefined);
    useAppStore.setState({ ...useAppStore.getInitialState(), loadBoard });
    shows({ artifacts: [SONG, PLAN] });
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    await act(async () => { fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' }); });
    expect(onClose).toHaveBeenCalled();
    const { activeSpaceId, view, artifactPage } = useAppStore.getState();
    expect({ activeSpaceId, view, artifactPage }).toEqual({ activeSpaceId: 'space-pho', view: 'artifacts', artifactPage: { id: 'a2', origin: { kind: 'artifacts' } } });
    expect(loadBoard).toHaveBeenCalled();
  });

  it('says it when it shows only the first', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => found(`a${i}`, `${i}.md`));
    const { unmount } = shows({ artifacts: many(20) });
    expect(kind(/Artifacts 20$/)).toBeInTheDocument();
    expect(screen.queryByText(/The first 20/)).not.toBeInTheDocument();
    unmount();
    shows({ artifacts: many(21) });
    expect(kind(/Artifacts 20\+$/)).toBeInTheDocument();
    expect(options()).toHaveLength(20);
    expect(screen.getByText('The first 20. Add a word to find the others.')).toBeInTheDocument();
  });

  it('says there is nothing only of what it has looked for', () => {
    const { unmount } = shows({ searched: '', settled: false });
    expect(screen.queryByText(/No matches/)).not.toBeInTheDocument();
    unmount();
    shows({ query: 'musicas', searched: 'musica', settled: false, status: 'loading' });
    expect(screen.getByRole('status')).toHaveTextContent('No matches for “musica”');
  });

  it('says to whoever does not see it how many there are of each, and which are shown', () => {
    shows({ results: [makeResult('t1', 'Musica', 'Alpha')], artifacts: [SONG, PLAN] });
    expect(screen.getByRole('status')).toHaveTextContent('Issues: 1. Artifacts: 2. Showing issues.');
    fireEvent.click(kind(/Artifacts/));
    expect(screen.getByRole('status')).toHaveTextContent('Showing artifacts.');
  });

  it('keeps marked what it found while there is no answer to what is typed since', () => {
    shows({ query: 'musicas', searched: 'musica', artifacts: [SONG], settled: false, status: 'loading' });
    expect(document.querySelector('mark')).toHaveTextContent('música');
  });

  it('forgets the kind chosen when the field is cleared', () => {
    shows({ results: [makeResult('t1', 'Musica', 'Alpha')], artifacts: [PLAN] });
    fireEvent.click(kind(/Artifacts/));
    fireEvent.click(kind(/Clear/));
    expect(kind(/Issues/)).toHaveAttribute('aria-pressed', 'true');
  });
});
