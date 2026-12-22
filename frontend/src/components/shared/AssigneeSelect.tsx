/**
 * Who an issue is assigned to: a person, or a harness such as Codex, so that an agent working
 * from it takes it. A native list, because it works the same with a mouse, a keyboard and a
 * phone, and finds names as you type.
 */

import { useEffect, useState } from 'react';
import { Select, type SelectIcon, type SelectInset } from './Select';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { AGENT_IDS, AGENT_NAMES, agentIsOn, agentOf } from '@/utils/agents';
import { KNOWN_HARNESSES, harnessNamed, loadHarnessList } from '@/utils/harnessList';

interface AssigneeSelectProps {
  id: string;
  value: string;
  onChange: (assigned: string) => void;
  className?: string;
  'aria-label'?: string;
  /** Nobody chosen yet, with this in their place, which is not the same as unassigned. */
  placeholder?: string;
  disabled?: boolean;
  /** The harness that holds the issue for this member: its option reads «Codex · Pam», as in «B · Papel». */
  heldBy?: string;
  /** Its padding and chevron: see Select. Bordered fields use 2. */
  inset?: SelectInset;
  icon?: SelectIcon;
  wrapperClassName?: string;
}

const NOT_CHOSEN = '\u0000';

export function AssigneeSelect({ id, value, onChange, className, 'aria-label': ariaLabel, placeholder, disabled, heldBy, inset = 2, icon, wrapperClassName }: AssigneeSelectProps) {
  const people = useAuthStore((s) => s.people);
  const loadPeople = useAuthStore((s) => s.loadPeople);
  const space = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId));

  const [list, setList] = useState(KNOWN_HARNESSES);

  useEffect(() => { void loadPeople(); }, [loadPeople]);
  useEffect(() => {
    let current = true;
    void loadHarnessList().then((found) => { if (current) setList(found); });
    return () => { current = false; };
  }, []);

  // Agents Prism itself runs, only where this server runs them. Their ids are also those of
  // some harnesses («opencode», «pi»): with the executor off, they name the harness.
  const executorValue = list.executor && !!agentOf(value);
  const executorAgents = list.executor ? AGENT_IDS.filter((agent) => agentIsOn(space, agent) || value === agent) : [];
  // However it was written, an issue for a harness shows as that harness.
  const harness = executorValue ? null : harnessNamed(list, value);
  const shown = harness?.label ?? value;
  // A person cannot be called as a harness: the server would read the name as the harness.
  const active = people.filter((p) => p.active && !harnessNamed(list, p.name));
  // Someone who left, or a name from before accounts: it stays until someone changes it.
  const elsewhere = !!value && !harness && !executorValue && !active.some((p) => p.name === value);

  return (
    <Select id={id} inset={inset} icon={icon} wrapperClassName={wrapperClassName} value={placeholder ? NOT_CHOSEN : shown} onChange={(e) => onChange(e.target.value)} className={className} aria-label={ariaLabel} disabled={disabled}>
      {placeholder && <option value={NOT_CHOSEN} disabled>{placeholder}</option>}
      <option value="">Unassigned</option>
      {elsewhere && <option value={value}>{value} (no account)</option>}
      <optgroup label="People">
        {active.map((p) => <option key={p.id} value={p.name}>{heldBy && p.name === value ? `${heldBy} · ${p.name}` : p.name}</option>)}
      </optgroup>
      <optgroup label="Any agent from">
        {list.harnesses.map((h) => <option key={h.id} value={h.label}>{h.label}</option>)}
      </optgroup>
      {executorAgents.length > 0 && (
        <optgroup label="Run by Prism">
          {executorAgents.map((agent) => (
            <option key={agent} value={agent}>{AGENT_NAMES[agent]}{agentIsOn(space, agent) ? '' : ' (off here)'}</option>
          ))}
        </optgroup>
      )}
    </Select>
  );
}
