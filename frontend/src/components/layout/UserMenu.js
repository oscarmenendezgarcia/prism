import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * The signed-in person's avatar, and what they can do with their account.
 */
import { useRef, useState } from 'react';
import { ContextMenu } from '@/components/shared/ContextMenu';
import { TeamModal } from '@/components/modals/TeamModal';
import { TokensModal } from '@/components/modals/TokensModal';
import { useAuthStore } from '@/stores/useAuthStore';
import { getGradient, getInitials } from '@/utils/avatar';
const ROLE_LABELS = { admin: 'Admin', member: 'Member', viewer: 'Viewer' };
export function UserMenu() {
    const user = useAuthStore((s) => s.status?.user);
    const signOut = useAuthStore((s) => s.signOut);
    const buttonRef = useRef(null);
    const [anchor, setAnchor] = useState(null);
    const [teamOpen, setTeamOpen] = useState(false);
    const [tokensOpen, setTokensOpen] = useState(false);
    if (!user)
        return null;
    return (_jsxs(_Fragment, { children: [_jsx("button", { ref: buttonRef, type: "button", "aria-label": `Account: ${user.name}`, "aria-haspopup": "menu", "aria-expanded": !!anchor, "data-testid": "user-menu", onClick: () => setAnchor(anchor ? null : buttonRef.current.getBoundingClientRect()), className: `w-8 h-8 rounded-full bg-gradient-to-br ${getGradient(user.name)} flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface`, children: getInitials(user.name) }), _jsx(ContextMenu, { open: !!anchor, anchorRect: anchor, alignEnd: true, heading: (_jsxs(_Fragment, { children: [_jsx("p", { className: "text-sm font-semibold text-text-primary truncate max-w-[220px]", children: user.name }), _jsx("p", { className: "text-xs text-text-secondary", children: ROLE_LABELS[user.role] })] })), items: [
                    ...(user.role === 'admin' ? [{ id: 'team', label: 'Team', icon: 'group' }] : []),
                    { id: 'tokens', label: 'API tokens', icon: 'key' },
                    { id: 'sign-out', label: 'Sign out', icon: 'logout' },
                ], onSelect: (id) => {
                    if (id === 'team')
                        setTeamOpen(true);
                    if (id === 'tokens')
                        setTokensOpen(true);
                    if (id === 'sign-out')
                        void signOut();
                }, onClose: () => setAnchor(null) }), teamOpen && _jsx(TeamModal, { onClose: () => setTeamOpen(false) }), tokensOpen && _jsx(TokensModal, { onClose: () => setTokensOpen(false) })] }));
}
