/**
 * The link that connects an agent, while its line is on screen: made when it is shown, asked about on
 * every poll of the board, and made again once it cannot be used any more.
 *
 * @param on - Whether an agent is being connected.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { onPoll } from '@/hooks/usePolling';
import { useAppStore } from '@/stores/useAppStore';
import type { AgentReach, ConnectedAgent } from '@/types';

/** After this, whoever waits is told what may be missing. */
const SLOW_MS = 60_000;
/** Used, and no agent in so many polls: the command could not finish, and asks for another link. */
const POLLS_TO_FINISH = 5;

const DEFAULT_REACH: AgentReach = { spaceIds: null, days: 90 };

const fail = (err: unknown) => useAppStore.getState().showToast(err instanceof Error ? err.message : 'That did not work.', 'error');

export function useAgentLink(on: boolean) {
  const [link, setLink] = useState<{ id: string; code: string } | null>(null);
  const [reach, setReach] = useState(DEFAULT_REACH);
  const [agents, setAgents] = useState<ConnectedAgent[]>([]);
  const [slow, setSlow] = useState(false);
  const wanted = useRef(DEFAULT_REACH);
  /** One change after another, or the server could keep one that is not the last. */
  const changes = useRef<Promise<unknown>>(Promise.resolve());

  const make = useCallback(async () => {
    setAgents([]);
    try {
      setLink(await api.createAgentLink(wanted.current));
    } catch (err) {
      fail(err);
    }
  }, []);
  useEffect(() => { if (on) void make(); }, [on, make]);

  useEffect(() => {
    setSlow(false);
    if (!link) return undefined;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [link]);

  useEffect(() => {
    if (!link) return undefined;
    let live = true;
    let usedPolls = 0;
    const ask = async () => {
      // One that fails says nothing: the next poll asks again.
      const status = await api.getAgentLink(link.id).catch(() => null);
      if (!live || !status) return;
      if (status.agents.length > 0) setAgents(status.agents);
      else if (status.used ? ++usedPolls >= POLLS_TO_FINISH : Date.parse(status.expiresAt) <= Date.now()) { live = false; void make(); }
    };
    const stop = onPoll(() => void ask());
    return () => { live = false; stop(); };
  }, [link, make]);

  const change = (next: AgentReach) => {
    const before = wanted.current;
    wanted.current = next;
    setReach(next);
    if (!link) return;
    changes.current = changes.current.then(() => api.changeAgentLink(link.id, next)).catch((err: unknown) => {
      if (wanted.current === next) { wanted.current = before; setReach(before); }
      fail(err);
    });
  };

  return { link, reach, change, agents, slow, restart: make };
}
