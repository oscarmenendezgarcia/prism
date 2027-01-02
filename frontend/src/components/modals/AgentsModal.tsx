/** Agents & API, of the account menu: the tokens of whoever is signed in, and of their agents. */

import { useId } from 'react';
import { Modal, ModalBody, ModalHeader, ModalTitle } from '@/components/shared/Modal';
import { ApiTokens } from './ApiTokens';

export function AgentsModal({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  return (
    <Modal open onClose={onClose} labelId={titleId} maxWidth="max-w-2xl">
      <ModalHeader>
        <ModalTitle id={titleId}>Agents &amp; API</ModalTitle>
      </ModalHeader>
      <ModalBody className="flex flex-col gap-8">
        <ApiTokens />
      </ModalBody>
    </Modal>
  );
}
