/**
 * The account menu and its Settings: the theme, the same for everyone who can sign in.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { UserMenu } from '../../src/components/layout/UserMenu';
import { useTheme } from '../../src/hooks/useTheme';
import { useAuthStore } from '../../src/stores/useAuthStore';

vi.mock('../../src/api/client', () => ({}));

let deviceChanges: ((e: { matches: boolean }) => void)[];
const isDark = () => document.documentElement.classList.contains('dark');

/** What App keeps mounted. */
function Follower() {
  useTheme();
  return null;
}

beforeEach(() => {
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
  useAuthStore.setState({ status: { needsSetup: false, user: { id: 'u', name: 'Oscar', email: '', role: 'viewer', active: true } } } as never);
});

const openSettings = () => {
  fireEvent.click(screen.getByTestId('user-menu'));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Settings' }));
  return screen.getByRole('dialog', { name: 'Settings' });
};

describe('Settings, in the account menu', () => {
  it('shows the three themes with the chosen one marked, and applies and keeps another at once', () => {
    render(<><Follower /><UserMenu /></>);
    const themes = within(within(openSettings()).getByRole('group', { name: 'Theme' })).getAllByRole('button');
    expect(themes.map((b) => [b.getAttribute('aria-pressed'), b.textContent])).toEqual([
      ['true', 'light_modeLight'], ['false', 'dark_modeDark'], ['false', 'brightness_autoSystem'],
    ]);
    fireEvent.click(themes[1]);
    expect(themes.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(isDark()).toBe(true);
    expect(localStorage.getItem('prism-theme')).toBe('dark');
  });

  it('System goes on following the device once Settings is closed, back in the account button', async () => {
    render(<><Follower /><UserMenu /></>);
    fireEvent.click(within(openSettings()).getByRole('button', { name: 'System' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('user-menu')).toHaveFocus();
    act(() => deviceChanges.forEach((change) => change({ matches: true })));
    expect(isDark()).toBe(true);
  });
});
