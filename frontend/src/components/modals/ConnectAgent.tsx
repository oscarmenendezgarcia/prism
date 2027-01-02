/**
 * Connecting an agent: a line to paste into it, or into a terminal in its folder. What it will be able
 * to do is said in a sentence, and changed only by who wants to.
 */

import { useId, useState } from 'react';
import { TEXT_ACTION } from '@/components/shared/actionList';
import { Select } from '@/components/shared/Select';
import { useAppStore } from '@/stores/useAppStore';
import type { AgentReach } from '@/types';
import { CopyLine } from './CopyLine';
import { AGENT_DAYS } from './TokenSecret';

interface ReachProps {
  reach: AgentReach;
  onReach: (reach: AgentReach) => void;
}

interface ConnectAgentProps extends ReachProps {
  code: string;
  /** Nothing came for a while. */
  slow: boolean;
}

export function ConnectAgent({ code, reach, onReach, slow }: ConnectAgentProps) {
  // After the #, the code stays out of what any server or proxy writes down. The quotes are for the terminal.
  const line = `npx -y prism-kanban@latest connect "${window.location.origin}/c#${code}"`;
  return (
    <>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-text-primary">Paste this into your agent, or into a terminal in its folder.</p>
        <CopyLine command label="Copy the command" text={line} />
        <p className="text-xs text-text-secondary">It adds Prism to that agent. The line works once, in the next 30 minutes: keep it to yourself.</p>
      </div>
      <Reach reach={reach} onReach={onReach} />
      <div className="border-t border-border-subtle pt-4 flex flex-col gap-1" role="status">
        <p className="flex items-center gap-2.5 text-sm font-medium text-text-primary">
          <span className="w-2 h-2 rounded-full bg-success-dot animate-run-pulse flex-shrink-0" aria-hidden="true" />
          Waiting for your agent…
        </p>
        {slow && (
          <p className="text-xs text-text-secondary pl-[18px] animate-fade-in-up">
            Nothing yet? That computer needs{' '}
            <a href="https://nodejs.org/en/download" target="_blank" rel="noreferrer" className="max-sm:touch-hit pointer-coarse:touch-hit underline underline-offset-2 text-text-primary">Node.js 22 or newer</a>
            , and has to be able to open {window.location.host}.
          </p>
        )}
      </div>
    </>
  );
}

function Reach({ reach: { spaceIds, days }, onReach }: ReachProps) {
  const spaces = useAppStore((s) => s.spaces);
  const [open, setOpen] = useState(false);
  const choicesId = useId();
  const chosen = spaceIds ?? spaces.map((space) => space.id);
  const where = !spaceIds ? 'every space'
    : spaceIds.length === 1 ? spaces.find((space) => space.id === spaceIds[0])?.name ?? 'one space'
    : `${spaceIds.length} spaces`;

  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((one) => one !== id) : [...chosen, id];
    // All of them is every space, also those to come.
    onReach({ days, spaceIds: next.length === spaces.length ? null : next });
  };

  return (
    <div>
      <p className="text-sm text-text-secondary">
        It will work in your name, in {where}, for {AGENT_DAYS.find((option) => option.days === days)?.label}.{' '}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={choicesId}
          className={`${TEXT_ACTION} text-text-primary underline underline-offset-2`}
          onClick={() => setOpen(!open)}
        >
          Change
        </button>
      </p>
      {open && (
        <div id={choicesId} className="mt-3 flex flex-col gap-3">
          <fieldset className="min-w-0">
            <legend className="text-xs font-medium text-text-secondary mb-1">Spaces</legend>
            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-x-4">
              {spaces.map((space) => (
                <label key={space.id} className="flex items-center gap-2 min-h-8 pointer-coarse:min-h-touch text-sm text-text-primary cursor-pointer min-w-0">
                  <input type="checkbox" checked={chosen.includes(space.id)} disabled={chosen.length === 1 && chosen[0] === space.id} onChange={() => toggle(space.id)} className="accent-primary flex-shrink-0" />
                  <span className="truncate">{space.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm text-text-primary">
            Stops after
            <Select
              inset={3}
              value={days}
              onChange={(e) => onReach({ spaceIds, days: Number(e.target.value) as AgentReach['days'] })}
              className="h-8 pointer-coarse:touch-pad-8 px-3 rounded-full text-sm bg-surface-variant border border-transparent focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            >
              {AGENT_DAYS.map((option) => <option key={option.days} value={option.days}>{option.label}</option>)}
            </Select>
          </label>
        </div>
      )}
    </div>
  );
}
