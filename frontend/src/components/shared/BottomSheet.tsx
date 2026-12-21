/**
 * A sheet that rises from the bottom of a phone's screen, over whatever opened it: a dialog that
 * keeps the keyboard inside, closes on Escape or on the backdrop, and gives focus back on closing.
 */

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '@/hooks/useFocusTrap';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  /** What a screen reader calls it. */
  label: string;
  children: React.ReactNode;
}

export function BottomSheet({ open, onClose, label, children }: BottomSheetProps) {
  const sheet = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useFocusTrap(sheet, open);

  useEffect(() => {
    if (!open) return undefined;
    opener.current = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => sheet.current?.focus());
    // Before anything else hears it: Escape closes the sheet, not the page under it.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close.current();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      if (opener.current?.isConnected) opener.current.focus();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[120] flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/50 animate-backdrop-in" aria-hidden="true" onClick={onClose} data-testid="sheet-backdrop" />
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="relative max-h-[85vh] flex flex-col bg-surface-elevated rounded-t-modal border-t border-border shadow-modal outline-none animate-fade-in-up"
      >
        <span className="mx-auto mt-2 mb-1 w-9 h-1 rounded-full bg-border flex-shrink-0" aria-hidden="true" />
        <div className="min-h-0 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
