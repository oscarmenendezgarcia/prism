/** The row of the spaces: the one on screen with its menu, and the others beside it. */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SpaceBar } from '../../src/components/layout/SpaceBar';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';

const space = (id: string, name: string) => ({ id, name, createdAt: '', updatedAt: '' });
const SPACES = [space('web', 'Website'), space('shop', 'Workshop'), space('pho', 'Photo library')];

const signIn = (role: 'viewer' | 'member' | 'admin') => useAuthStore.setState({ status: { needsSetup: false, user: { id: 'me', name: 'Ana', role } } } as never);
const store = { setActiveSpace: vi.fn((id: string) => useAppStore.setState({ activeSpaceId: id })), loadBoard: vi.fn(async () => {}), openSpaceModal: vi.fn() };
const title = () => screen.getByTestId('space-menu');
const openMenu = () => {
  fireEvent.click(title());
  return within(screen.getByRole('menu'));
};
/** Beside the title, only for the pointer. */
const beside = () => screen.getByRole('navigation', { name: 'Spaces' }).querySelectorAll<HTMLElement>('[aria-hidden="true"] > button');

beforeEach(() => {
  vi.clearAllMocks();
  signIn('admin');
  useAppStore.setState({ spaces: SPACES, activeSpaceId: 'shop', ...store } as never);
});

describe('SpaceBar', () => {
  it('has the one on screen as its title, and the others beside it, in the order of the server', () => {
    render(<SpaceBar />);
    expect(title()).toHaveAccessibleName('Space: Workshop');
    expect(title()).toHaveAttribute('aria-haspopup', 'menu');
    expect([...beside()].map((b) => b.textContent)).toEqual(['Website', 'Photo library']);
  });

  it('its menu has every space, with the one on screen marked', () => {
    render(<SpaceBar />);
    const menu = openMenu();
    expect(menu.getAllByRole('menuitemradio').map((item) => item.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(menu.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['addNew space', 'settingsSpace settings']);
  });

  it('goes to another from its menu', () => {
    render(<SpaceBar />);
    fireEvent.click(openMenu().getByRole('menuitemradio', { name: 'Photo library' }));
    expect(store.setActiveSpace).toHaveBeenCalledWith('pho');
    expect(store.loadBoard).toHaveBeenCalledOnce();
    expect(title()).toHaveAccessibleName('Space: Photo library');
  });

  it('the one on screen, chosen again, loads nothing', () => {
    render(<SpaceBar />);
    fireEvent.click(openMenu().getByRole('menuitemradio', { name: 'Workshop' }));
    expect(store.setActiveSpace).not.toHaveBeenCalled();
    expect(store.loadBoard).not.toHaveBeenCalled();
  });

  it('goes to another with one press beside it, which does not take the focus', () => {
    render(<SpaceBar />);
    expect(fireEvent.mouseDown(beside()[0])).toBe(false);
    fireEvent.click(beside()[0]);
    expect(store.setActiveSpace).toHaveBeenCalledWith('web');
    expect(store.loadBoard).toHaveBeenCalledOnce();
  });

  it('the keyboard meets them once: in the menu', () => {
    render(<SpaceBar />);
    expect([...beside()].every((b) => b.tabIndex === -1)).toBe(true);
    expect(within(screen.getByRole('navigation')).getAllByRole('button')).toEqual([title()]);
  });

  it('makes a space, and opens the settings of the one on screen', () => {
    render(<SpaceBar />);
    fireEvent.click(openMenu().getByRole('menuitem', { name: 'New space' }));
    expect(store.openSpaceModal).toHaveBeenLastCalledWith('create');
    fireEvent.click(openMenu().getByRole('menuitem', { name: 'Space settings' }));
    expect(store.openSpaceModal).toHaveBeenLastCalledWith('rename', SPACES[1]);
  });

  it.each(['member', 'viewer'] as const)('a %s changes of space and nothing else', async (role) => {
    signIn(role);
    render(<SpaceBar />);
    const menu = openMenu();
    expect(menu.getAllByRole('menuitemradio')).toHaveLength(3);
    expect(menu.queryByRole('menuitem')).toBeNull();
    expect(menu.queryByRole('separator')).toBeNull();
    await waitFor(() => expect(menu.getByRole('menuitemradio', { name: 'Workshop' })).toHaveFocus());
  });

  it('on one that is not among them yet, the menu still goes to the others, and has no settings', () => {
    useAppStore.setState({ activeSpaceId: 'made-elsewhere' });
    render(<SpaceBar />);
    expect(title()).toHaveAccessibleName('Spaces');
    const menu = openMenu();
    expect(menu.queryByRole('menuitem', { name: 'Space settings' })).toBeNull();
    fireEvent.click(menu.getByRole('menuitemradio', { name: 'Website' }));
    expect(title()).toHaveAccessibleName('Space: Website');
  });

  it('before the spaces arrive, there is no title without a name', () => {
    useAppStore.setState({ spaces: [] });
    render(<SpaceBar />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
