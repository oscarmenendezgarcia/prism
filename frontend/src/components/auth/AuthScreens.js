import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * The pages before the app: the first account, signing in, and invitation or reset links.
 */
import { useEffect, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { useAuthStore } from '@/stores/useAuthStore';
const PASSWORD_HINT = 'At least 10 characters.';
const INPUT_CLASS = 'w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-text-primary placeholder:text-text-tertiary ' +
    'focus:outline-hidden focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors duration-fast';
export function AuthLayout({ title, hint, children }) {
    return (_jsxs("main", { className: "relative min-h-full flex items-center justify-center p-4 bg-background", children: [_jsx("div", { className: "absolute top-3 right-3", children: _jsx(ThemeToggle, {}) }), _jsxs("div", { className: "w-full max-w-sm bg-surface-elevated border border-border rounded-2xl p-6", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("div", { className: "w-7 h-7 flex items-center justify-center rounded-lg bg-primary/10", children: _jsx("span", { className: "text-primary text-sm font-bold leading-none select-none", children: "\u25C6" }) }), _jsx("span", { className: "text-lg font-semibold text-text-primary tracking-tight", children: "Prism" })] }), _jsx("h1", { className: "mt-4 text-xl font-semibold text-text-primary", children: title }), hint && _jsx("p", { className: "mt-1 text-sm text-text-secondary", children: hint }), _jsx("div", { className: "mt-4", children: children })] })] }));
}
function Field({ label, hint, ...input }) {
    const id = `auth-${label.toLowerCase().replace(/\W+/g, '-')}`;
    return (_jsxs("div", { className: "mb-3", children: [_jsx("label", { htmlFor: id, className: "block mb-1 text-sm font-medium text-text-primary", children: label }), _jsx("input", { id: id, className: INPUT_CLASS, required: true, ...input }), hint && _jsx("p", { className: "mt-1 text-xs text-text-secondary", children: hint })] }));
}
/** A form that says what went wrong and can't be sent twice. */
function AuthForm({ submitLabel, onSubmit, children }) {
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const handleSubmit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await onSubmit();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Something went wrong.');
            setBusy(false);
        }
    };
    return (_jsxs("form", { onSubmit: (e) => void handleSubmit(e), children: [children, error && _jsx("p", { role: "alert", className: "mb-3 text-sm text-error", children: error }), _jsx(Button, { type: "submit", variant: "primary", disabled: busy, className: "w-full justify-center", children: submitLabel })] }));
}
/** The link the server prints carries the code, so that there is nothing to copy. */
function takeSetupCodeFromAddress() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('setup') ?? '';
    if (code) {
        params.delete('setup');
        window.history.replaceState(null, '', `${window.location.pathname}${params.size > 0 ? `?${params}` : ''}`);
    }
    return code;
}
export function SetupScreen() {
    const signedIn = useAuthStore((s) => s.signedIn);
    const [codeFromLink] = useState(takeSetupCodeFromAddress);
    const [setupCode, setSetupCode] = useState(codeFromLink);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    return (_jsx(AuthLayout, { title: "Create the admin account", hint: "You are the first one here. You can invite your team next.", children: _jsxs(AuthForm, { submitLabel: "Create account", onSubmit: async () => {
                const { user } = await api.setUp({ name, email, password, setupCode });
                signedIn(user);
            }, children: [!codeFromLink && (_jsx(Field, { label: "Setup code", hint: "The server prints it when it starts. It is also in the file setup-code, in its data folder.", autoComplete: "off", value: setupCode, onChange: (e) => setSetupCode(e.target.value) })), _jsx(Field, { label: "Name", autoComplete: "name", maxLength: 50, value: name, onChange: (e) => setName(e.target.value) }), _jsx(Field, { label: "Email", type: "email", autoComplete: "username", value: email, onChange: (e) => setEmail(e.target.value) }), _jsx(Field, { label: "Password", type: "password", autoComplete: "new-password", minLength: 10, hint: PASSWORD_HINT, value: password, onChange: (e) => setPassword(e.target.value) })] }) }));
}
export function SignInScreen() {
    const signedIn = useAuthStore((s) => s.signedIn);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    return (_jsxs(AuthLayout, { title: "Sign in", children: [_jsxs(AuthForm, { submitLabel: "Sign in", onSubmit: async () => {
                    const { user } = await api.signIn(email, password);
                    signedIn(user);
                }, children: [_jsx(Field, { label: "Email", type: "email", autoComplete: "username", autoFocus: true, value: email, onChange: (e) => setEmail(e.target.value) }), _jsx(Field, { label: "Password", type: "password", autoComplete: "current-password", value: password, onChange: (e) => setPassword(e.target.value) })] }), _jsx("p", { className: "mt-3 text-xs text-text-secondary", children: "Forgot your password? Ask an admin for a reset link." })] }));
}
const ROLE_LABELS = { admin: 'Admin', member: 'Member', viewer: 'Viewer' };
export function AccountLinkScreen({ token, onDone }) {
    const signedIn = useAuthStore((s) => s.signedIn);
    const [link, setLink] = useState(undefined);
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    useEffect(() => {
        api.getAccountLink(token).then(setLink).catch(() => setLink(null));
    }, [token]);
    if (link === undefined)
        return null;
    if (link === null) {
        return (_jsx(AuthLayout, { title: "This link is not valid any more", hint: "It may have been used or have expired. Ask an admin for a new one.", children: _jsx(Button, { variant: "secondary", onClick: onDone, children: "Go to sign in" }) }));
    }
    const invite = link.kind === 'invite';
    const hint = invite
        ? _jsxs(_Fragment, { children: ["Join as ", _jsx("strong", { children: link.role ? ROLE_LABELS[link.role] : '' }), " with ", link.email, "."] })
        : _jsxs(_Fragment, { children: ["For ", link.email, "."] });
    return (_jsx(AuthLayout, { title: invite ? `${link.createdBy} invited you` : 'Choose a new password', hint: hint, children: _jsxs(AuthForm, { submitLabel: invite ? 'Join' : 'Save password', onSubmit: async () => {
                const { user } = await api.redeemAccountLink(token, { ...(invite && { name }), password });
                signedIn(user);
                onDone();
            }, children: [_jsx("input", { type: "email", autoComplete: "username", value: link.email, readOnly: true, hidden: true }), invite && _jsx(Field, { label: "Your name", autoComplete: "name", maxLength: 50, value: name, onChange: (e) => setName(e.target.value) }), _jsx(Field, { label: invite ? 'Choose a password' : 'New password', type: "password", autoComplete: "new-password", minLength: 10, hint: PASSWORD_HINT, value: password, onChange: (e) => setPassword(e.target.value) })] }) }));
}
