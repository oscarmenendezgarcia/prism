import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Generic context menu rendered via createPortal.
 * Positions itself relative to the trigger element's viewport coordinates.
 * ADR-002 §5 rule 4: context menu uses portal with absolute positioning.
 * ADR-003 §8.8: glass-surface, rounded-lg, animate-scale-in.
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
export function ContextMenu({ open, anchorRect, items, onSelect, onClose, alignEnd = false, heading }) {
    const menuRef = useRef(null);
    // Close on outside click
    useEffect(() => {
        if (!open)
            return;
        const handler = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) {
                onClose();
            }
        };
        // Delay so the click that opened the menu doesn't immediately close it
        const id = setTimeout(() => document.addEventListener('click', handler), 0);
        return () => {
            clearTimeout(id);
            document.removeEventListener('click', handler);
        };
    }, [open, onClose]);
    // Close on Escape
    useEffect(() => {
        if (!open)
            return;
        const handler = (e) => {
            if (e.key === 'Escape')
                onClose();
        };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [open, onClose]);
    if (!open || !anchorRect)
        return null;
    const style = {
        position: 'fixed',
        top: anchorRect.bottom + 4,
        ...(alignEnd ? { right: document.documentElement.clientWidth - anchorRect.right } : { left: anchorRect.left }),
        zIndex: 150,
    };
    return createPortal(_jsxs("div", { ref: menuRef, role: "menu", style: style, className: "bg-surface glass-surface border border-border rounded-lg shadow-md py-1 min-w-[160px] animate-scale-in", children: [heading && _jsx("div", { className: "px-3 py-2 mb-1 border-b border-border", children: heading }), items.map((item) => (_jsxs("button", { role: "menuitem", disabled: item.disabled, onClick: () => {
                    onClose();
                    onSelect(item.id);
                }, className: `w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors duration-fast
            ${item.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}
            ${item.danger && !item.disabled ? 'text-error hover:bg-error/[0.08]' : 'text-text-primary hover:bg-surface-variant'}
          `, children: [item.icon && (_jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: item.icon })), item.label] }, item.id)))] }), document.body);
}
