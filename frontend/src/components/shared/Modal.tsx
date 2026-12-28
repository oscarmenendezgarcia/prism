import React, { useEffect, useRef, useState, createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { duration } from '@/utils/motion';
import { useClosesOnBack } from '@/hooks/useClosesOnBack';
import { useVisibleArea } from '@/hooks/useVisibleArea';
import { closeAsking } from '@/utils/unsent';

/** The overlays of the open modals, the one on top last: Escape is for it, and the page stays still until none is left. */
const openModals: HTMLElement[] = [];

const ModalCloseContext = createContext<(() => void) | null>(null);

/** Closes the modal it is in, as its X does. */
export const useModalClose = () => useContext(ModalCloseContext) ?? undefined;

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  labelId?: string;
  /** Of the text a screen reader says after the title, when the dialog opens: what a question is about. */
  descriptionId?: string;
  children: React.ReactNode;
  className?: string;
  role?: 'dialog' | 'alertdialog';
  /** Override enter/exit animation classes on the content box. One that moves needs its fade
   *  under reduced motion in index.css, as animate-scale-in has. */
  enterAnimation?: string;
  exitAnimation?: string;
  /**
   * No animation in or out, and no wait on closing: for what is opened from the keyboard many
   * times a day (⌘K). Animating it would only make it feel slow.
   */
  instant?: boolean;
  /**
   * Near the top and never taller than what the phone's keyboard leaves in sight, for what is
   * typed in while its content changes below (⌘K): the field stays where it is.
   */
  atTop?: boolean;
  /** Takes the whole of a phone, down to where its keyboard starts. */
  fullOnPhone?: boolean;
  /**
   * Tailwind max-width class applied to the content box.
   * Defaults to 'max-w-lg'. Pass '' (empty string) to remove the constraint
   * and let className control the width entirely (e.g. for MarkdownModal 85vw).
   */
  maxWidth?: string;
}

/** 12px from the edge on a phone, with as much below; an eighth of the window where there is a mouse. */
const AT_TOP =
  'relative top-in-sight mt-3 max-h-[calc(var(--visible-height,100%)-1.5rem)] ' +
  'sm:pointer-fine:mt-[12.5dvh] sm:pointer-fine:max-h-[75dvh]';

const FULL_ON_PHONE =
  'max-sm:self-start max-sm:relative max-sm:top-in-sight max-sm:h-[var(--visible-height,100%)] ' +
  'max-sm:mx-0 max-sm:max-w-none max-sm:rounded-none max-sm:shadow-none';

export function Modal({
  open,
  onClose,
  title,
  labelId,
  descriptionId,
  children,
  className = '',
  role = 'dialog',
  enterAnimation = 'animate-scale-in',
  exitAnimation = 'animate-modal-out',
  maxWidth = 'max-w-lg',
  instant = false,
  atTop = false,
  fullOnPhone = false,
}: ModalProps) {
  // As long as the exit animation (--animate-modal-out); nothing to wait for without one.
  const exitMs = instant ? 0 : duration('--duration-exit');
  const overlayRef = useRef<HTMLDivElement>(null);
  /** What had the keyboard, and what it is in, which takes it if that goes away meanwhile. */
  const previousFocusRef = useRef<Array<HTMLElement | null>>([]);
  const [isClosing, setIsClosing] = useState(false);
  const [isVisible, setIsVisible] = useState(open);

  useEffect(() => {
    if (open) {
      setIsVisible(true);
      setIsClosing(false);
    } else {
      setIsClosing(true);
      const timer = setTimeout(() => {
        setIsClosing(false);
        setIsVisible(false);
      }, exitMs);
      return () => clearTimeout(timer);
    }
  }, [open, exitMs]);

  useVisibleArea(overlayRef, open && (atTop || fullOnPhone));
  useClosesOnBack(open, onClose, overlayRef);

  // Prevent background scroll while modal is open.
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!open || !overlay) return undefined;
    openModals.push(overlay);
    document.body.style.overflow = 'hidden';
    return () => {
      openModals.splice(openModals.indexOf(overlay), 1);
      if (openModals.length === 0) document.body.style.overflow = '';
    };
  }, [open]);

  // Save + restore focus.
  useEffect(() => {
    if (open) {
      const active = document.activeElement as HTMLElement | null;
      previousFocusRef.current = [active, active?.closest<HTMLElement>('[tabindex="-1"]') ?? null];
    } else {
      previousFocusRef.current.find((el) => el?.isConnected)?.focus({ preventScroll: true }); // A column is taller than the board.
      previousFocusRef.current = [];
    }
  }, [open]);

  // Escape key.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      // Not of a field that has its own use for it.
      if (e.key !== 'Escape' || (e.target as HTMLElement).closest?.('[data-escape-local]')) return;
      if (openModals.at(-1) === overlayRef.current) handleClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus trap.
  useEffect(() => {
    if (!open || !overlayRef.current) return;
    const focusable = overlayRef.current.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    if (focusable.length > 0) focusable[0].focus();

    const handleTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !overlayRef.current) return;
      const list = Array.from(overlayRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ));
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last.focus(); }
      } else {
        if (document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', handleTab);
    return () => document.removeEventListener('keydown', handleTab);
  }, [open]);

  const handleClose = () => closeAsking(overlayRef.current, close);

  function close() {
    if (instant) {
      setIsVisible(false);
      onClose();
      return;
    }
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      setIsVisible(false);
      onClose();
    }, exitMs);
  }

  const backdropMotion = instant ? '' : isClosing ? 'animate-backdrop-out' : 'animate-backdrop-in';
  const boxMotion = instant ? '' : isClosing ? exitAnimation : enterAnimation;

  // Instant: gone in the same commit as open turns false, not a frame later.
  if (instant ? !open : !isVisible && !open) return null;

  return createPortal(
    <ModalCloseContext.Provider value={handleClose}>
      <div
        ref={overlayRef}
        className={`fixed inset-0 z-[150] flex ${atTop ? 'items-start' : 'items-center'} justify-center bg-scrim ${backdropMotion}`}
        role={role}
        aria-modal="true"
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        aria-hidden={!open}
        onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
      >
        <div
          className={`bg-surface rounded-modal shadow-modal w-full min-w-0 ${maxWidth} mx-4 flex flex-col ${atTop ? AT_TOP : ''} ${fullOnPhone ? FULL_ON_PHONE : ''} ${boxMotion} ${className}`}
          onClick={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      </div>
    </ModalCloseContext.Provider>,
    document.body
  );
}

export function ModalHeader({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  const animatedClose = useContext(ModalCloseContext);
  const handleClose = animatedClose ?? onClose;
  return (
    <div className="flex items-center justify-between px-6 py-4 border-b border-border-subtle">
      <div className="flex-1">{children}</div>
      {handleClose && (
        // Inside a form, a button without a type is the one Enter presses.
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close modal"
          className="ml-3 w-9 h-9 flex items-center justify-center rounded-full text-text-secondary hover:bg-surface-variant hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary press"
        >
          <span className="material-symbols-outlined text-[18px] leading-none select-none">close</span>
        </button>
      )}
    </div>
  );
}

export function ModalTitle({ id, children, className = '' }: { id?: string; children: React.ReactNode; className?: string }) {
  return (
    <h2 id={id} className={`text-base font-semibold text-text-primary tracking-tight${className ? ` ${className}` : ''}`}>
      {children}
    </h2>
  );
}

export function ModalBody({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  // The 9rem are the header and the footer: the whole dialog takes nine tenths of the window.
  return <div className={`px-6 py-4 overflow-y-auto max-h-[calc(90dvh-9rem)] ${className}`}>{children}</div>;
}

export function ModalFooter({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-border-subtle">
      {children}
    </div>
  );
}
