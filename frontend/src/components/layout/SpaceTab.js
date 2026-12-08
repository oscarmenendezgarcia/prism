import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * SpaceTab — renders a single space tab with:
 *   - Truncated label (max-w-[160px] + CSS truncate)
 *   - Hover tooltip with full name (only rendered when text is actually truncated)
 *   - Active state: filled chip (bg-primary-container) + font-medium
 *   - Inactive state: text-text-secondary, hover reveal of bg-surface-variant + kebab
 *   - Kebab affordance: persistent at opacity-70 on active, hover-reveal on inactive
 *   - Accessibility: role="tab", aria-selected, data-space-id, title, focus-visible ring
 *
 * Extracted from SpaceTabs for single-responsibility
 * and to expose a refCb for the useOverflowItems measurement hook.
 */
import { useLayoutEffect, useRef, useState } from 'react';
export function SpaceTab({ space, active, onSelect, onKebab, refCb, draggable, onDragStart, onDragOver, onDrop, onDragEnd, isDragging, isDragOver, }) {
    const labelRef = useRef(null);
    const [showTooltip, setShowTooltip] = useState(false);
    // Detect truncation after render — only mount tooltip bubble if needed
    useLayoutEffect(() => {
        const el = labelRef.current;
        if (el)
            setShowTooltip(el.scrollWidth > el.offsetWidth);
    });
    function handleKebabClick(e) {
        e.stopPropagation();
        onKebab?.(e, space.id);
    }
    // The tab is a <div role="tab"> (not a <button>) because it nests an
    // interactive kebab <button>, and nesting interactive elements is invalid
    // HTML. role="tab" + tabIndex + key handling restore native button semantics.
    // Guard on target === currentTarget so Enter/Space on the kebab don't also
    // fire onSelect (the keydown bubbles up from the inner button otherwise).
    function handleKeyDown(e) {
        if (e.target !== e.currentTarget)
            return;
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(space);
        }
    }
    return (_jsxs("div", { ref: refCb, role: "tab", tabIndex: 0, "aria-selected": active, "data-space-id": space.id, title: space.name, onClick: () => onSelect(space), onKeyDown: handleKeyDown, "aria-label": space.name, draggable: draggable, onDragStart: draggable ? (e) => onDragStart?.(e, space.id) : undefined, onDragOver: draggable ? (e) => onDragOver?.(e, space.id) : undefined, onDrop: draggable ? (e) => onDrop?.(e, space.id) : undefined, onDragEnd: draggable ? onDragEnd : undefined, className: [
            // Base layout
            'group relative flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md',
            'transition-[color,background-color,opacity] duration-fast select-none whitespace-nowrap flex-shrink-0',
            draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
            // Focus ring
            'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
            // Active vs inactive styling
            active
                ? 'bg-primary-container text-primary font-medium'
                : 'text-text-secondary hover:text-text-primary hover:bg-surface-variant',
            // Drag states
            isDragging ? 'opacity-40' : '',
        ].join(' '), children: [isDragOver && !isDragging && (_jsx("span", { className: "absolute -left-0.5 top-1 bottom-1 w-0.5 rounded-full bg-primary", "aria-hidden": "true" })), space.pinned && (_jsx("span", { className: "material-symbols-outlined text-xs leading-none opacity-40 flex-shrink-0", "aria-hidden": "true", children: "push_pin" })), _jsx("span", { ref: labelRef, className: "max-w-[160px] truncate", children: space.name }), showTooltip && (_jsx("span", { role: "tooltip", className: [
                    // Positioning: above the tab (tabs are at the top, so tooltip goes below)
                    'absolute top-full left-1/2 -translate-x-1/2 mt-2 z-[300]',
                    'pointer-events-none whitespace-nowrap',
                    // Visual
                    'px-2.5 py-1 text-xs font-semibold text-text-primary',
                    'bg-surface-elevated border border-border rounded-md shadow-md',
                    // Animate in on hover — uses the button's group hover
                    'opacity-0 translate-y-1',
                    'group-hover:opacity-100 group-hover:translate-y-0',
                    'transition-ui duration-fast',
                    '[transition-delay:400ms]',
                ].join(' '), children: space.name })), onKebab && _jsx("button", { type: "button", "aria-label": "Space options", title: "Space options", onClick: handleKebabClick, className: [
                    'material-symbols-outlined text-base leading-none text-text-secondary',
                    'hover:text-text-primary transition-opacity duration-fast rounded',
                    active ? 'opacity-70' : 'opacity-0 group-hover:opacity-100',
                ].join(' '), children: "more_vert" })] }));
}
