/**
 * Asks before closing something with what was written in it and not sent (utils/unsent).
 */

import { useMemo } from 'react';
import { Button } from '@/components/shared/Button';
import { Modal, ModalBody, ModalFooter } from '@/components/shared/Modal';
import { useAppStore } from '@/stores/useAppStore';
import { wouldLoseText } from '@/utils/unsent';

const TITLE_ID = 'discard-title';
const DESCRIPTION_ID = 'discard-description';

const LOST = { title: 'Discard what you wrote?', says: 'It is not saved, and closing now loses it.', stay: 'Keep writing', go: 'Discard' };
const KEPT = { title: 'Leave without sending your notes?', says: 'Nobody has them yet. They stay on this device, and here when you come back.', stay: 'Stay', go: 'Leave' };

export function DiscardDialog() {
  const discard = useAppStore((s) => s.discard);
  const close = () => useAppStore.setState({ discard: null });
  // As it is when it asks.
  const isLost = useMemo(() => discard !== null && wouldLoseText(), [discard]);
  const { title, says, stay, go } = isLost ? LOST : KEPT;
  return (
    <Modal open={discard !== null} onClose={close} labelId={TITLE_ID} descriptionId={DESCRIPTION_ID} role="alertdialog" maxWidth="max-w-sm" instant>
      <ModalBody className="flex flex-col gap-2">
        <h2 id={TITLE_ID} className="text-lg font-semibold text-text-primary">{title}</h2>
        <p id={DESCRIPTION_ID} className="text-sm text-text-secondary">{says}</p>
      </ModalBody>
      <ModalFooter>
        <Button variant="ghost" className="max-sm:touch-hit" onClick={close}>{stay}</Button>
        <Button variant={isLost ? 'danger' : 'primary'} className="max-sm:touch-hit" onClick={() => { close(); discard?.(); }}>{go}</Button>
      </ModalFooter>
    </Modal>
  );
}
