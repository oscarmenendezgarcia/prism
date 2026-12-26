/**
 * Asks before closing something with what was written in it and not sent (utils/unsent).
 */

import { Button } from '@/components/shared/Button';
import { Modal, ModalBody, ModalFooter } from '@/components/shared/Modal';
import { useAppStore } from '@/stores/useAppStore';

const TITLE_ID = 'discard-title';
const DESCRIPTION_ID = 'discard-description';

export function DiscardDialog() {
  const discard = useAppStore((s) => s.discard);
  const close = () => useAppStore.setState({ discard: null });
  return (
    <Modal open={discard !== null} onClose={close} labelId={TITLE_ID} descriptionId={DESCRIPTION_ID} role="alertdialog" maxWidth="max-w-sm" instant>
      <ModalBody className="flex flex-col gap-2">
        <h2 id={TITLE_ID} className="text-lg font-semibold text-text-primary">Discard what you wrote?</h2>
        <p id={DESCRIPTION_ID} className="text-sm text-text-secondary">It is not saved, and closing this loses it.</p>
      </ModalBody>
      <ModalFooter>
        <Button variant="ghost" className="max-sm:touch-hit" onClick={close}>Keep writing</Button>
        <Button variant="danger" className="max-sm:touch-hit" onClick={() => { close(); discard?.(); }}>Discard</Button>
      </ModalFooter>
    </Modal>
  );
}
