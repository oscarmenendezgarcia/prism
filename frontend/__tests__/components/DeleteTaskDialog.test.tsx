import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DeleteTaskDialog } from '../../src/components/modals/DeleteTaskDialog';
import { useAppStore } from '../../src/stores/useAppStore';
import type { Task } from '../../src/types';

const ISSUE: Task = { id: 't1', key: 'BIKE-1', title: 'Payment form', type: 'feature', createdAt: '', updatedAt: '' };
const deleteTask = vi.fn();

function open(task: Partial<Task> = {}) {
  render(<DeleteTaskDialog />);
  useAppStore.getState().openDeleteTaskDialog({ ...ISSUE, ...task });
  return screen.findByRole('alertdialog', { name: 'Delete “Payment form”?' });
}

beforeEach(() => {
  deleteTask.mockReset().mockResolvedValue(undefined);
  useAppStore.setState({ deleteTaskDialog: null, deleteTask });
});

describe('DeleteTaskDialog', () => {
  it('deletes nothing until it is confirmed, and starts on the way out', async () => {
    await open();
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(cancel).toHaveFocus());
    await userEvent.click(cancel);
    expect(deleteTask).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('deletes it once, and goes away', async () => {
    await open();
    await userEvent.dblClick(screen.getByRole('button', { name: 'Delete' }));
    expect(deleteTask.mock.calls).toEqual([['t1']]);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it.each([
    [{ type: 'epic', progress: { done: 1, total: 8 } }, 'Its 8 issues stay.'],
    [{ progress: { done: 0, total: 1 } }, 'Its sub-task stays.'],
  ] as [Partial<Task>, string][])('says what stays of %j', async (task, note) => {
    await open(task);
    expect(screen.getByText(note)).toBeInTheDocument();
  });
});
