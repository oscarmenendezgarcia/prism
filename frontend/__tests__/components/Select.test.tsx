/**
 * Tests for Select: the app's chevron in place of the browser's arrow.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Select, PADDING_X } from '../../src/components/shared/Select';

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

  it('drops every form of horizontal padding a caller may write, and nothing else', () => {
    const drop = (c: string) => c.replace(PADDING_X, ' ').split(/\s+/).filter(Boolean);
    expect(drop('px-3 pl-2 pr-1 ps-2 pe-4 -px-1 px-[7px] sm:px-3 hover:pl-1 [@media(pointer:coarse)]:px-3 data-[open]:pr-2 !px-2 px-2! sm:!pe-1')).toEqual([]);
    expect(drop('py-2 pt-1 pb-3 p-2 h-8 rounded-full text-sm space-x-2 sm:py-1 opacity-50')).toEqual(['py-2', 'pt-1', 'pb-3', 'p-2', 'h-8', 'rounded-full', 'text-sm', 'space-x-2', 'sm:py-1', 'opacity-50']);
  });

  it('sizes the chevron for small text, and puts it as far from the edge as the text', () => {
    renderSelect({ inset: 3, icon: 'xs' });
    const select = screen.getByRole('combobox', { name: 'Role' });
    expect(select).toHaveClass('pl-3', 'pr-[25px]');
    expect(select.parentElement!.querySelector('[data-select-chevron]')).toHaveClass('right-3', 'text-[15px]');
  });

  it('draws the label of the chosen option for the phone, said only once, and follows the value and the options', () => {
    const { rerender } = render(
      <Select inset={2} aria-label="Role" value="member" onChange={() => {}} className="h-6 text-xs font-bold hover:bg-border"><option value="member">Member</option></Select>,
    );
    const select = screen.getByRole('combobox', { name: 'Role' });
    const drawn = select.parentElement!.querySelector('[data-select-label]')!;
    expect(drawn).toHaveAttribute('data-select-label', 'Member');
    expect(drawn).toHaveAttribute('aria-hidden', 'true');
    expect(drawn).toBeEmptyDOMElement();
    // The caller's text and the select's padding, not its box; hidden unless the pointer is a finger.
    expect(drawn).toHaveClass('hidden', 'text-xs', 'font-bold', 'pl-2', 'pr-[23px]');
    expect(drawn).not.toHaveClass('h-6');
    rerender(<Select inset={2} aria-label="Role" value="admin" onChange={() => {}}><option value="admin">Admin</option><option value="member">Member</option></Select>);
    expect(drawn).toHaveAttribute('data-select-label', 'Admin');
    rerender(<Select inset={2} aria-label="Role" value="admin" onChange={() => {}}><option value="admin">Owner</option></Select>);
    expect(drawn).toHaveAttribute('data-select-label', 'Owner');
  });

  it('keeps drawing the old label when the caller does not take the change', async () => {
    renderSelect({ defaultValue: undefined, value: 'member', onChange: () => {} });
    const select = screen.getByRole('combobox', { name: 'Role' });
    await act(async () => { fireEvent.change(select, { target: { value: 'admin' } }); });
    expect(select).toHaveValue('member');
    expect(select.parentElement!.querySelector('[data-select-label]')).toHaveAttribute('data-select-label', 'Member');
  });

  it('hands its ref to the select', () => {
    const ref = { current: null as HTMLSelectElement | null };
    render(<Select ref={ref} inset={2} aria-label="Role"><option>One</option></Select>);
    expect(ref.current).toBe(screen.getByRole('combobox', { name: 'Role' }));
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
    // It keeps its own value (defaultValue), and the drawn label follows it all the same.
    await waitFor(() => expect(select.parentElement!.querySelector('[data-select-label]')).toHaveAttribute('data-select-label', 'Admin'));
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
