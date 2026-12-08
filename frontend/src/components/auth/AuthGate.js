import { jsx as _jsx, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * Shows the app to someone signed in, and otherwise the page that gets them there:
 * the first account, an invitation or reset link, or signing in.
 */
import { useEffect, useState } from 'react';
import * as api from '@/api/client';
import { useAuthStore } from '@/stores/useAuthStore';
import { Button } from '@/components/shared/Button';
import { AccountLinkScreen, AuthLayout, SetupScreen, SignInScreen } from '@/components/auth/AuthScreens';
const ROLE_CHECK_MS = 60_000;
const LINK_PATH = /^\/(?:invite|reset)\/([^/]+)$/;
export function AuthGate({ children }) {
    const status = useAuthStore((s) => s.status);
    const failed = useAuthStore((s) => s.failed);
    const load = useAuthStore((s) => s.load);
    const [linkToken, setLinkToken] = useState(() => LINK_PATH.exec(window.location.pathname)?.[1] ?? null);
    useEffect(() => {
        api.setSignedOutHandler(() => useAuthStore.getState().signedOut());
        api.setForbiddenHandler(() => { void useAuthStore.getState().refresh(); });
        void load();
        // Someone else may change this person's role while they are here.
        const timer = setInterval(() => { void useAuthStore.getState().refresh(); }, ROLE_CHECK_MS);
        return () => clearInterval(timer);
    }, [load]);
    /** Into the app, without the link in the address bar or the history. */
    const leaveLink = () => {
        window.history.replaceState(null, '', '/');
        setLinkToken(null);
    };
    if (failed) {
        return (_jsx(AuthLayout, { title: "Can't reach the server", hint: "Check that Prism is running.", children: _jsx(Button, { variant: "primary", onClick: () => void load(), children: "Try again" }) }));
    }
    if (!status)
        return null;
    if (linkToken)
        return _jsx(AccountLinkScreen, { token: linkToken, onDone: leaveLink });
    if (status.needsSetup)
        return _jsx(SetupScreen, {});
    if (!status.user)
        return _jsx(SignInScreen, {});
    return _jsx(_Fragment, { children: children });
}
