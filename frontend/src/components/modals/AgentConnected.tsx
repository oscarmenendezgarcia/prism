/** An agent has just connected: which, where, and what to do now. Then, the issue it takes. */

import { useEffect, useRef } from 'react';
import * as api from '@/api/client';
import { TEXT_ACTION } from '@/components/shared/actionList';
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import { HarnessMark } from '@/components/shared/WorkerChip';
import type { ConnectedAgent, WorkerHarnessId } from '@/types';
import { toastError } from '@/utils/toastError';
import { CopyLine } from './CopyLine';

/** It only looks: a new agent does not begin with work that nobody chose. */
const FIRST_JOB = 'Look at Prism and tell me which issue you would take first.';
/** They see what is set up in a folder once their person trusts it. */
const ASK_FOR_TRUST: WorkerHarnessId[] = ['codex', 'pi'];
const NOT_PER_FOLDER: WorkerHarnessId[] = ['hermes'];

interface AgentConnectedProps {
  agents: ConnectedAgent[];
  onDisconnect: () => Promise<void>;
  onClose: () => void;
}

export function AgentConnected({ agents, onDisconnect, onClose }: AgentConnectedProps) {
  const { showToast, setActiveSpace, loadBoard, openDetailPanel } = useAppStore.getState();
  const boxRef = useRef<HTMLDivElement>(null);
  const issue = agents.find((agent) => agent.issue)?.issue;
  const folder = agents.find((agent) => !NOT_PER_FOLDER.includes(agent.harness))?.folder;
  const them = agents.length > 1 ? 'them' : 'it';

  // The words to copy go once it takes an issue, and with them the focus, if it was there.
  useEffect(() => { if (issue && document.activeElement === document.body) boxRef.current?.focus({ preventScroll: true }); }, [issue]);

  const attempt = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (err) {
      toastError(err);
    }
  };
  const disconnect = () => attempt(async () => {
    await onDisconnect();
    showToast('Disconnected. Here is a new line', 'success');
  });
  const see = (key: string) => attempt(async () => {
    const task = await api.getIssue(key);
    onClose();
    setActiveSpace(task.spaceId);
    await loadBoard();
    openDetailPanel(task);
  });

  return (
    <div ref={boxRef} tabIndex={-1} className="flex flex-col gap-5 animate-fade-in-up outline-hidden" data-testid="agent-connected">
      <div className="flex flex-col gap-3">
        {agents.map((agent) => (
          <div key={agent.id} className="flex items-center gap-3 min-w-0">
            <HarnessMark harness={agent.harness} size="avatar" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-text-primary break-words">{agent.harnessLabel}<span className="text-text-secondary"> · {agent.folder}</span></p>
              <p className="text-xs text-text-secondary truncate">On {agent.computer}</p>
            </div>
            {agent.ready
              ? <span className="material-symbols-outlined text-xl leading-none text-success" aria-hidden="true">check_circle</span>
              : <span className="text-xs text-warning-on flex-shrink-0">Not finished</span>}
          </div>
        ))}
        <p className="text-xs text-text-secondary">
          Not yours?{' '}
          <button type="button" className={`${TEXT_ACTION} text-error underline underline-offset-2`} onClick={() => void disconnect()}>Disconnect {them}</button>
        </p>
      </div>
      {!issue && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-text-primary">
            <strong className="font-semibold">Close your agent and open it again</strong>{folder && ` in ${folder}`}, so that it sees Prism.
            {agents.some((agent) => ASK_FOR_TRUST.includes(agent.harness)) && ' If it asks whether you trust the folder, say yes.'} Then ask it:
          </p>
          <CopyLine label="Copy what to ask" text={FIRST_JOB} />
        </div>
      )}
      <div className="border-t border-border-subtle pt-4 flex items-center justify-between gap-3">
        <p role="status" className="text-sm text-text-secondary min-w-0">
          {issue && <>It took <span className="font-medium text-text-primary">{issue.key} {issue.title}</span></>}
        </p>
        {issue
          ? <Button onClick={() => void see(issue.key)} className="flex-shrink-0 max-sm:touch-hit pointer-coarse:touch-hit">See it</Button>
          : <Button variant="secondary" onClick={onClose} className="flex-shrink-0 max-sm:touch-hit pointer-coarse:touch-hit">Done</Button>}
      </div>
    </div>
  );
}
