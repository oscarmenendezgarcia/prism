import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState, createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
const ModalCloseContext = createContext(null);
export function Modal({ open, onClose, title, labelId, children, className = '', role = 'dialog', enterAnimation = 'animate-scale-in', exitAnimation = 'animate-modal-out', maxWidth = 'max-w-lg', }) {
    const overlayRef = useRef(null);
    const previousFocusRef = useRef(null);
    const [isClosing, setIsClosing] = useState(false);
    const [isVisible, setIsVisible] = useState(open);
    useEffect(() => {
        if (open) {
            setIsVisible(true);
            setIsClosing(false);
        }
        else {
            setIsClosing(true);
            const timer = setTimeout(() => {
                setIsClosing(false);
                setIsVisible(false);
            }, 120);
            return () => clearTimeout(timer);
        }
    }, [open]);
    // Prevent background scroll while modal is open.
    useEffect(() => {
        if (open)
            document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = ''; };
    }, [open]);
    // Save + restore focus.
    useEffect(() => {
        if (open) {
            previousFocusRef.current = document.activeElement;
        }
        else if (previousFocusRef.current) {
            previousFocusRef.current.focus();
            previousFocusRef.current = null;
        }
    }, [open]);
    // Escape key.
    useEffect(() => {
        if (!open)
            return;
        const handler = (e) => { if (e.key === 'Escape')
            handleClose(); };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    // Focus trap.
    useEffect(() => {
        if (!open || !overlayRef.current)
            return;
        const focusable = overlayRef.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (focusable.length > 0)
            focusable[0].focus();
        const handleTab = (e) => {
            if (e.key !== 'Tab' || !overlayRef.current)
                return;
            const list = Array.from(overlayRef.current.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'));
            if (list.length === 0)
                return;
            const first = list[0];
            const last = list[list.length - 1];
            if (e.shiftKey) {
                if (document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                }
            }
            else {
                if (document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };
        document.addEventListener('keydown', handleTab);
        return () => document.removeEventListener('keydown', handleTab);
    }, [open]);
    function handleClose() {
        setIsClosing(true);
        setTimeout(() => {
            setIsClosing(false);
            setIsVisible(false);
            onClose();
        }, 120);
    }
    if (!isVisible && !open)
        return null;
    return createPortal(_jsx(ModalCloseContext.Provider, { value: handleClose, children: _jsx("div", { ref: overlayRef, className: `fixed inset-0 z-[150] flex items-center justify-center bg-black/30 dark:bg-black/60 ${isClosing ? 'animate-backdrop-out' : 'animate-backdrop-in'}`, role: role, "aria-modal": "true", "aria-labelledby": labelId, "aria-hidden": !open, onClick: (e) => { if (e.target === e.currentTarget)
                handleClose(); }, children: _jsx("div", { className: `bg-surface dark:bg-surface-elevated border border-border dark:border-transparent rounded-modal shadow-modal w-full ${maxWidth} mx-4 flex flex-col ${isClosing ? exitAnimation : enterAnimation} ${className}`, onClick: (e) => e.stopPropagation(), children: children }) }) }), document.body);
}
export function ModalHeader({ children, onClose }) {
    const animatedClose = useContext(ModalCloseContext);
    const handleClose = animatedClose ?? onClose;
    return (_jsxs("div", { className: "flex items-center justify-between px-6 py-4 border-b border-border", children: [_jsx("div", { className: "flex-1", children: children }), handleClose && (_jsx("button", { onClick: handleClose, "aria-label": "Close modal", className: "ml-3 w-8 h-8 flex items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant hover:text-text-primary transition-ui duration-fast ease-default", children: _jsx("span", { className: "material-symbols-outlined text-[18px] leading-none select-none", children: "close" }) }))] }));
}
export function ModalTitle({ id, children, className = '' }) {
    return (_jsx("h2", { id: id, className: `text-base font-semibold text-text-primary tracking-tight${className ? ` ${className}` : ''}`, children: children }));
}
export function ModalBody({ children, className = '', maxHeight = 'max-h-[calc(90vh-9rem)]', }) {
    return _jsx("div", { className: `px-6 py-4 overflow-y-auto ${maxHeight} ${className}`, children: children });
}
export function ModalFooter({ children }) {
    return (_jsx("div", { className: "flex items-center justify-end gap-3 px-6 py-4 border-t border-border", children: children }));
}
