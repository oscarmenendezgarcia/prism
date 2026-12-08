import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Tokens for external agents (Claude Code, Codex, pi…), made by a member: each acts as them in
 * the spaces they choose, and says which harness it is. Prism cannot check the harness, only the member.
 */
import { useCallback, useEffect, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { HARNESS_TONES, MARK_INK } from '@/utils/workers';
import { TOKEN_FIELD, TokenSecret } from './TokenSecret';
const DAYS = [{ days: 30, label: '30 days' }, { days: 90, label: '90 days' }, { days: 365, label: 'A year' }];
/** How an agent connects to Prism through MCP. */
export const mcpSnippet = (apiUrl) => `KANBAN_API_URL=${apiUrl} PRISM_TOKEN=<the token> node mcp/mcp-server.js`;
export function AgentTokens({ tokens, onChanged }) {
    const showToast = useAppStore((s) => s.showToast);
    const spaces = useAppStore((s) => s.spaces);
    const [harnesses, setHarnesses] = useState([]);
    const [harness, setHarness] = useState('claude-code');
    const [label, setLabel] = useState('');
    const [spaceIds, setSpaceIds] = useState([]);
    const [days, setDays] = useState(90);
    const [secret, setSecret] = useState(null);
    const fail = useCallback((err) => showToast(err instanceof Error ? err.message : 'That did not work.', 'error'), [showToast]);
    useEffect(() => {
        api.getWorkerHarnesses().then((found) => { setHarnesses(found); if (found[0])
            setHarness((now) => (found.some((h) => h.id === now) ? now : found[0].id)); }).catch(fail);
    }, [fail]);
    const toggleSpace = (id) => setSpaceIds((now) => (now.includes(id) ? now.filter((s) => s !== id) : [...now, id]));
    const create = async () => {
        try {
            const created = await api.createAgentToken({ harness, label: label.trim() || undefined, spaceIds: spaceIds.length > 0 ? spaceIds : undefined, days });
            setSecret(created.secret);
            setLabel('');
            await onChanged();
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
        await onChanged();
    };
    const spaceNames = (token) => (token.spaceIds ? token.spaceIds.map((id) => spaces.find((s) => s.id === id)?.name ?? 'Deleted space').join(', ') : 'Every space');
    return (_jsxs("section", { "aria-label": "Agent tokens", "data-testid": "agent-tokens", className: "mt-8", children: [_jsx("h2", { className: "text-lg font-semibold text-text-primary", children: "Agents" }), _jsx("p", { className: "mt-1 mb-4 text-sm text-text-secondary", children: "A token for an agent that works on issues for you, from Claude Code, Codex, pi and others. It acts as you in the spaces you choose, never above member, and shows on the board as \u00ABHarness \u00B7 You\u00BB. Prism takes the harness as you declare it: it cannot check it." }), secret && _jsx(TokenSecret, { secret: secret, onDone: () => setSecret(null) }), _jsxs("form", { className: "flex flex-col gap-3 mb-4", onSubmit: (e) => { e.preventDefault(); void create(); }, children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("select", { value: harness, onChange: (e) => setHarness(e.target.value), "aria-label": "Harness", "data-testid": "agent-harness", className: TOKEN_FIELD, children: harnesses.map((h) => _jsx("option", { value: h.id, children: h.label }, h.id)) }), _jsx("input", { maxLength: 50, value: label, onChange: (e) => setLabel(e.target.value), placeholder: "Name, such as Codex on my laptop", "aria-label": "Agent name", className: `${TOKEN_FIELD} flex-1 min-w-[160px]` }), _jsx("select", { value: days, onChange: (e) => setDays(Number(e.target.value)), "aria-label": "Agent token expires", className: TOKEN_FIELD, children: DAYS.map((d) => _jsx("option", { value: d.days, children: d.label }, d.days)) }), _jsx(Button, { type: "submit", variant: "primary", size: "sm", "data-testid": "agent-token-create", children: "New agent token" })] }), _jsxs("fieldset", { className: "min-w-0", children: [_jsxs("legend", { className: "mb-1 text-[11px] font-medium text-text-secondary", children: ["Spaces ", spaceIds.length === 0 && _jsx("span", { className: "font-normal", children: "(none chosen: every space)" })] }), _jsx("div", { className: "flex flex-wrap gap-x-4 gap-y-1", children: spaces.map((space) => (_jsxs("label", { className: "flex items-center gap-2 text-xs text-text-primary cursor-pointer", children: [_jsx("input", { type: "checkbox", checked: spaceIds.includes(space.id), onChange: () => toggleSpace(space.id), className: "accent-primary" }), space.name] }, space.id))) })] })] }), _jsxs("ul", { className: "flex flex-col divide-y divide-border/40 border-y border-border/40", children: [tokens.map((token) => {
                        const tone = HARNESS_TONES[token.harness ?? 'other'] ?? HARNESS_TONES.other;
                        return (_jsxs("li", { className: "flex items-center gap-3 py-2.5", "data-testid": "agent-token-row", children: [_jsx("span", { "aria-hidden": "true", className: `w-[18px] h-[18px] grid place-items-center rounded-[5px] text-[10px] font-bold leading-none ${MARK_INK} flex-shrink-0 ${tone.className}`, children: tone.mark }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsxs("p", { className: "text-sm font-medium text-text-primary truncate", children: [token.harnessLabel ?? token.harness, token.label && _jsxs("span", { className: "text-text-secondary", children: [" \u00B7 ", token.label] })] }), _jsxs("p", { className: "text-xs text-text-secondary truncate", children: [spaceNames(token), ' · ', token.lastUsedAt ? `Used ${formatRelativeTime(token.lastUsedAt)}` : 'Not used yet', ' · ', token.expiresAt ? `Expires ${new Date(token.expiresAt).toLocaleDateString()}` : 'Never expires'] })] }), _jsx("button", { type: "button", className: "text-xs font-medium text-error hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm", "aria-label": `Revoke ${token.harnessLabel ?? 'agent'} ${token.label ?? ''}`.trim(), onClick: () => { void revoke(token.id); }, children: "Revoke" })] }, token.id));
                    }), tokens.length === 0 && _jsx("li", { className: "py-3 text-sm text-text-secondary", children: "No agent tokens yet." })] }), _jsxs("div", { className: "mt-4", children: [_jsx("p", { className: "mb-1 text-xs font-medium text-text-secondary", children: "To connect an agent through MCP" }), _jsx("pre", { "data-testid": "mcp-snippet", className: "overflow-x-auto rounded-lg border border-border bg-surface p-2 font-mono text-xs text-text-primary", children: mcpSnippet(`${window.location.origin}/api/v1`) })] })] }));
}
