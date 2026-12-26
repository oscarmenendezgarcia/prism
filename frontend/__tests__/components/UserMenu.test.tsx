/**
 * The account menu and its Settings: the theme and the API tokens, for everyone who can sign in.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../src/App';
import { UserMenu } from '../../src/components/layout/UserMenu';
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

const openSettings = async () => {
  fireEvent.click(screen.getByTestId('user-menu'));
  await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Settings' })); });
  return screen.getByRole('dialog', { name: 'Settings' });
};

describe('Settings, in the account menu', () => {
  it('shows the three themes with the chosen one marked, and applies and keeps another at once', async () => {
    render(<App />);
    const themes = within(within(await openSettings()).getByRole('group', { name: 'Theme' })).getAllByRole('button');
    expect(themes.map((b) => [b.getAttribute('aria-pressed'), b.textContent])).toEqual([
      ['true', 'light_modeLight'], ['false', 'dark_modeDark'], ['false', 'brightness_autoSystem'],
    ]);
    fireEvent.click(themes[1]);
    expect(themes.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(isDark()).toBe(true);
    expect(localStorage.getItem('prism-theme')).toBe('dark');
  });

  it('System goes on following the device once Settings is closed, back in the account button', async () => {
    render(<App />);
    fireEvent.click(within(await openSettings()).getByRole('button', { name: 'System' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('user-menu')).toHaveFocus();
    act(() => deviceChanges.forEach((change) => change({ matches: true })));
    expect(isDark()).toBe(true);
  });

  it.each<[Role, string[]]>([
    ['viewer', ['Settings', 'Sign out']], ['member', ['Settings', 'Sign out']], ['admin', ['Settings', 'Team', 'Sign out']],
  ])('is where the %s finds their API tokens: the menu has %j', async (role, items) => {
    signIn(role);
    render(<App />);
    fireEvent.click(screen.getByTestId('user-menu'));
    // Each item is its icon's name and its label.
    expect(screen.getAllByRole('menuitem').map((item) => item.lastChild?.textContent)).toEqual(items);
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Settings' })); });
    expect(screen.getByRole('region', { name: 'API tokens' })).toBeInTheDocument();
    // An agent never works for a viewer.
    expect(screen.queryAllByRole('region', { name: 'Agent tokens' })).toHaveLength(role === 'viewer' ? 0 : 1);
  });

  it('keeps a token just made in sight, whatever else is changed, until Done', async () => {
    const made: ApiToken = { id: 't', name: 'CI', access: 'read', createdAt: '', lastUsedAt: null, expiresAt: null, kind: 'personal' };
    vi.mocked(api.createApiToken).mockResolvedValue({ ...made, secret: 'prism_made_up' });
    render(<App />);
    const settings = within(await openSettings());
    fireEvent.change(settings.getByLabelText('What the token is for'), { target: { value: 'CI' } });
    fireEvent.click(settings.getByRole('button', { name: 'New token' }));
    expect(await settings.findByLabelText('New token')).toHaveValue('prism_made_up');
    fireEvent.click(settings.getByRole('button', { name: 'Dark' }));
    expect(settings.getByLabelText('New token')).toHaveValue('prism_made_up');
    fireEvent.click(settings.getByRole('button', { name: 'Done' }));
    expect(settings.queryByTestId('token-secret')).toBeNull();
  });
});
