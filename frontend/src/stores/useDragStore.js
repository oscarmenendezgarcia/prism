/**
 * Lightweight Zustand store for drag-and-drop state.
 *
 * Rationale (drag-dnd-perf): `draggedTaskId` and `dragOverTaskId` previously
 * lived as React state in Board. Every drag-over event caused:
 *   Board re-render → 3× Column re-renders → O(n_cards) memo comparisons.
 *
 * By isolating drag state here:
 * - Board calls store actions via `useDragStore.getState()` — no subscription,
 *   no re-renders in Board or Column.
 * - TaskCard subscribes with per-card boolean selectors. Zustand only re-renders
 *   a component when its selected value changes, so at most 2 cards re-render
 *   per drag event (the card leaving drag-over and the card entering it).
 *
 * Result: O(1) re-renders per drag event instead of O(n_columns + n_cards).
 */
import { create } from 'zustand';
// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------
export const useDragStore = create((set) => ({
    draggedTaskId: null,
    dragOverColumn: null,
    dragSourceColumn: null,
    dragOverTaskId: null,
    insertBefore: true,
    startDrag: (taskId, sourceColumn) => set({ draggedTaskId: taskId, dragSourceColumn: sourceColumn }),
    setDragOver: (column) => set({ dragOverColumn: column }),
    setDragOverTask: (taskId, insertBefore) => set({ dragOverTaskId: taskId, insertBefore }),
    resetDrag: () => set({ draggedTaskId: null, dragOverColumn: null, dragSourceColumn: null,
        dragOverTaskId: null, insertBefore: true }),
}));
