/**
 * Agents & API, of the account menu: your agents, and how one is connected. Each step takes the
 * place of the one before in the same dialog.
 */

import { useEffect, useId, useRef } from 'react';
import { Button } from '@/components/shared/Button';
import { Modal, ModalBody, ModalHeader, ModalTitle } from '@/components/shared/Modal';
import { useAgentLink } from '@/hooks/useAgentLink';
import { AgentConnected } from './AgentConnected';
import { AgentList } from './AgentList';
import { ConnectAgent } from './ConnectAgent';

interface AgentsModalProps {
  /** An agent is being connected; if not, the list. */
  connecting: boolean;
  onClose: () => void;
}

export function AgentsModal({ connecting, onClose }: AgentsModalProps) {
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const { agents, link, failed, retry, reach, change, slow, disconnect } = useAgentLink(connecting);
  const ready = agents.filter((agent) => agent.ready);
  const step = !connecting ? 'list' : ready.length > 0 ? 'connected' : 'connect';
  const title = {
    list: 'Agents & API',
    connect: 'Connect an agent',
    connected: ready.length > 1 ? 'Your agents are connected' : `${ready[0]?.harnessLabel} is connected`,
  }[step];

  // What had the focus goes with its step. The box has the name of the title, which says what happened.
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    boxRef.current?.focus({ preventScroll: true });
    boxRef.current?.scrollIntoView({ block: 'start' });
  }, [step]);

  return (
    <Modal open onClose={onClose} labelId={titleId} maxWidth="max-w-xl">
      <ModalHeader>
        <ModalTitle id={titleId}>{title}</ModalTitle>
      </ModalHeader>
      <ModalBody className="pb-6">
        <div ref={boxRef} tabIndex={-1} role="group" aria-labelledby={titleId} className="flex flex-col gap-5 scroll-mt-5 outline-hidden">
          {step === 'list' && <AgentList />}
          {step === 'connect' && link && <ConnectAgent code={link.code} reach={reach} onReach={change} slow={slow} />}
          {step === 'connect' && !link && !failed && <p role="status" className="text-sm text-text-secondary">Making your line…</p>}
          {step === 'connect' && failed && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-text-primary">Prism could not make the line.</p>
              <Button onClick={() => void retry()} className="max-sm:touch-hit pointer-coarse:touch-hit">Try again</Button>
            </div>
          )}
          {step === 'connected' && <AgentConnected agents={agents} onDisconnect={disconnect} onClose={onClose} />}
        </div>
      </ModalBody>
    </Modal>
  );
}
