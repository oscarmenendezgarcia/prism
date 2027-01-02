/**
 * Agents & API, of the account menu: your agents, and how one is connected. Each step takes the
 * place of the one before in the same dialog.
 */

import { useEffect, useId, useRef } from 'react';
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
  const { agents, link, reach, change, slow, restart } = useAgentLink(connecting);
  const step = !connecting ? 'list' : agents.length > 0 ? 'connected' : 'connect';
  const title = {
    list: 'Agents & API',
    connect: 'Connect an agent',
    connected: agents.length > 1 ? 'Your agents are connected' : `${agents[0]?.harnessLabel} is connected`,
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
          {step === 'connected' && <AgentConnected agents={agents} onDisconnected={restart} onClose={onClose} />}
        </div>
      </ModalBody>
    </Modal>
  );
}
