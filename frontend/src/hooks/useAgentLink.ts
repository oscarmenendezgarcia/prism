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
import { toastError } from '@/utils/toastError';

/** After this, whoever waits is told what may be missing. */
const SLOW_MS = 60_000;
/** Used, and no agent after this: its command could not finish, or it was not theirs. It tries for half a minute. */
const TO_FINISH_MS = 45_000;

const DEFAULT_REACH: AgentReach = { spaceIds: null, days: 90 };

export function useAgentLink(on: boolean) {
  const [link, setLink] = useState<{ id: string; code: string } | null>(null);
  const [reach, setReach] = useState(DEFAULT_REACH);
  const [agents, setAgents] = useState<ConnectedAgent[]>([]);
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const wanted = useRef(DEFAULT_REACH);
  /** One change after another, or the server could keep one that is not the last. */
  const changes = useRef<Promise<unknown>>(Promise.resolve());

  const make = useCallback(async () => {
    const made = await api.createAgentLink(wanted.current).catch(() => null);
    setLink(made);
    setAgents([]);
    setFailed(!made);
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
    let usedAt = 0;
    let seen = false;
    const ask = async () => {
      // One that fails says nothing: the next poll asks again.
      const status = await api.getAgentLink(link.id).catch(() => null);
      if (!live || !status) return;
      if (status.agents.some((agent) => agent.ready)) {
        seen = true;
        setAgents(status.agents);
      } else if (status.used) {
        usedAt ||= Date.now();
        if (seen || Date.now() - usedAt < TO_FINISH_MS) return;
        // Whoever has its keys must not use them later, unseen.
        if (!await api.deleteAgentLink(link.id).catch(() => null)) return;
        useAppStore.getState().showToast('That line was used, but its agent did not connect. Here is a new one', 'error');
        void make();
      } else if (status.expired) {
        useAppStore.getState().showToast('That line expired. Here is a new one', 'success');
        void make();
      }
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
      toastError(err);
    });
  };

  /** Undo it: the agents it connected, and any other that got a key. */
  const disconnect = async () => {
    if (link) await api.deleteAgentLink(link.id);
    await make();
  };

  return { link, failed, retry: make, reach, change, agents, slow, disconnect };
}
