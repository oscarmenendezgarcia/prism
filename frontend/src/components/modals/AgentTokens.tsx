/**
 * Tokens for external agents (Claude Code, Codex, pi…), made by a member: each acts as them in
 * the spaces they choose, and says which harness it is. Prism cannot check the harness, only the member.
 */

import { useCallback, useEffect, useId, useState } from 'react';
import * as api from '@/api/client';
import { ACTION_LIST, TEXT_ACTION, useListFocus } from '@/components/shared/actionList';
import { Button } from '@/components/shared/Button';
import { Select } from '@/components/shared/Select';
import { useAppStore } from '@/stores/useAppStore';
import type { ApiToken, WorkerHarnessId } from '@/types';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { HARNESS_TONES, MARK_INK } from '@/utils/workers';
import { TOKEN_FIELD, TokenSecret } from './TokenSecret';

const DAYS = [{ days: 30, label: '30 days' }, { days: 90, label: '90 days' }, { days: 365, label: 'A year' }] as const;

interface HarnessOption { id: WorkerHarnessId; label: string }

const TOKEN_FILE = '~/.config/prism/agent.token';

/** How an agent connects to Prism: the token goes in a file, never in a command or a configuration. */
const SAVE_TOKEN = `mkdir -p ~/.config/prism\n(umask 077; cat > ${TOKEN_FILE})`;
const connectAgent = (url: string) => `prism init --harness claude \\\n  --token-file ${TOKEN_FILE} \\\n  --url ${url}`;

const COMMAND = 'overflow-x-auto rounded-lg border border-border bg-surface p-2 font-mono text-xs text-text-primary';

export function AgentTokens({ tokens, onChanged }: { tokens?: ApiToken[]; onChanged: () => Promise<unknown> }) {
  const headingId = useId();
  const { listRef, focusList } = useListFocus();
  const showToast = useAppStore((s) => s.showToast);
  const spaces = useAppStore((s) => s.spaces);
  const [harnesses, setHarnesses] = useState<HarnessOption[]>([]);
  const [harness, setHarness] = useState<WorkerHarnessId>('claude-code');
  const [label, setLabel] = useState('');
  const [spaceIds, setSpaceIds] = useState<string[]>([]);
  const [days, setDays] = useState<30 | 90 | 365>(90);
  const [secret, setSecret] = useState<string | null>(null);

  const fail = useCallback((err: unknown) => showToast(err instanceof Error ? err.message : 'That did not work.', 'error'), [showToast]);

  useEffect(() => {
    api.getWorkerHarnesses().then(({ harnesses: found }) => { setHarnesses(found); if (found[0]) setHarness((now) => (found.some((h) => h.id === now) ? now : found[0].id)); }).catch(fail);
  }, [fail]);

  const toggleSpace = (id: string) => setSpaceIds((now) => (now.includes(id) ? now.filter((s) => s !== id) : [...now, id]));

  const create = async () => {
    try {
      const created = await api.createAgentToken({ harness, label: label.trim() || undefined, spaceIds: spaceIds.length > 0 ? spaceIds : undefined, days });
      setSecret(created.secret);
      setLabel('');
      await onChanged();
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
    await onChanged();
  };

  const spaceNames = (token: ApiToken) => (token.spaceIds ? token.spaceIds.map((id) => spaces.find((s) => s.id === id)?.name ?? 'Deleted space').join(', ') : 'Every space');

  return (
    <section aria-labelledby={headingId} data-testid="agent-tokens">
      <h3 id={headingId} className="text-sm font-semibold text-text-primary">Agent tokens</h3>
      <p className="mt-1 mb-4 text-sm text-text-secondary">
        A token for an agent that works on issues for you, from Claude Code, Codex, pi and others. It acts as you in the spaces you choose, never above member, and shows on the board as «Harness · You». If you have two from the same harness, name them: that is how Prism tells them apart. A new token with the same harness and name is the same agent. Prism takes the harness as you declare it: it cannot check it.
      </p>

      {secret && <TokenSecret key={secret} secret={secret} onDone={() => { setSecret(null); focusList(); }} />}

      <form className="flex flex-col gap-3 mb-4" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <div className="flex flex-wrap items-center gap-2">
          <Select inset={2} value={harness} onChange={(e) => setHarness(e.target.value as WorkerHarnessId)} aria-label="Harness" data-testid="agent-harness" className={TOKEN_FIELD}>
            {harnesses.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
          </Select>
          <input
            maxLength={50}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Name, such as laptop"
            aria-label="Agent name"
            className={`${TOKEN_FIELD} flex-1 min-w-[160px]`}
          />
          <Select inset={2} value={days} onChange={(e) => setDays(Number(e.target.value) as 30 | 90 | 365)} aria-label="Agent token expires" className={TOKEN_FIELD}>
            {DAYS.map((d) => <option key={d.days} value={d.days}>{d.label}</option>)}
          </Select>
          <Button type="submit" variant="primary" size="sm" data-testid="agent-token-create">New agent token</Button>
        </div>
        <fieldset className="min-w-0">
          <legend className="mb-1 text-[11px] font-medium text-text-secondary">Spaces {spaceIds.length === 0 && <span className="font-normal">(none chosen: every space)</span>}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {spaces.map((space) => (
              <label key={space.id} className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
                <input type="checkbox" checked={spaceIds.includes(space.id)} onChange={() => toggleSpace(space.id)} className="accent-primary" />
                {space.name}
              </label>
            ))}
          </div>
        </fieldset>
      </form>

      <ul ref={listRef} tabIndex={-1} aria-labelledby={headingId} className={ACTION_LIST}>
        {tokens?.map((token) => {
          const tone = HARNESS_TONES[token.harness ?? 'other'] ?? HARNESS_TONES.other;
          return (
            <li key={token.id} className="flex items-center gap-3 py-2.5" data-testid="agent-token-row">
              <span aria-hidden="true" className={`w-[18px] h-[18px] grid place-items-center rounded-[5px] text-[10px] font-bold leading-none ${MARK_INK} flex-shrink-0 ${tone.className}`}>{tone.mark}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-text-primary truncate">{token.harnessLabel ?? token.harness}{token.label && <span className="text-text-secondary"> · {token.label}</span>}</p>
                <p className="text-xs text-text-secondary truncate">
                  {spaceNames(token)}
                  {' · '}{token.lastUsedAt ? `Used ${formatRelativeTime(token.lastUsedAt)}` : 'Not used yet'}
                  {' · '}{token.expiresAt ? `Expires ${new Date(token.expiresAt).toLocaleDateString()}` : 'Never expires'}
                </p>
              </div>
              <button
                type="button"
                className={`${TEXT_ACTION} text-error`}
                aria-label={`Revoke ${token.harnessLabel ?? 'agent'} ${token.label ?? ''}`.trim()}
                onClick={() => { void revoke(token.id); }}
              >
                Revoke
              </button>
            </li>
          );
        })}
        {tokens?.length === 0 && <li className="py-3 text-sm text-text-secondary">No agent tokens yet.</li>}
      </ul>

      <div className="mt-4 text-sm text-text-secondary" data-testid="connect-agent">
        <h4 className="font-medium text-text-primary">To connect an agent</h4>
        <p className="mt-1 mb-2">On its computer, save the token you just made in a file only you can read: run this, paste the token, press Enter and then Ctrl-D. Each agent needs a file of its own: change <code className="font-mono text-xs">agent</code> to its name, here and below.</p>
        <pre className={COMMAND}>{SAVE_TOKEN}</pre>
        <p className="mt-3 mb-2">Then, with Prism installed there (<code className="font-mono text-xs">npm install -g prism-kanban</code>), run this in the folder where the agent works. <code className="font-mono text-xs">claude</code> is Claude Code; <code className="font-mono text-xs">pi</code> goes the same way, and <code className="font-mono text-xs">codex</code> and <code className="font-mono text-xs">hermes</code> ask for one more option.</p>
        <pre className={COMMAND}>{connectAgent(window.location.origin)}</pre>
        <p className="mt-3">Then start a new session of the agent: one already open does not see Prism, nor its rules.</p>
      </div>
    </section>
  );
}
