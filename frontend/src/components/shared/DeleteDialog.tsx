/**
 * Asks before deleting something for good: what it is, what goes with it, Cancel and Delete. Or,
 * when it cannot be deleted, says why not, with only a way out.
 */

import React, { useEffect, useId, useRef } from 'react';
import { Button } from '@/components/shared/Button';
import { Modal, ModalBody } from '@/components/shared/Modal';

interface DeleteDialogProps {
  open: boolean;
  onClose: () => void;
  /** The name of what is deleted, in a question; or that it cannot be. */
  title: string;
  description: string;
  /** What someone may not expect to go with it. */
  note?: string | null;
  /** Null when it cannot be deleted. */
  onDelete: (() => void) | null;
  /** It is not known yet what goes with it. */
  waits?: boolean;
  deleting?: boolean;
  children?: React.ReactNode;
}

// Not disabled while it deletes: the one that was pressed would throw the keyboard out of the dialog.
const ACTION = 'max-sm:touch-hit aria-disabled:opacity-50 aria-disabled:cursor-wait';

export function DeleteDialog({ open, onClose, title, description, note, onDelete, waits = false, deleting = false, children }: DeleteDialogProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const wayOut = useRef<HTMLButtonElement>(null);
  const cannot = onDelete === null;

  // Refused, Delete goes away with the keyboard in it.
  useEffect(() => {
    if (open && cannot && document.activeElement === document.body) wayOut.current?.focus();
  }, [open, cannot]);

  return (
    <Modal open={open} onClose={onClose} labelId={titleId} descriptionId={descriptionId} role="alertdialog">
      <ModalBody className="flex flex-col items-center text-center gap-4 pt-8">
        <span className={`material-symbols-outlined text-5xl ${onDelete ? 'text-error icon-filled' : 'text-text-tertiary'}`} aria-hidden="true">
          {onDelete ? 'delete_forever' : 'block'}
        </span>
        <h2 id={titleId} className="max-w-full text-lg font-semibold text-text-primary wrap-anywhere">{title}</h2>
        {/* Live: what goes with it may be known after the dialog opens, and change while it is open. */}
        <div id={descriptionId} aria-live="polite" className="w-full flex flex-col gap-4">
          <p className="text-sm text-text-secondary">{description}</p>
          {note && (
            <div className="flex items-center gap-2 text-sm text-info bg-info-container px-4 py-2 rounded-md w-full justify-center">
              <span className="material-symbols-outlined text-base leading-none" aria-hidden="true">info</span>
              <span className="min-w-0 wrap-anywhere">{note}</span>
            </div>
          )}
        </div>
        {children}
      </ModalBody>
      {/* Under what scrolls, so that they are in sight however much there is to say. */}
      <div className={`flex items-center justify-center gap-3 px-6 ${children ? 'pt-4 pb-6 border-t border-border-subtle' : 'pt-2 pb-8'}`}>
        <Button ref={wayOut} variant={onDelete ? 'ghost' : 'secondary'} className={ACTION} onClick={() => { if (!deleting) onClose(); }} aria-disabled={deleting || undefined}>
          {onDelete ? 'Cancel' : 'Close'}
        </Button>
        {onDelete && (
          <Button variant="danger" className={ACTION} onClick={() => { if (!deleting && !waits) onDelete(); }} aria-disabled={deleting || waits || undefined}>
            {deleting ? 'Deleting…' : 'Delete'}
          </Button>
        )}
      </div>
    </Modal>
  );
}
