/**
 * The signed-in person's avatar, and what they can do with their account: their agents and tokens,
 * the team, the theme, right there, and signing out.
 */

import { useLayoutEffect, useRef, useState } from 'react';
import { ContextMenu } from '@/components/shared/ContextMenu';
import { BAR_ICON } from '@/components/shared/barButton';
import { SEGMENTS, segment } from '@/components/shared/segment';
import { AgentsModal } from '@/components/modals/AgentsModal';
import { TeamModal } from '@/components/modals/TeamModal';
import { THEMES, useTheme } from '@/hooks/useTheme';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { getGradient, getInitial } from '@/utils/avatar';

const ROLE_LABELS = { admin: 'Admin', member: 'Member', viewer: 'Viewer' };

function ThemeChoice() {
  const { theme, setTheme } = useTheme();
  return (
    <div role="group" aria-label="Theme" className={`flex ${SEGMENTS}`}>
      {THEMES.map(({ id, label, icon }) => (
        <button
          key={id}
          type="button"
          role="menuitemradio"
          aria-checked={theme === id}
          onClick={() => setTheme(id)}
          className={`${segment(theme === id)} flex-auto justify-center px-2.5`}
        >
          <span className={BAR_ICON} aria-hidden="true">{icon}</span>
          {label}
        </button>
      ))}
    </div>
  );
}

export function UserMenu() {
  const user = useAuthStore((s) => s.status?.user);
  const signOut = useAuthStore((s) => s.signOut);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const dialog = useAppStore((s) => s.accountDialog);
  const { openAccountDialog, closeAccountDialog } = useAppStore.getState();
  // What opened a dialog, such as a button of the empty board. An item of the menu is gone by the time it closes.
  const openerRef = useRef<Element | null>(null);
  useLayoutEffect(() => { if (dialog) openerRef.current ??= document.activeElement; }, [dialog]);
  const closeDialog = () => {
    const opener = openerRef.current;
    openerRef.current = null;
    closeAccountDialog();
    (opener instanceof HTMLElement && opener !== document.body && opener.isConnected ? opener : buttonRef.current)?.focus();
  };

  if (!user) return null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Account: ${user.name}`}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        data-testid="user-menu"
        onClick={() => setAnchor(anchor ? null : buttonRef.current!.getBoundingClientRect())}
        className={`w-control h-control max-sm:touch-hit pointer-coarse:touch-hit rounded-full ${getGradient(user.name)} flex items-center justify-center text-sm font-bold text-white flex-shrink-0
          hover:brightness-110 press
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background`}
      >
        {getInitial(user.name)}
      </button>
      <ContextMenu
        label="Account"
        open={!!anchor}
        anchorRect={anchor}
        alignEnd
        heading={(
          <>
            <p className="text-sm font-semibold text-text-primary truncate max-w-[220px]">{user.name}</p>
            <p className="text-xs text-text-secondary">{ROLE_LABELS[user.role]}</p>
          </>
        )}
        items={[
          { id: 'agents', label: 'Agents & API', icon: 'smart_toy' },
          ...(user.role === 'admin' ? [{ id: 'team', label: 'Team', icon: 'group' }] : []),
          { id: 'sign-out', label: 'Sign out', icon: 'logout' },
        ]}
        foot={<ThemeChoice />}
        onSelect={(id) => {
          if (id === 'agents' || id === 'team') openAccountDialog(id);
          if (id === 'sign-out') void signOut();
        }}
        onClose={() => setAnchor(null)}
      />
      {(dialog === 'agents' || dialog === 'connect') && <AgentsModal connecting={dialog === 'connect'} onClose={closeDialog} />}
      {dialog === 'team' && <TeamModal onClose={closeDialog} />}
    </>
  );
}
