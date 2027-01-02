/**
 * The account menu: the theme, in the menu itself, and the API tokens, for everyone who can sign in.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../src/App';
import { UserMenu } from '../../src/components/layout/UserMenu';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';
import * as api from '../../src/api/client';
import type { ApiToken, Role } from '../../src/types';

vi.mock('../../src/api/client', () => ({ getApiTokens: vi.fn(), createApiToken: vi.fn(), getWorkerHarnesses: vi.fn() }));
// App with only the account menu in it.
vi.mock('../../src/components/auth/AuthGate', () => ({ AuthGate: () => <UserMenu /> }));

let deviceChanges: ((e: { matches: boolean }) => void)[];
const isDark = () => document.documentElement.classList.contains('dark');

const signIn = (role: Role) => useAuthStore.setState({ status: { needsSetup: false, user: { id: 'u', name: 'Oscar', email: '', role, active: true } } } as never);

beforeEach(() => {
  useAppStore.setState({ accountDialog: null, showToast: vi.fn() } as never);
  vi.mocked(api.getApiTokens).mockResolvedValue([]);
  vi.mocked(api.getWorkerHarnesses).mockResolvedValue({ harnesses: [], executor: false });
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  deviceChanges = [];
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: () => ({
      matches: false,
      addEventListener: (_: string, fn: (typeof deviceChanges)[number]) => { deviceChanges.push(fn); },
      removeEventListener: (_: string, fn: (typeof deviceChanges)[number]) => { deviceChanges = deviceChanges.filter((one) => one !== fn); },
    }),
  });
  signIn('viewer');
});

const openMenu = () => {
  fireEvent.click(screen.getByTestId('user-menu'));
  return screen.getByRole('menu', { name: 'Account' });
};
const openAgents = async () => {
  openMenu();
  await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Agents & API' })); });
  return screen.getByRole('dialog', { name: 'Agents & API' });
};

describe('the account menu', () => {
  it('shows the three themes with the chosen one marked, and applies and keeps another at once', async () => {
    render(<App />);
    const themes = within(within(openMenu()).getByRole('group', { name: 'Theme' })).getAllByRole('menuitemradio');
    expect(themes.map((b) => [b.getAttribute('aria-checked'), b.textContent])).toEqual([
      ['true', 'light_modeLight'], ['false', 'dark_modeDark'], ['false', 'brightness_autoSystem'],
    ]);
    fireEvent.click(themes[1]);
    expect(themes.map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(screen.getByRole('menu')).toBeInTheDocument(); // To see it, and choose again.
    expect(isDark()).toBe(true);
    expect(localStorage.getItem('prism-theme')).toBe('dark');
  });

  it('System goes on following the device once the menu is closed, back in the account button', async () => {
    render(<App />);
    screen.getByTestId('user-menu').focus();
    fireEvent.click(within(openMenu()).getByRole('menuitemradio', { name: 'System' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(screen.getByTestId('user-menu')).toHaveFocus();
    act(() => deviceChanges.forEach((change) => change({ matches: true })));
    expect(isDark()).toBe(true);
  });

  it.each<[Role, string[]]>([
    ['viewer', ['Agents & API', 'Sign out']], ['member', ['Agents & API', 'Sign out']], ['admin', ['Agents & API', 'Team', 'Sign out']],
  ])('is where the %s finds their API tokens: the menu has %j', async (role, items) => {
    signIn(role);
    render(<App />);
    fireEvent.click(screen.getByTestId('user-menu'));
    // Each item is its icon's name and its label.
    expect(screen.getAllByRole('menuitem').map((item) => item.lastChild?.textContent)).toEqual(items);
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Agents & API' })); });
    expect(screen.getByRole('form', { name: 'Make a token' })).toBeInTheDocument();
    // An agent never works for a viewer.
    expect(screen.queryAllByRole('button', { name: /Connect an agent/ })).toHaveLength(role === 'viewer' ? 0 : 1);
  });

  it('keeps a token just made in sight until Done', async () => {
    const made: ApiToken = { id: 't', name: 'CI', access: 'read', createdAt: '', lastUsedAt: null, expiresAt: null, kind: 'personal' };
    vi.mocked(api.createApiToken).mockResolvedValue({ ...made, secret: 'prism_made_up' });
    render(<App />);
    const agents = within(await openAgents());
    fireEvent.change(agents.getByLabelText('Name of the token'), { target: { value: 'CI' } });
    fireEvent.click(agents.getByRole('button', { name: 'New token' }));
    expect(await agents.findByLabelText('New token')).toHaveValue('prism_made_up');
    fireEvent.click(agents.getByRole('button', { name: 'Done' }));
    expect(agents.queryByTestId('token-secret')).toBeNull();
  });
});
