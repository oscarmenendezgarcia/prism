import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ManualCopyModal } from '@/components/modals/ManualCopyModal';
import { Modal } from '@/components/shared/Modal';
import { useAppStore } from '@/stores/useAppStore';

beforeEach(() => useAppStore.setState({ manualCopy: null }));

describe('ManualCopyModal', () => {
  it('says that it was not copied, with the text selected', () => {
    render(<ManualCopyModal />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => useAppStore.getState().setManualCopy('prism_secret'));
    expect(screen.getByRole('dialog', { name: 'Your browser did not copy it' })).toBeInTheDocument();
    const field = screen.getByLabelText<HTMLTextAreaElement>('Text to copy');
    expect(field).toHaveFocus();
    expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe('prism_secret');
  });

  it('Escape closes it and not the dialog under it, which may hold a token shown once', () => {
    const closeUnder = vi.fn();
    render(<><Modal open instant onClose={closeUnder}><button type="button">Copy</button></Modal><ManualCopyModal /></>);
    const copy = screen.getByRole('button', { name: 'Copy' });
    act(() => useAppStore.getState().setManualCopy('prism_secret'));
    // A click on its text leaves the focus on the page: Escape is for the one on top all the same.
    screen.getByLabelText('Text to copy').blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByLabelText('Text to copy')).toBeNull();
    expect(closeUnder).not.toHaveBeenCalled();
    expect(copy).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(closeUnder).toHaveBeenCalledOnce();
  });
});
