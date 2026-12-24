/**
 * When the browser does not let a Copy button copy (copyText): it says so, and shows the text already
 * selected. It opens on top of whatever had the button, and Escape closes only this.
 */

import { Button } from '@/components/shared/Button';
import { Modal, ModalBody, ModalFooter, ModalTitle } from '@/components/shared/Modal';
import { useAppStore } from '@/stores/useAppStore';

const TITLE_ID = 'manual-copy-title';
const HINT_ID = 'manual-copy-hint';

export function ManualCopyModal() {
  const text = useAppStore((s) => s.manualCopy);
  const close = () => useAppStore.getState().setManualCopy(null);

  return (
    <Modal open={text !== null} onClose={close} labelId={TITLE_ID} instant>
      <div onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
        <ModalBody className="flex flex-col gap-2">
          <ModalTitle id={TITLE_ID}>Your browser did not copy it</ModalTitle>
          <p id={HINT_ID} className="text-sm text-text-secondary">Here it is, selected, to copy by hand.</p>
          {/* The first control: the dialog gives it the focus, which selects it. */}
          <textarea
            readOnly
            rows={4}
            value={text ?? ''}
            aria-label="Text to copy"
            aria-describedby={HINT_ID}
            onFocus={(e) => e.target.select()}
            className="w-full resize-none break-all rounded-lg border border-border bg-surface px-2 py-1.5 font-mono text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
        </ModalBody>
        <ModalFooter>
          <Button variant="secondary" onClick={close}>Close</Button>
        </ModalFooter>
      </div>
    </Modal>
  );
}
