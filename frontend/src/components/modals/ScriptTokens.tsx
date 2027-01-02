/**
 * The tokens made by hand: for scripts, and for the agents that someone sets up on their own. They act as
 * whoever is signed in, never above their role, and each is shown once.
 */

import { useEffect, useState, type ReactNode } from 'react';
import * as api from '@/api/client';
import { ACTION_LIST, TEXT_ACTION, useListFocus } from '@/components/shared/actionList';
import { Button } from '@/components/shared/Button';
import { Select } from '@/components/shared/Select';
import { useAuthStore } from '@/stores/useAuthStore';
import type { AgentReach, ApiToken, WorkerHarnessId } from '@/types';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { toastError } from '@/utils/toastError';
import { AGENT_DAYS, TOKEN_FIELD, TokenSecret } from './TokenSecret';

/** What a token is for: a script, by what it may do, or an agent of some harness. */
type Purpose = ApiToken['access'] | WorkerHarnessId;

const Code = ({ children }: { children: ReactNode }) => <code className="font-mono text-xs [overflow-wrap:anywhere]">{children}</code>;

interface ScriptTokensProps {
  /** All of them: an agent has its own row somewhere else. */
  tokens: ApiToken[];
  onChanged: () => Promise<unknown>;
}

export function ScriptTokens({ tokens, onChanged }: ScriptTokensProps) {
  const isViewer = useAuthStore((s) => s.status?.user?.role === 'viewer');
  const { listRef, focusList } = useListFocus();
  const [harnesses, setHarnesses] = useState<Array<{ id: WorkerHarnessId; label: string }>>([]);
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState<Purpose>(isViewer ? 'read' : 'full');
  const [days, setDays] = useState<AgentReach['days']>(90);
  const [secret, setSecret] = useState<string | null>(null);
  const scripts = tokens.filter((token) => token.kind !== 'agent');

  useEffect(() => {
    if (isViewer) return;
    // Without them, there are still the scripts.
    api.getWorkerHarnesses().then(({ harnesses: found }) => setHarnesses(found)).catch(() => {});
  }, [isViewer]);

  const attempt = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (err) {
      toastError(err);
    }
    await onChanged();
  };
  const create = () => attempt(async () => {
    const made = purpose === 'full' || purpose === 'read'
      ? await api.createApiToken({ name, access: purpose, days })
      : await api.createAgentToken({ harness: purpose, label: name.trim(), days });
    setSecret(made.secret);
    setName('');
  });
  const revoke = (id: string) => attempt(async () => {
    await api.deleteApiToken(id);
    focusList();
  });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-secondary">
        Save the token in a file only you can read: it {isViewer ? 'reads what you can' : 'works in your name, in every space'}. A script sends it as <Code>Authorization: Bearer</Code>.
        {!isViewer && <> An agent gets the path of the file in <Code>PRISM_TOKEN_FILE</Code> and <Code>{window.location.origin}/api/v1</Code> in <Code>KANBAN_API_URL</Code>.</>}
      </p>
      {secret && <TokenSecret key={secret} secret={secret} onDone={() => { setSecret(null); focusList(); }} />}
      <form aria-label="Make a token" className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <input
          required
          maxLength={50}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name"
          aria-label="Name of the token"
          className={`${TOKEN_FIELD} flex-1 min-w-[120px]`}
        />
        {!isViewer && (
          <Select inset={2} value={purpose} onChange={(e) => setPurpose(e.target.value as Purpose)} aria-label="What it is for" className={TOKEN_FIELD}>
            <option value="full">A script</option>
            <option value="read">A script that only reads</option>
            {harnesses.map(({ id, label }) => <option key={id} value={id}>{id === 'other' ? 'Another agent' : label}</option>)}
          </Select>
        )}
        <Select inset={2} value={days} onChange={(e) => setDays(Number(e.target.value) as AgentReach['days'])} aria-label="Stops after" className={TOKEN_FIELD}>
          {AGENT_DAYS.map((option) => <option key={option.days} value={option.days}>{option.label}</option>)}
        </Select>
        <Button type="submit" variant="outlined" disabled={!name.trim()} className="max-sm:touch-hit pointer-coarse:touch-hit">New token</Button>
      </form>
      <ul ref={listRef} tabIndex={-1} aria-label="Tokens for scripts" className={scripts.length > 0 ? ACTION_LIST : 'outline-hidden'}>
        {scripts.map((token) => (
          <li key={token.id} className="flex items-center gap-3 py-2.5" data-testid="token-row">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-text-primary truncate">{token.name}</p>
              <p className="text-xs text-text-secondary">{token.access === 'read' ? 'Only reads · ' : ''}{token.lastUsedAt ? `Used ${formatRelativeTime(token.lastUsedAt)}` : 'Not used yet'} · {token.expiresAt ? `Stops ${new Date(token.expiresAt).toLocaleDateString()}` : 'Never stops'}</p>
            </div>
            <button type="button" className={`${TEXT_ACTION} text-error`} aria-label={`Revoke ${token.name}`} onClick={() => void revoke(token.id)}>Revoke</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
