import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * A token just made. Its secret is shown this once, with a way to copy it.
 */
import { useState } from 'react';
import { Button } from '@/components/shared/Button';
export const TOKEN_FIELD = 'bg-surface border border-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50';
export function TokenSecret({ secret, onDone }) {
    const [copied, setCopied] = useState(false);
    const copy = () => { navigator.clipboard?.writeText(secret).then(() => setCopied(true)).catch(() => { }); };
    return (_jsxs("div", { className: "mb-4 p-3 rounded-xl border border-primary/30 bg-primary/[0.06]", "data-testid": "token-secret", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("p", { className: "text-sm font-semibold text-text-primary flex-1", children: "Copy your new token now. You won't see it again." }), _jsx("button", { type: "button", className: "text-xs font-medium text-primary hover:underline", onClick: onDone, children: "Done" })] }), _jsxs("div", { className: "mt-2 flex items-center gap-2", children: [_jsx("input", { readOnly: true, value: secret, "aria-label": "New token", "data-testid": "token-value", onFocus: (e) => e.target.select(), className: `${TOKEN_FIELD} flex-1 min-w-0 font-mono text-xs` }), _jsx(Button, { variant: "secondary", size: "sm", onClick: copy, children: copied ? 'Copied' : 'Copy' })] })] }));
}
