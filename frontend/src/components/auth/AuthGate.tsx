/**
 * Shows the app to someone signed in, and otherwise the page that gets them there:
 * the first account, an invitation or reset link, or signing in.
 */

import React, { useEffect, useState } from 'react';
import * as api from '@/api/client';
import { useAuthStore } from '@/stores/useAuthStore';
import { Button } from '@/components/shared/Button';
import { AccountLinkScreen, AuthLayout, SetupScreen, SignInScreen } from '@/components/auth/AuthScreens';

const ROLE_CHECK_MS = 60_000;

const LINK_PATH = /^\/(?:invite|reset)\/([^/]+)$/;
/** The link inside the line that connects an agent, opened in a browser: it does nothing here, and is not used up. */
const AGENT_LINK_PATH = '/c';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const failed = useAuthStore((s) => s.failed);
  const load   = useAuthStore((s) => s.load);
  const [linkToken, setLinkToken] = useState(() => LINK_PATH.exec(window.location.pathname)?.[1] ?? null);

  useEffect(() => {
    api.setSignedOutHandler(() => useAuthStore.getState().signedOut());
    api.setForbiddenHandler(() => { void useAuthStore.getState().refresh(); });
    void load();
    // Someone else may change this person's role while they are here.
    const timer = setInterval(() => { void useAuthStore.getState().refresh(); }, ROLE_CHECK_MS);
    return () => clearInterval(timer);
  }, [load]);

  const [isAgentLink, setIsAgentLink] = useState(() => window.location.pathname === AGENT_LINK_PATH);

  // Still good: not for whoever looks at the history of this browser.
  useEffect(() => { if (isAgentLink) window.history.replaceState(null, '', AGENT_LINK_PATH); }, [isAgentLink]);

  /** Into the app, without the link in the address bar or the history. */
  const leaveLink = () => {
    window.history.replaceState(null, '', '/');
    setLinkToken(null);
    setIsAgentLink(false);
  };

  if (isAgentLink) {
    return (
      <AuthLayout title="This link connects an agent" hint="It does nothing in a browser. Paste the whole line that Prism gave you into your agent, or into a terminal in its folder.">
        <Button variant="primary" onClick={leaveLink}>Go to Prism</Button>
      </AuthLayout>
    );
  }

  if (failed) {
    return (
      <AuthLayout title="Can't reach the server" hint="Check that Prism is running.">
        <Button variant="primary" onClick={() => void load()}>Try again</Button>
      </AuthLayout>
    );
  }
  if (!status) return null;
  if (linkToken) return <AccountLinkScreen token={linkToken} onDone={leaveLink} />;
  if (status.needsSetup) return <SetupScreen />;
  if (!status.user) return <SignInScreen />;
  return <>{children}</>;
}
