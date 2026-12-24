/**
 * Two sections of Settings: the API tokens of whoever is signed in, for scripts and MCP, and those of
 * their agents (AgentTokens). They act as this person, never above their role, and each is shown once.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { Select } from '@/components/shared/Select';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type { ApiToken } from '@/types';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { AgentTokens } from './AgentTokens';
import { TOKEN_ACTION, TOKEN_FIELD, TOKEN_LIST, TokenSecret } from './TokenSecret';

const EXPIRY = [
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: 'A year' },
  { days: null, label: 'Never' },
];

export function ApiTokens() {
  const headingId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  // Without a jump: on a phone the list may be out of sight.
  const focusList = () => listRef.current?.focus({ preventScroll: true });
  const isViewer = useAuthStore((s) => s.status?.user?.role === 'viewer');
  const showToast = useAppStore((s) => s.showToast);
  // null until they arrive: whoever came for the theme is not told that they have none.
  const [tokens, setTokens] = useState<ApiToken[] | null>(null);
  const [name, setName] = useState('');
  const [access, setAccess] = useState<ApiToken['access']>(isViewer ? 'read' : 'full');
  const [days, setDays] = useState<number | null>(90);
  const [secret, setSecret] = useState<string | null>(null);

  const fail = useCallback((err: unknown) => {
    showToast(err instanceof Error ? err.message : 'That did not work.', 'error');
  }, [showToast]);

  const refresh = useCallback(() => api.getApiTokens().then(setTokens).catch(fail), [fail]);
  useEffect(() => { void refresh(); }, [refresh]);
  const mine = tokens?.filter((token) => token.kind !== 'agent');
  const agents = tokens?.filter((token) => token.kind === 'agent');

  const create = async () => {
    try {
      const created = await api.createApiToken({ name, access, days });
      setSecret(created.secret);
      setName('');
      await refresh();
    } catch (err) {
      fail(err);
    }
  };

  const revoke = async (id: string) => {
    try {
      await api.deleteApiToken(id);
      focusList();
    } catch (err) {
      fail(err);
    }
    await refresh();
  };

  return (
    <>
      <section aria-labelledby={headingId}>
        <h3 id={headingId} className="text-sm font-semibold text-text-primary">API tokens</h3>
        <p className="mt-1 mb-4 text-sm text-text-secondary">
          For scripts and MCP: send it as <code className="font-mono text-xs">Authorization: Bearer …</code>, or set it as <code className="font-mono text-xs">PRISM_TOKEN</code>. It acts as you, so treat it like a password.
        </p>

        {secret && <TokenSecret key={secret} secret={secret} onDone={() => { setSecret(null); focusList(); }} />}

        <form className="flex flex-wrap items-center gap-2 mb-4" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <input
            required
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="What it is for"
            aria-label="What the token is for"
            className={`${TOKEN_FIELD} flex-1 min-w-[160px]`}
          />
          {!isViewer && (
            <Select inset={2} value={access} onChange={(e) => setAccess(e.target.value as ApiToken['access'])} aria-label="Access" className={TOKEN_FIELD}>
              <option value="full">Full</option>
              <option value="read">Read only</option>
            </Select>
          )}
          <Select inset={2} value={days ?? ''} onChange={(e) => setDays(e.target.value ? Number(e.target.value) : null)} aria-label="Expires" className={TOKEN_FIELD}>
            {EXPIRY.map((option) => <option key={option.label} value={option.days ?? ''}>{option.label}</option>)}
          </Select>
          <Button type="submit" variant="primary" size="sm">New token</Button>
        </form>

        <ul ref={listRef} tabIndex={-1} aria-labelledby={headingId} className={TOKEN_LIST}>
          {mine?.map((token) => (
            <li key={token.id} className="flex items-center gap-3 py-2.5" data-testid="token-row">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-text-primary truncate">{token.name}</p>
                <p className="text-xs text-text-secondary truncate">
                  {token.access === 'read' ? 'Read only' : 'Full'}
                  {' · '}{token.lastUsedAt ? `Used ${formatRelativeTime(token.lastUsedAt)}` : 'Not used yet'}
                  {' · '}{token.expiresAt ? `Expires ${new Date(token.expiresAt).toLocaleDateString()}` : 'Never expires'}
                </p>
              </div>
              <button
                type="button"
                className={`${TOKEN_ACTION} text-error`}
                aria-label={`Revoke ${token.name}`}
                onClick={() => { void revoke(token.id); }}
              >
                Revoke
              </button>
            </li>
          ))}
          {mine?.length === 0 && <li className="py-3 text-sm text-text-secondary">No tokens yet.</li>}
        </ul>
      </section>

      {!isViewer && <AgentTokens tokens={agents} onChanged={refresh} />}
    </>
  );
}
