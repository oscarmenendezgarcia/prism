/**
 * The tokens made by hand: for scripts, and for the agents that Prism cannot set up. They act as whoever
 * is signed in, never above their role, and each is shown once.
 */

import { useEffect, useState } from 'react';
import * as api from '@/api/client';
import { ACTION_LIST, TEXT_ACTION, useListFocus } from '@/components/shared/actionList';
import { Button } from '@/components/shared/Button';
import { Select } from '@/components/shared/Select';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type { AgentReach, ApiToken, WorkerHarnessId } from '@/types';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { AGENT_DAYS, TOKEN_FIELD, TokenSecret } from './TokenSecret';

/** The agents that `prism connect` sets up: they need no token made here. */
export const CONNECTS_BY_LINE: WorkerHarnessId[] = ['claude-code', 'codex', 'pi', 'hermes'];

/** What a token is for: a script, by what it may do, or an agent of some harness. */
type Purpose = ApiToken['access'] | WorkerHarnessId;

interface ScriptTokensProps {
  /** All of them: an agent has its own row somewhere else. */
  tokens: ApiToken[];
  onChanged: () => Promise<unknown>;
}

export function ScriptTokens({ tokens, onChanged }: ScriptTokensProps) {
  const isViewer = useAuthStore((s) => s.status?.user?.role === 'viewer');
  const showToast = useAppStore((s) => s.showToast);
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
    api.getWorkerHarnesses().then(({ harnesses: found }) => setHarnesses(found.filter(({ id }) => !CONNECTS_BY_LINE.includes(id)))).catch(() => {});
  }, [isViewer]);

  const attempt = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'That did not work.', 'error');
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
        Save the token in a file only you can read, and set <code className="font-mono text-xs">PRISM_TOKEN_FILE</code> to its path. It works in your name: treat it like a password.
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
              <p className="text-xs text-text-secondary">{token.access === 'read' ? 'Only reads · ' : ''}{token.lastUsedAt ? `Used ${formatRelativeTime(token.lastUsedAt)}` : 'Not used yet'}</p>
            </div>
            <button type="button" className={`${TEXT_ACTION} text-error`} aria-label={`Revoke ${token.name}`} onClick={() => void revoke(token.id)}>Revoke</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
