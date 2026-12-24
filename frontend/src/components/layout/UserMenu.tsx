/**
 * The signed-in person's avatar, and what they can do with their account.
 */

import { useRef, useState } from 'react';
import { ContextMenu } from '@/components/shared/ContextMenu';
import { SettingsModal } from '@/components/modals/SettingsModal';
import { TeamModal } from '@/components/modals/TeamModal';
import { TokensModal } from '@/components/modals/TokensModal';
import { useAuthStore } from '@/stores/useAuthStore';
import { getGradient, getInitial } from '@/utils/avatar';

const ROLE_LABELS = { admin: 'Admin', member: 'Member', viewer: 'Viewer' };

export function UserMenu() {
  const user = useAuthStore((s) => s.status?.user);
  const signOut = useAuthStore((s) => s.signOut);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [dialog, setDialog] = useState<'settings' | 'team' | 'tokens' | null>(null);
  const closeDialog = () => {
    setDialog(null);
    buttonRef.current?.focus();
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
        className={`w-8 h-8 max-sm:touch-hit rounded-full ${getGradient(user.name)} flex items-center justify-center text-xs font-bold text-white flex-shrink-0
          hover:brightness-110 press
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background`}
      >
        {getInitial(user.name)}
      </button>
      <ContextMenu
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
          { id: 'settings', label: 'Settings', icon: 'settings' },
          ...(user.role === 'admin' ? [{ id: 'team', label: 'Team', icon: 'group' }] : []),
          { id: 'tokens', label: 'API tokens', icon: 'key' },
          { id: 'sign-out', label: 'Sign out', icon: 'logout' },
        ]}
        onSelect={(id) => {
          if (id === 'settings' || id === 'team' || id === 'tokens') setDialog(id);
          if (id === 'sign-out') void signOut();
        }}
        onClose={() => setAnchor(null)}
      />
      {dialog === 'settings' && <SettingsModal onClose={closeDialog} />}
      {dialog === 'team' && <TeamModal onClose={closeDialog} />}
      {dialog === 'tokens' && <TokensModal onClose={closeDialog} />}
    </>
  );
}
