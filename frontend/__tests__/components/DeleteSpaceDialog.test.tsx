import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DeleteSpaceDialog } from '../../src/components/modals/DeleteSpaceDialog';
import { useAppStore } from '../../src/stores/useAppStore';
import * as api from '../../src/api/client';

vi.mock('../../src/api/client', () => ({
  getSpaces: vi.fn(),
  getTasks: vi.fn(),
  getColumnTotals: vi.fn(),
  createTask: vi.fn(),
  moveTask: vi.fn(),
  deleteTask: vi.fn(),
  createSpace: vi.fn(),
  renameSpace: vi.fn(),
  deleteSpace: vi.fn(),
  getAttachmentContent: vi.fn(),
}));

const mockGetTotals = vi.mocked(api.getColumnTotals);

const SPACE = { id: 'space-1', name: 'My Space', createdAt: '', updatedAt: '' };

function openDialog(spaceId = 'space-1') {
  useAppStore.setState({
    deleteSpaceDialog: { open: true, spaceId },
    spaces: [SPACE],
  });
}

beforeEach(() => {
  useAppStore.setState({ deleteSpaceDialog: null, spaces: [] });
  vi.clearAllMocks();
});

describe('DeleteSpaceDialog — closed state', () => {
  it('renders nothing when dialog is null', () => {
    render(<DeleteSpaceDialog />);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('renders nothing when open is false', () => {
    useAppStore.setState({
      deleteSpaceDialog: { open: false, spaceId: 'space-1' },
      spaces: [SPACE],
    });
    render(<DeleteSpaceDialog />);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('DeleteSpaceDialog — open state', () => {
  it('renders the space name in the title', async () => {
    mockGetTotals.mockResolvedValue({ todo: 0, 'in-progress': 0, done: 0 });
    openDialog();
    render(<DeleteSpaceDialog />);

    expect(screen.getByText(/Delete.*My Space/)).toBeInTheDocument();
  });

  it('renders the irreversible warning text', async () => {
    mockGetTotals.mockResolvedValue({ todo: 0, 'in-progress': 0, done: 0 });
    openDialog();
    render(<DeleteSpaceDialog />);

    expect(
      screen.getByText(/permanently delete the space with all its issues and documents/i)
    ).toBeInTheDocument();
  });

  it('renders Cancel and Delete buttons', async () => {
    mockGetTotals.mockResolvedValue({ todo: 0, 'in-progress': 0, done: 0 });
    openDialog();
    render(<DeleteSpaceDialog />);

    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument();
  });
});

describe('DeleteSpaceDialog — task count display', () => {
  it('shows task count banner when tasks exist', async () => {
    mockGetTotals.mockResolvedValue({ todo: 1, 'in-progress': 0, done: 1 });
    openDialog();
    render(<DeleteSpaceDialog />);

    await waitFor(() => {
      expect(screen.getByText(/2 issues will be deleted/i)).toBeInTheDocument();
    });
  });

  it('shows singular "issue" when count is 1', async () => {
    mockGetTotals.mockResolvedValue({ todo: 1, 'in-progress': 0, done: 0 });
    openDialog();
    render(<DeleteSpaceDialog />);

    await waitFor(() => {
      expect(screen.getByText(/1 issue will be deleted/i)).toBeInTheDocument();
    });
  });

  it('gets the count from the totals, without downloading the space', async () => {
    mockGetTotals.mockResolvedValue({ todo: 4000, 'in-progress': 200, done: 6000 });
    openDialog();
    render(<DeleteSpaceDialog />);
    await waitFor(() => expect(screen.getByText(/10200/)).toBeInTheDocument());
    expect(api.getTasks).not.toHaveBeenCalled();
  });

  it('does not show task count banner when space has no tasks', async () => {
    mockGetTotals.mockResolvedValue({ todo: 0, 'in-progress': 0, done: 0 });
    openDialog();
    render(<DeleteSpaceDialog />);

    // Wait for the API call to resolve
    await waitFor(() => {
      expect(mockGetTotals).toHaveBeenCalled();
    });
    expect(screen.queryByText(/will be deleted/i)).not.toBeInTheDocument();
  });

  it('does not show task count banner when task fetch fails', async () => {
    mockGetTotals.mockRejectedValue(new Error('Network error'));
    openDialog();
    render(<DeleteSpaceDialog />);

    await waitFor(() => {
      expect(mockGetTotals).toHaveBeenCalled();
    });
    expect(screen.queryByText(/will be deleted/i)).not.toBeInTheDocument();
  });
});

describe('DeleteSpaceDialog — Cancel action', () => {
  it('Cancel button calls closeDeleteSpaceDialog', async () => {
    mockGetTotals.mockResolvedValue({ todo: 0, 'in-progress': 0, done: 0 });
    const mockClose = vi.fn();
    useAppStore.setState({
      deleteSpaceDialog: { open: true, spaceId: 'space-1' },
      spaces: [SPACE],
      closeDeleteSpaceDialog: mockClose,
    } as any);

    render(<DeleteSpaceDialog />);
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    expect(mockClose).toHaveBeenCalled();
  });
});

describe('DeleteSpaceDialog — Delete action', () => {
  it('calls deleteSpace store action on confirm', async () => {
    mockGetTotals.mockResolvedValue({ todo: 0, 'in-progress': 0, done: 0 });
    const mockDeleteSpace = vi.fn().mockResolvedValue(undefined);
    const mockClose = vi.fn();
    useAppStore.setState({
      deleteSpaceDialog: { open: true, spaceId: 'space-1' },
      spaces: [SPACE],
      deleteSpace: mockDeleteSpace,
      closeDeleteSpaceDialog: mockClose,
    } as any);

    render(<DeleteSpaceDialog />);
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));

    await waitFor(() => {
      expect(mockDeleteSpace).toHaveBeenCalledWith('space-1');
    });
  });

  it('shows Deleting... label while submitting', async () => {
    mockGetTotals.mockResolvedValue({ todo: 0, 'in-progress': 0, done: 0 });
    // Never resolves so we stay in submitting state
    const mockDeleteSpace = vi.fn().mockReturnValue(new Promise(() => {}));
    useAppStore.setState({
      deleteSpaceDialog: { open: true, spaceId: 'space-1' },
      spaces: [SPACE],
      deleteSpace: mockDeleteSpace,
    } as any);

    render(<DeleteSpaceDialog />);
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /deleting/i })).toBeInTheDocument();
    });
  });

  it('neither button does anything while submitting, and the keyboard stays in the dialog', async () => {
    mockGetTotals.mockResolvedValue({ todo: 0, 'in-progress': 0, done: 0 });
    const mockDeleteSpace = vi.fn().mockReturnValue(new Promise(() => {}));
    useAppStore.setState({
      deleteSpaceDialog: { open: true, spaceId: 'space-1' },
      spaces: [SPACE],
      deleteSpace: mockDeleteSpace,
    } as any);

    render(<DeleteSpaceDialog />);
    const button = screen.getByRole('button', { name: /^delete$/i });
    button.focus();
    fireEvent.click(button);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /cancel/i })).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByRole('button', { name: /deleting/i })).toHaveAttribute('aria-disabled', 'true');
    });
    expect(button).toHaveFocus();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(mockDeleteSpace).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().deleteSpaceDialog?.open).toBe(true);
  });

  it('re-enables submit button when deleteSpace throws', async () => {
    mockGetTotals.mockResolvedValue({ todo: 0, 'in-progress': 0, done: 0 });
    const mockDeleteSpace = vi.fn().mockRejectedValue(new Error('API error'));
    const mockClose = vi.fn();
    useAppStore.setState({
      deleteSpaceDialog: { open: true, spaceId: 'space-1' },
      spaces: [SPACE],
      deleteSpace: mockDeleteSpace,
      closeDeleteSpaceDialog: mockClose,
    } as any);

    render(<DeleteSpaceDialog />);
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^delete$/i })).not.toHaveAttribute('aria-disabled');
    });
  });
});
