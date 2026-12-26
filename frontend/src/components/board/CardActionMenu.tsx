/**
 * CardActionMenu — hover overlay toolbar for TaskCard.
 *
 * Renders move-left, move-right, and delete buttons in a compact
 * horizontal strip. Composed into TaskCard as the absolutely-positioned hover
 * overlay. Also used to populate the more_vert ContextMenu item list.
 *
 * ADR-1 (redesign-cards) §3.2: extracted action toolbar, independently testable.
 */

import React from 'react';
import { Tooltip } from '@/components/shared/Tooltip';

export interface CardActionMenuProps {
  /** Name of the status to the left, if there is one. */
  leftLabel?: string;
  /** Name of the status to the right, if there is one. */
  rightLabel?: string;
  isMutating: boolean;
  onMoveLeft?: () => void;
  onMoveRight?: () => void;
  /**
   * Vertical (in-column) reorder — the pointer/keyboard alternative to
   * Alt+Arrow, shared by the keyboard-card-reorder and touch-reorder
   * features. Satisfies WCAG 2.5.7 (a non-drag alternative to the drag
   * gesture). Omit to hide the button entirely.
   */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  /**
   * Whether the card has a same-group neighbor above/below. Controls the
   * disabled state independently of `onMoveUp/Down` so a wiring bug is
   * observable, not silently hidden.
   */
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  /** Left out for someone who may not delete this card. */
  onDelete?: () => void;
}

// A round icon button: 28px with a mouse; 38×36 and grey under a finger, with no box around.
const ACTION = 'w-7 h-7 [@media(pointer:coarse)]:w-[38px] [@media(pointer:coarse)]:h-9 max-sm:touch-hit-y flex items-center justify-center rounded-full text-text-secondary [@media(pointer:coarse)]:text-text-tertiary hover:text-text-primary hover:bg-surface-variant disabled:opacity-45 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-primary press';

/**
 * Inline action toolbar for a Kanban card.
 *
 * Renders a row of icon buttons: move-left (when applicable), move-right
 * (when applicable), and delete (if allowed).
 * Each button is 28×28 px per the design spec.
 */
export function CardActionMenu({
  leftLabel,
  rightLabel,
  isMutating,
  onMoveLeft,
  onMoveRight,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
  onDelete,
}: CardActionMenuProps) {
  const showLeft = leftLabel !== undefined;
  const showRight = rightLabel !== undefined;
  // Vertical reorder buttons rendered when the parent wired the callback OR
  // it's a boundary (disabled). Absent only if the whole feature is off.
  const showVertical = onMoveUp !== undefined || onMoveDown !== undefined || canMoveUp || canMoveDown;
  const showColumnMoveGroup = showLeft || showRight;

  return (
    <div
      role="toolbar"
      aria-label="Card actions"
      className="flex items-center gap-0.5 p-0.5 [@media(pointer:coarse)]:p-0 [@media(pointer:coarse)]:gap-0"
    >
      {showVertical && (
        <>
          <Tooltip label="Move up (Alt+↑)">
            <button
              type="button"
              onClick={onMoveUp}
              disabled={isMutating || !canMoveUp}
              aria-label="Move up"
              aria-keyshortcuts="Alt+ArrowUp"
              data-testid="move-up-button"
              className={ACTION}
            >
              <span className="material-symbols-outlined text-base [@media(pointer:coarse)]:text-lg leading-none" aria-hidden="true">
                arrow_upward
              </span>
            </button>
          </Tooltip>
          <Tooltip label="Move down (Alt+↓)">
            <button
              type="button"
              onClick={onMoveDown}
              disabled={isMutating || !canMoveDown}
              aria-label="Move down"
              aria-keyshortcuts="Alt+ArrowDown"
              data-testid="move-down-button"
              className={ACTION}
            >
              <span className="material-symbols-outlined text-base [@media(pointer:coarse)]:text-lg leading-none" aria-hidden="true">
                arrow_downward
              </span>
            </button>
          </Tooltip>
          {/* Thin divider — separates the vertical reorder pair from the
              horizontal column-move pair. Only rendered when a horizontal
              group actually follows (the first status has no ←, the last no →). */}
          {showColumnMoveGroup && (
            <div aria-hidden="true" className="w-px h-4 bg-border mx-0.5 [@media(pointer:coarse)]:hidden" />
          )}
        </>
      )}

      {showLeft && (
        <Tooltip label={`Move to ${leftLabel}`}>
          <button
            type="button"
            onClick={onMoveLeft}
            disabled={isMutating}
            aria-label={`Move to ${leftLabel}`}
            className={ACTION}
          >
            <span className="material-symbols-outlined text-base [@media(pointer:coarse)]:text-lg leading-none" aria-hidden="true">
              arrow_back
            </span>
          </button>
        </Tooltip>
      )}

      {showRight && (
        <Tooltip label={`Move to ${rightLabel}`}>
          <button
            type="button"
            onClick={onMoveRight}
            disabled={isMutating}
            aria-label={`Move to ${rightLabel}`}
            className={ACTION}
          >
            <span className="material-symbols-outlined text-base [@media(pointer:coarse)]:text-lg leading-none" aria-hidden="true">
              arrow_forward
            </span>
          </button>
        </Tooltip>
      )}

      {onDelete && (
        <Tooltip label="Delete issue">
          <button
            type="button"
            onClick={onDelete}
            disabled={isMutating}
            aria-label="Delete issue"
            className={`${ACTION} hover:text-error! hover:bg-error-container!`}
          >
            <span className="material-symbols-outlined text-base [@media(pointer:coarse)]:text-lg leading-none" aria-hidden="true">
              delete
            </span>
          </button>
        </Tooltip>
      )}
    </div>
  );
}
