import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Who is on the team, for an admin: invite people, change their role, give them a link to set
 * a new password, or turn an account off. There is no email yet, so links are for copying.
 */
import { useCallback, useEffect, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { Modal } from '@/components/shared/Modal';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { getGradient, getInitials } from '@/utils/avatar';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
const ROLES = [
    { id: 'admin', label: 'Admin' },
    { id: 'member', label: 'Member' },
    { id: 'viewer', label: 'Viewer' },
];
const FIELD = 'bg-surface border border-border rounded-lg px-2 py-1 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50';
const LINK = 'text-xs font-medium text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm whitespace-nowrap';
const DANGER_LINK = 'text-xs font-medium text-error hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm whitespace-nowrap';
/** A link to hand over. Without HTTPS the browser refuses to copy, and it can be selected by hand. */
function LinkBox({ title, path, note, onDismiss }) {
    const url = `${window.location.origin}${path}`;
    const [copied, setCopied] = useState(false);
    const copy = () => {
        navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => { });
    };
    return (_jsxs("div", { className: "mb-4 p-3 rounded-xl border border-primary/30 bg-primary/[0.06]", "data-testid": "link-box", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("p", { className: "text-sm font-semibold text-text-primary flex-1 min-w-0 truncate", children: title }), _jsx("button", { type: "button", className: LINK, onClick: onDismiss, children: "Done" })] }), _jsxs("div", { className: "mt-2 flex items-center gap-2", children: [_jsx("input", { readOnly: true, value: url, "aria-label": "Link to share", "data-testid": "link-value", onFocus: (e) => e.target.select(), className: `${FIELD} flex-1 min-w-0 font-mono text-xs` }), _jsx(Button, { variant: "secondary", size: "sm", onClick: copy, children: copied ? 'Copied' : 'Copy' })] }), _jsx("p", { className: "mt-1.5 text-xs text-text-secondary", children: note })] }));
}
export function TeamModal({ onClose }) {
    const me = useAuthStore((s) => s.status?.user);
    const showToast = useAppStore((s) => s.showToast);
    const [users, setUsers] = useState([]);
    const [invites, setInvites] = useState([]);
    const [unlinked, setUnlinked] = useState([]);
    const [loaded, setLoaded] = useState(false);
    const [email, setEmail] = useState('');
    const [role, setRole] = useState('member');
    const [link, setLink] = useState(null);
    const refresh = useCallback(async () => {
        const [people, pending, oldNames] = await Promise.all([api.getUsers(), api.getInvites(), api.getUnlinkedAssignees()]);
        setUsers(people);
        setInvites(pending);
        setUnlinked(oldNames);
        setLoaded(true);
    }, []);
    /** Run a change and show the team as it is now, whether it worked or not. */
    const change = useCallback(async (action) => {
        try {
            await action();
        }
        catch (err) {
            showToast(err instanceof Error ? err.message : 'That did not work.', 'error');
        }
        await refresh().catch(() => { });
    }, [refresh, showToast]);
    useEffect(() => {
        refresh().catch((err) => showToast(err instanceof Error ? err.message : 'Could not load the team.', 'error'));
    }, [refresh, showToast]);
    const invite = (inviteEmail, inviteRole) => change(async () => {
        const created = await api.createInvite(inviteEmail, inviteRole);
        setLink({ title: `Invite link for ${created.email}`, path: created.path, note: 'Works once, for 7 days. Asking for a new one cancels this one.' });
        setEmail('');
    });
    const resetLink = (user) => change(async () => {
        const created = await api.createResetLink(user.id);
        setLink({ title: `New password for ${user.name}`, path: created.path, note: 'Works once, for a day. Using it signs them out everywhere else.' });
    });
    return (_jsx(Modal, { open: true, onClose: onClose, title: "Team", maxWidth: "max-w-3xl", children: _jsxs("div", { className: "p-5 max-h-[80vh] overflow-y-auto", "data-testid": "team-modal", children: [_jsxs("div", { className: "flex items-center justify-between mb-4", children: [_jsx("h2", { className: "text-lg font-semibold text-text-primary", children: "Team" }), _jsx(Button, { variant: "icon", "aria-label": "Close", onClick: onClose, children: _jsx("span", { className: "material-symbols-outlined text-lg leading-none", "aria-hidden": "true", children: "close" }) })] }), link && _jsx(LinkBox, { ...link, onDismiss: () => setLink(null) }), _jsxs("form", { className: "flex flex-wrap items-center gap-2 mb-4", onSubmit: (e) => { e.preventDefault(); void invite(email, role); }, children: [_jsx("input", { type: "email", required: true, value: email, onChange: (e) => setEmail(e.target.value), placeholder: "Email of someone to invite", "aria-label": "Email to invite", className: `${FIELD} flex-1 min-w-[200px] py-1.5` }), _jsx("select", { value: role, onChange: (e) => setRole(e.target.value), "aria-label": "Role of the new person", className: `${FIELD} py-1.5`, children: ROLES.map((r) => _jsx("option", { value: r.id, children: r.label }, r.id)) }), _jsx(Button, { type: "submit", variant: "primary", size: "sm", children: "Invite" })] }), loaded && (_jsxs("ul", { className: "flex flex-col divide-y divide-border/40 border-y border-border/40", children: [users.map((user) => (_jsxs("li", { className: `flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 ${user.active ? '' : 'opacity-60'}`, "data-testid": "team-member", children: [_jsx("div", { className: `w-8 h-8 rounded-full bg-gradient-to-br ${getGradient(user.name)} flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0`, "aria-hidden": "true", children: getInitials(user.name) }), _jsxs("div", { className: "flex-1 min-w-[160px]", children: [_jsxs("p", { className: "text-sm font-medium text-text-primary truncate", children: [user.name, user.id === me?.id ? ' (you)' : ''] }), _jsxs("p", { className: "text-xs text-text-secondary truncate", children: [user.email, !user.active ? ' · Deactivated' : user.lastSeenAt ? ` · Seen ${formatRelativeTime(user.lastSeenAt)}` : ''] })] }), _jsx("select", { value: user.role, disabled: !user.active || user.id === me?.id, title: user.id === me?.id ? 'Another admin can change your role.' : undefined, "aria-label": `Role of ${user.name}`, onChange: (e) => { void change(() => api.updateUser(user.id, { role: e.target.value })); }, className: FIELD, children: ROLES.map((r) => _jsx("option", { value: r.id, children: r.label }, r.id)) }), _jsxs("div", { className: "flex items-center gap-3 sm:w-44 sm:justify-end", children: [user.active && _jsx("button", { type: "button", className: LINK, onClick: () => { void resetLink(user); }, children: "Reset link" }), user.id !== me?.id && (user.active
                                            ? _jsx("button", { type: "button", className: DANGER_LINK, onClick: () => { void change(() => api.updateUser(user.id, { active: false })); }, children: "Deactivate" })
                                            : _jsx("button", { type: "button", className: LINK, onClick: () => { void change(() => api.updateUser(user.id, { active: true })); }, children: "Reactivate" }))] })] }, user.id))), invites.map((pending) => (_jsxs("li", { className: "flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5", "data-testid": "team-invite", children: [_jsx("div", { className: "w-8 h-8 rounded-full border border-dashed border-border flex items-center justify-center text-text-secondary flex-shrink-0", "aria-hidden": "true", children: _jsx("span", { className: "material-symbols-outlined text-base leading-none", children: "mail" }) }), _jsxs("div", { className: "flex-1 min-w-[160px]", children: [_jsx("p", { className: "text-sm text-text-primary truncate", children: pending.email }), _jsxs("p", { className: "text-xs text-text-secondary", children: ["Invited as ", ROLES.find((r) => r.id === pending.role)?.label] })] }), _jsxs("div", { className: "flex items-center gap-3 sm:w-44 sm:justify-end", children: [_jsx("button", { type: "button", className: LINK, onClick: () => { void invite(pending.email, pending.role); }, children: "New link" }), _jsx("button", { type: "button", className: DANGER_LINK, onClick: () => { void change(() => api.deleteInvite(pending.id)); }, children: "Cancel" })] })] }, pending.id)))] })), unlinked.length > 0 && (_jsxs("section", { className: "mt-5", "data-testid": "unlinked-assignees", children: [_jsx("h3", { className: "text-sm font-semibold text-text-primary", children: "Names from before accounts" }), _jsx("p", { className: "mt-0.5 mb-2 text-xs text-text-secondary", children: "Issues are assigned to these. Choose who each one is, and their issues go to that person." }), _jsx("ul", { className: "flex flex-col gap-2", children: unlinked.map((name) => (_jsxs("li", { className: "flex items-center gap-2", children: [_jsx("span", { className: "flex-1 min-w-0 text-sm text-text-primary truncate", children: name }), _jsxs("select", { value: "", "aria-label": `Who ${name} is`, className: FIELD, onChange: (e) => {
                                            const userId = e.target.value;
                                            if (userId)
                                                void change(() => api.claimAssignee(userId, name));
                                        }, children: [_jsx("option", { value: "", children: "Choose\u2026" }), users.filter((u) => u.active).map((u) => _jsx("option", { value: u.id, children: u.name }, u.id))] })] }, name))) })] }))] }) }));
}
