import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * The API tokens of whoever is signed in, for scripts and MCP. They act as this person, never
 * above their role, and each is shown once.
 */
import { useCallback, useEffect, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { Modal } from '@/components/shared/Modal';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { AgentTokens } from './AgentTokens';
import { TOKEN_FIELD, TokenSecret } from './TokenSecret';
const FIELD = TOKEN_FIELD;
const EXPIRY = [
    { days: 30, label: '30 days' },
    { days: 90, label: '90 days' },
    { days: 365, label: 'A year' },
    { days: null, label: 'Never' },
];
export function TokensModal({ onClose }) {
    const isViewer = useAuthStore((s) => s.status?.user?.role === 'viewer');
    const showToast = useAppStore((s) => s.showToast);
    const [tokens, setTokens] = useState([]);
    const [name, setName] = useState('');
    const [access, setAccess] = useState(isViewer ? 'read' : 'full');
    const [days, setDays] = useState(90);
    const [secret, setSecret] = useState(null);
    const fail = useCallback((err) => {
        showToast(err instanceof Error ? err.message : 'That did not work.', 'error');
    }, [showToast]);
    const refresh = useCallback(() => api.getApiTokens().then(setTokens).catch(fail), [fail]);
    useEffect(() => { void refresh(); }, [refresh]);
    const mine = tokens.filter((token) => token.kind !== 'agent');
    const agents = tokens.filter((token) => token.kind === 'agent');
    const create = async () => {
        try {
            const created = await api.createApiToken({ name, access, days });
            setSecret(created.secret);
            setName('');
            await refresh();
        }
        catch (err) {
            fail(err);
        }
    };
    const revoke = async (id) => {
        try {
            await api.deleteApiToken(id);
        }
        catch (err) {
            fail(err);
        }
        await refresh();
    };
    return (_jsx(Modal, { open: true, onClose: onClose, title: "API tokens", maxWidth: "max-w-2xl", children: _jsxs("div", { className: "p-5 max-h-[80vh] overflow-y-auto", "data-testid": "tokens-modal", children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsx("h2", { className: "text-lg font-semibold text-text-primary", children: "API tokens" }), _jsx(Button, { variant: "icon", "aria-label": "Close", onClick: onClose, children: _jsx("span", { className: "material-symbols-outlined text-lg leading-none", "aria-hidden": "true", children: "close" }) })] }), _jsxs("p", { className: "mt-1 mb-4 text-sm text-text-secondary", children: ["For scripts and MCP: send it as ", _jsx("code", { className: "font-mono text-xs", children: "Authorization: Bearer \u2026" }), ", or set it as ", _jsx("code", { className: "font-mono text-xs", children: "PRISM_TOKEN" }), ". It acts as you, so treat it like a password."] }), secret && _jsx(TokenSecret, { secret: secret, onDone: () => setSecret(null) }), _jsxs("form", { className: "flex flex-wrap items-center gap-2 mb-4", onSubmit: (e) => { e.preventDefault(); void create(); }, children: [_jsx("input", { required: true, maxLength: 50, value: name, onChange: (e) => setName(e.target.value), placeholder: "What it is for", "aria-label": "What the token is for", className: `${FIELD} flex-1 min-w-[160px]` }), !isViewer && (_jsxs("select", { value: access, onChange: (e) => setAccess(e.target.value), "aria-label": "Access", className: FIELD, children: [_jsx("option", { value: "full", children: "Full" }), _jsx("option", { value: "read", children: "Read only" })] })), _jsx("select", { value: days ?? '', onChange: (e) => setDays(e.target.value ? Number(e.target.value) : null), "aria-label": "Expires", className: FIELD, children: EXPIRY.map((option) => _jsx("option", { value: option.days ?? '', children: option.label }, option.label)) }), _jsx(Button, { type: "submit", variant: "primary", size: "sm", children: "New token" })] }), _jsxs("ul", { className: "flex flex-col divide-y divide-border/40 border-y border-border/40", children: [mine.map((token) => (_jsxs("li", { className: "flex items-center gap-3 py-2.5", "data-testid": "token-row", children: [_jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("p", { className: "text-sm font-medium text-text-primary truncate", children: token.name }), _jsxs("p", { className: "text-xs text-text-secondary truncate", children: [token.access === 'read' ? 'Read only' : 'Full', ' · ', token.lastUsedAt ? `Used ${formatRelativeTime(token.lastUsedAt)}` : 'Not used yet', ' · ', token.expiresAt ? `Expires ${new Date(token.expiresAt).toLocaleDateString()}` : 'Never expires'] })] }), _jsx("button", { type: "button", className: "text-xs font-medium text-error hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm", "aria-label": `Revoke ${token.name}`, onClick: () => { void revoke(token.id); }, children: "Revoke" })] }, token.id))), mine.length === 0 && _jsx("li", { className: "py-3 text-sm text-text-secondary", children: "No tokens yet." })] }), !isViewer && _jsx(AgentTokens, { tokens: agents, onChanged: refresh })] }) }));
}
