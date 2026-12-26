/**
 * SpaceTab — renders a single space tab with:
 *   - Truncated label (max-w-[160px] + CSS truncate)
 *   - Hover tooltip with full name (only rendered when text is actually truncated)
 *   - Active state («B · Papel»): the page's title — 28px/800, first in the row
 *   - Inactive state: 15px grey type, hover darkens it and reveals the kebab
 *   - Kebab affordance: persistent at opacity-70 on active, hover-reveal on inactive
 *   - Accessibility: role="tab", aria-selected, data-space-id, title, focus-visible ring
 *
 * Extracted from SpaceTabs for single-responsibility
 * and to expose a refCb for the useOverflowItems measurement hook.
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import type { Space } from '@/types';

export interface SpaceTabProps {
  space: Space;
  active: boolean;
  onSelect: (space: Space) => void;
  onKebab?: (e: React.MouseEvent, spaceId: string) => void;
  /** ref callback forwarded from useOverflowItems, which measures it */
  refCb?: (el: HTMLElement | null) => void;
  /** pinned tabs are draggable to reorder within the pinned block. */
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent, spaceId: string) => void;
  onDragOver?: (e: React.DragEvent, spaceId: string) => void;
  onDrop?: (e: React.DragEvent, spaceId: string) => void;
  onDragEnd?: (e: React.DragEvent) => void;
  /** true while this tab is the one being dragged */
  isDragging?: boolean;
  /** true while a dragged tab is hovering over this one (drop target) */
  isDragOver?: boolean;
}

export function SpaceTab({
  space,
  active,
  onSelect,
  onKebab,
  refCb,
  draggable,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  isDragging,
  isDragOver,
}: SpaceTabProps) {
  const labelRef = useRef<HTMLSpanElement | null>(null);
  const [showTooltip, setShowTooltip] = useState(false);

  // Detect truncation after render — only mount tooltip bubble if needed
  useLayoutEffect(() => {
    const el = labelRef.current;
    if (el) setShowTooltip(el.scrollWidth > el.offsetWidth);
  });

  function handleKebabClick(e: React.MouseEvent) {
    e.stopPropagation();
    onKebab?.(e, space.id);
  }

  // The tab is a <div role="tab"> (not a <button>) because it nests an
  // interactive kebab <button>, and nesting interactive elements is invalid
  // HTML. role="tab" + tabIndex + key handling restore native button semantics.
  // Guard on target === currentTarget so Enter/Space on the kebab don't also
  // fire onSelect (the keydown bubbles up from the inner button otherwise).
  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(space);
    }
  }

  return (
    <div
      ref={refCb}
      role="tab"
      tabIndex={0}
      aria-selected={active}
      data-space-id={space.id}
      title={space.name}
      onClick={() => onSelect(space)}
      onKeyDown={handleKeyDown}
      aria-label={space.name}
      draggable={draggable}
      onDragStart={draggable ? (e) => onDragStart?.(e, space.id) : undefined}
      onDragOver={draggable ? (e) => onDragOver?.(e, space.id) : undefined}
      onDrop={draggable ? (e) => onDrop?.(e, space.id) : undefined}
      onDragEnd={draggable ? onDragEnd : undefined}
      className={[
        // Base layout: the spaces are type, with no chip around them
        'group relative inline-flex items-center gap-1 leading-[1.2] min-h-control rounded-sm',
        'transition-[color,opacity] duration-fast select-none whitespace-nowrap flex-shrink-0',
        draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        // Focus ring
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
        // Active: the title of the page (SpaceTabs puts it first). Inactive: grey type beside it.
        active
          ? 'text-[24px] sm:text-[28px] font-extrabold tracking-[-0.035em] text-text-primary'
          : 'text-[15px] font-semibold text-text-tertiary hover:text-text-primary',
        // Drag states
        isDragging ? 'opacity-40' : '',
      ].join(' ')}
    >
      {/* Drop-target insertion indicator — a primary bar on the tab's leading edge */}
      {isDragOver && !isDragging && (
        <span
          className="absolute -left-0.5 top-1 bottom-1 w-0.5 rounded-full bg-primary"
          aria-hidden="true"
        />
      )}

      {/* Pin indicator — shown for pinned spaces (which sort to the front) */}
      {space.pinned && (
        <span
          className="material-symbols-outlined text-xs leading-none opacity-40 flex-shrink-0"
          aria-hidden="true"
        >
          push_pin
        </span>
      )}

      {/* Truncated label — aria-label is on the outer button; no duplicate needed here */}
      <span
        ref={labelRef}
        // The active one may take the row, less the page's margins and 8.5rem: its kebab, and the two
        // buttons at the end with their gaps.
        className={active ? 'max-w-[min(26rem,calc(100vw-2*var(--spacing-page)-8.5rem))] truncate' : 'max-w-[160px] truncate'}
      >
        {space.name}
      </span>

      {/* Hover tooltip — only mounted when text is actually truncated */}
      {showTooltip && (
        <span
          role="tooltip"
          className={[
            // Positioning: above the tab (tabs are at the top, so tooltip goes below)
            'absolute top-full left-1/2 -translate-x-1/2 mt-2 z-[300]',
            'pointer-events-none whitespace-nowrap',
            // Visual
            'px-2.5 py-1 text-xs font-semibold text-text-primary',
            'bg-surface-elevated border border-border rounded-md shadow-md',
            // Waits before it shows (a pass of the pointer is not a question), leaves at once.
            'opacity-0 group-hover:opacity-100',
            'transition-opacity duration-fast ease-out',
            'group-hover:delay-[500ms]',
          ].join(' ')}
        >
          {space.name}
        </span>
      )}

      {/* Kebab affordance — real button for native keyboard focus (WCAG 2.1 SC 2.1.1) */}
      {onKebab && <button
        type="button"
        aria-label={`Options for ${space.name}`}
        title="Space options"
        onClick={handleKebabClick}
        className={[
          'material-symbols-outlined text-lg leading-none text-text-tertiary self-center',
          'hover:text-text-primary transition-opacity duration-fast rounded-full',
          // An inactive tab keeps the kebab in the gap after it, so the names stay 22px apart. The active
          // one's is the only way to the space's settings: on any touch screen it takes a finger.
          active ? 'pointer-coarse:touch-hit' : 'absolute -right-5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
        ].join(' ')}
      >
        more_vert
      </button>}
    </div>
  );
}
