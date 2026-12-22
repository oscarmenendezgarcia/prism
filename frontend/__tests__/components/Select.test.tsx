/**
 * Tests for Select: the app's chevron in place of the browser's arrow.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Select } from '../../src/components/shared/Select';

function renderSelect(props: Partial<React.ComponentProps<typeof Select>> = {}) {
  return render(
    <Select inset={2} aria-label="Role" defaultValue="member" {...props}>
      <option value="admin">Admin</option>
      <option value="member">Member</option>
    </Select>,
  );
}

describe('Select', () => {
  it('draws the app chevron instead of the native arrow, hidden from assistive tech', () => {
    renderSelect();
    const select = screen.getByRole('combobox', { name: 'Role' });
    expect(select).toHaveClass('appearance-none');
    const chevron = select.parentElement!.querySelector('[data-select-chevron]')!;
    expect(chevron).toHaveTextContent('expand_more');
    expect(chevron).toHaveAttribute('aria-hidden', 'true');
    expect(chevron).toHaveClass('material-symbols-outlined', 'pointer-events-none', 'right-2');
  });

  it('owns its horizontal padding: the caller’s px/pl/pr go, the inset’s stay', () => {
    renderSelect({ className: 'h-8 px-3 sm:pl-4 pr-1 rounded-full text-sm' });
    const select = screen.getByRole('combobox', { name: 'Role' });
    expect(select.className).not.toMatch(/(^|\s)(sm:)?p[xlr]-(3|4|1)(\s|$)/);
    expect(select).toHaveClass('h-8', 'rounded-full', 'text-sm', 'pl-2', 'pr-[23px]');
  });

  it('sizes the chevron for small text, and puts it as far from the edge as the text', () => {
    renderSelect({ inset: 3, icon: 'xs' });
    const select = screen.getByRole('combobox', { name: 'Role' });
    expect(select).toHaveClass('pl-3', 'pr-[25px]');
    expect(select.parentElement!.querySelector('[data-select-chevron]')).toHaveClass('right-3', 'text-[15px]');
  });

  it('is still a select for the keyboard and for changes', async () => {
    const onChange = vi.fn();
    renderSelect({ onChange });
    const select = screen.getByRole('combobox', { name: 'Role' });
    await userEvent.tab();
    expect(select).toHaveFocus();
    fireEvent.change(select, { target: { value: 'admin' } });
    expect(onChange).toHaveBeenCalled();
    expect(select).toHaveValue('admin');
  });

  it('dims the chevron with a disabled select, and takes the layout on its wrapper', () => {
    renderSelect({ disabled: true, wrapperClassName: 'w-full', iconClassName: 'text-badge-bug-text' });
    const select = screen.getByRole('combobox', { name: 'Role' });
    expect(select).toBeDisabled();
    expect(select).toHaveClass('peer');
    expect(select.parentElement).toHaveClass('w-full', 'relative');
    expect(select.parentElement!.querySelector('[data-select-chevron]')).toHaveClass('peer-disabled:opacity-40', 'text-badge-bug-text');
  });
});
