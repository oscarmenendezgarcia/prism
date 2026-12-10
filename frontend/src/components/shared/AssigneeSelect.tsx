/**
 * Who an issue is assigned to: a person, or a harness such as Codex, so that an agent working
 * from it takes it. A native list, because it works the same with a mouse, a keyboard and a
 * phone, and finds names as you type.
 */

import { useEffect, useState } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { AGENT_IDS, AGENT_NAMES, agentIsOn, agentOf } from '@/utils/agents';
import { HARNESS_NAMES } from '@/utils/workers';
import * as api from '@/api/client';

/** Until the list of this server arrives: the ones every server knows. */
const KNOWN_HARNESSES = Object.entries(HARNESS_NAMES).filter(([id]) => id !== 'other').map(([, label]) => label);

let harnessesOfServer: Promise<string[]> | null = null;

/** For tests: ask the server again. */
export const forgetHarnesses = () => { harnessesOfServer = null; };

/** The harnesses of this server by name, «Other» aside: it names nobody to take an issue. Asked once. */
function loadHarnesses(): Promise<string[]> {
  harnessesOfServer ??= Promise.resolve().then(() => api.getWorkerHarnesses())
    .then((found) => found.filter((h) => h.id !== 'other').map((h) => h.label))
    .catch(() => { harnessesOfServer = null; return KNOWN_HARNESSES; });
  return harnessesOfServer;
}

interface AssigneeSelectProps {
  id: string;
  value: string;
  onChange: (assigned: string) => void;
  className?: string;
  'aria-label'?: string;
  /** Nobody chosen yet, with this in their place, which is not the same as unassigned. */
  placeholder?: string;
  disabled?: boolean;
}

const NOT_CHOSEN = '\u0000';

export function AssigneeSelect({ id, value, onChange, className, 'aria-label': ariaLabel, placeholder, disabled }: AssigneeSelectProps) {
  const people = useAuthStore((s) => s.people);
  const loadPeople = useAuthStore((s) => s.loadPeople);
  const space = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId));

  const [harnesses, setHarnesses] = useState<string[]>(KNOWN_HARNESSES);

  useEffect(() => { void loadPeople(); }, [loadPeople]);
  useEffect(() => {
    let current = true;
    void loadHarnesses().then((found) => { if (current) setHarnesses(found); });
    return () => { current = false; };
  }, []);

  const active = people.filter((p) => p.active);
  // Agents Prism itself runs: only where this server runs them, or while one is the assignee.
  const executorAgents = AGENT_IDS.filter((agent) => agentIsOn(space, agent) || value === agent);
  // Someone who left, or a name from before accounts: it stays until someone changes it.
  const elsewhere = !!value && !agentOf(value) && !harnesses.includes(value) && !active.some((p) => p.name === value);

  return (
    <select id={id} value={placeholder ? NOT_CHOSEN : value} onChange={(e) => onChange(e.target.value)} className={className} aria-label={ariaLabel} disabled={disabled}>
      {placeholder && <option value={NOT_CHOSEN} disabled>{placeholder}</option>}
      <option value="">Unassigned</option>
      {elsewhere && <option value={value}>{value} (no account)</option>}
      <optgroup label="People">
        {active.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
      </optgroup>
      <optgroup label="Any agent from">
        {harnesses.map((name) => <option key={name} value={name}>{name}</option>)}
      </optgroup>
      {executorAgents.length > 0 && (
        <optgroup label="Run by Prism">
          {executorAgents.map((agent) => (
            <option key={agent} value={agent}>{AGENT_NAMES[agent]}{agentIsOn(space, agent) ? '' : ' (off here)'}</option>
          ))}
        </optgroup>
      )}
    </select>
  );
}
