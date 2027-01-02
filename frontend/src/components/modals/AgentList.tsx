/** Your agents, with a button to connect another; and, folded, the tokens made by hand. */

import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { ACTION_LIST, TEXT_ACTION, useListFocus } from '@/components/shared/actionList';
import { BAR_ICON } from '@/components/shared/barButton';
import { Button } from '@/components/shared/Button';
import { MoreMenu } from '@/components/shared/MoreMenu';
import { HarnessMark } from '@/components/shared/WorkerChip';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type { ApiToken, WorkerHarnessId } from '@/types';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { keepFieldFocus } from '@/utils/touch';
import { toastError } from '@/utils/toastError';
import { ScriptTokens } from './ScriptTokens';
import { TOKEN_FIELD } from './TokenSecret';

const DAY_MS = 24 * 60 * 60 * 1000;
/** From here on, its row says when it stops. */
const SOON_DAYS = 14;

/** The agents that `prism connect` sets up. */
const CONNECTS_BY_LINE: WorkerHarnessId[] = ['claude-code', 'codex', 'pi', 'hermes'];

const connectOne = () => useAppStore.getState().openAccountDialog('connect');

export function AgentList() {
  const isViewer = useAuthStore((s) => s.status?.user?.role === 'viewer');
  const showToast = useAppStore((s) => s.showToast);
  const { listRef, focusList } = useListFocus();
  const addRef = useRef<HTMLButtonElement>(null);
  // null until they arrive: nobody is told that they have none.
  const [tokens, setTokens] = useState<ApiToken[] | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const agents = tokens?.filter((token) => token.kind === 'agent') ?? [];

  const refresh = useCallback(async () => {
    const now = await api.getApiTokens().catch(toastError);
    if (now) setTokens(now);
    return now;
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const rename = async (agent: ApiToken, label: string, byKey: boolean) => {
    setNaming(null);
    if (label && label !== agent.label) {
      await api.renameAgent(agent.id, label).catch(toastError);
      await refresh();
    }
    // Out of the field with the mouse or Tab, the focus is already somewhere else.
    if (byKey) focusList();
  };
  const disconnect = async (agent: ApiToken) => {
    try {
      await api.deleteApiToken(agent.id);
      showToast(`${agent.harnessLabel} disconnected`, 'success');
    } catch (err) {
      toastError(err);
    }
    const now = await refresh();
    if (now && !now.some((token) => token.kind === 'agent')) addRef.current?.focus();
    else focusList();
  };

  // An agent never works for a viewer: what they have here is for scripts.
  if (isViewer) return tokens && <ScriptTokens tokens={tokens} onChanged={refresh} />;

  return (
    <>
      <div>
        <div className="flex items-center justify-between gap-3 max-sm:flex-col max-sm:items-start">
          <p className="text-sm text-text-secondary">
            {tokens && (agents.length > 0 ? 'They work in your name.' : 'An agent takes issues from the board and works on them in your name.')}
          </p>
          <Button ref={addRef} onClick={connectOne} className="flex-shrink-0 max-sm:touch-hit pointer-coarse:touch-hit">
            <span className={BAR_ICON} aria-hidden="true">add</span>
            Connect an agent
          </Button>
        </div>
        {agents.length > 0 && (
          <ul ref={listRef} tabIndex={-1} aria-label="Your agents" className={`${ACTION_LIST} mt-3`}>
            {agents.map((agent) => (
              <AgentRow
                key={agent.id}
                agent={agent}
                naming={naming === agent.id}
                onName={() => setNaming(agent.id)}
                onRename={(label, byKey) => void rename(agent, label, byKey)}
                onDisconnect={() => void disconnect(agent)}
              />
            ))}
          </ul>
        )}
      </div>
      {tokens && (
        <details className={`group ${agents.length > 0 ? '' : 'border-t border-border-subtle pt-3'}`}>
          <summary className="flex items-center gap-1 min-h-9 pointer-coarse:min-h-touch -ml-1 text-sm font-medium text-text-secondary hover:text-text-primary cursor-pointer list-none [&::-webkit-details-marker]:hidden rounded-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary">
            <span className={`${BAR_ICON} transition-transform duration-fast ease-out group-open:rotate-90 motion-reduce:transition-none`} aria-hidden="true">chevron_right</span>
            Tokens for scripts and other agents
          </summary>
          <div className="pt-2"><ScriptTokens tokens={tokens} onChanged={refresh} /></div>
        </details>
      )}
    </>
  );
}

interface AgentRowProps {
  agent: ApiToken;
  naming: boolean;
  onName: () => void;
  /** With the same name, or none, it keeps the one it has. */
  onRename: (label: string, byKey: boolean) => void;
  onDisconnect: () => void;
}

function AgentRow({ agent, naming, onName, onRename, onDisconnect }: AgentRowProps) {
  const spaces = useAppStore((s) => s.spaces);
  const byKey = useRef(false);
  const name = [agent.harnessLabel, agent.label].filter(Boolean).join(' · ');
  const where = agent.spaceIds?.map((id) => spaces.find((space) => space.id === id)?.name ?? 'Deleted space').join(', ') ?? 'Every space';

  return (
    <li className="flex items-center gap-3 py-2.5" data-testid="agent-row">
      <HarnessMark harness={agent.harness ?? 'other'} size="avatar" />
      <div className="flex-1 min-w-0">
        {naming ? (
          <label className="block max-sm:touch-hit-y pointer-coarse:touch-hit-y" onMouseDown={keepFieldFocus}>
            <input
              autoFocus
              defaultValue={agent.label ?? ''}
              maxLength={50}
              aria-label={`Name of ${name}`}
              onFocus={(e) => { byKey.current = false; e.target.select(); }}
              onBlur={(e) => onRename(e.target.value.trim(), byKey.current)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = ''; }
                if (e.key === 'Enter' || e.key === 'Escape') { byKey.current = true; e.currentTarget.blur(); }
              }}
              className={`${TOKEN_FIELD} w-full`}
            />
          </label>
        ) : (
          <p className="text-sm font-medium text-text-primary break-words">{agent.harnessLabel}{agent.label && <span className="text-text-secondary"> · {agent.label}</span>}</p>
        )}
        <p className="text-xs text-text-secondary">{where} · {agent.lastUsedAt ? `Used ${formatRelativeTime(agent.lastUsedAt)}` : 'Not used yet'}</p>
        <Ending agent={agent} />
      </div>
      <MoreMenu
        label={`More for ${name}`}
        items={[
          { id: 'rename', label: 'Rename', icon: 'edit' },
          { id: 'disconnect', label: 'Disconnect', icon: 'link_off', danger: true, separated: true },
        ]}
        onSelect={(id) => (id === 'rename' ? onName() : onDisconnect())}
      />
    </li>
  );
}

/** When an agent stops, once it is near, or that it did. */
function Ending({ agent }: { agent: ApiToken }) {
  const days = agent.expiresAt ? Math.ceil((Date.parse(agent.expiresAt) - Date.now()) / DAY_MS) : Infinity;
  if (days > SOON_DAYS) return null;
  return (
    <p className="text-xs text-warning-on">
      {days > 0 ? `Stops in ${days} ${days === 1 ? 'day' : 'days'}.` : 'Stopped: its time ran out.'}{' '}
      {agent.harness && CONNECTS_BY_LINE.includes(agent.harness) && (
        <button type="button" className={`${TEXT_ACTION} underline underline-offset-2`} onClick={connectOne}>Connect it again</button>
      )}
    </p>
  );
}
