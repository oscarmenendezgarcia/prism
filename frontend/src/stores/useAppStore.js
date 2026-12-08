/**
 * Centralized Zustand store for Prism.
 * ADR-002: replaces scattered module-level variables across app.js, spaces.js, terminal.js.
 *
 * All cross-cutting state lives here: spaces, tasks, active space, mutations,
 * modal visibility, and toast.
 */
import { create } from 'zustand';
import * as api from '@/api/client';
import { useTaskRunStore } from '@/stores/useTaskRunStore';
import { updateSpace as apiUpdateSpace } from '@/api/client';
import { safeStorage } from '@/utils/safeStorage';
import { boardIndex, keepUnchanged, localToday, mapBoard, own } from '@/utils/issues';
import { DEFAULT_SORT, cleanFilters, hasFilters } from '@/utils/issueFilters';
/** Key used to persist the active space across page reloads. */
const ACTIVE_SPACE_KEY = 'prism-active-space';
const emptyBoard = () => ({});
/** How many more cards "Show more" brings, and the most a column can ask the server for. */
const SHOW_MORE_STEP = 100;
/** How many cards the board is asked to keep whatever their column's limit, as the server allows. */
const MAX_INCLUDED = 20;
export const MAX_COLUMN_LIMIT = 2000;
/**
 * Immutable helpers for `mutatingTaskIds`. Always return a fresh Set so
 * Zustand's default reference equality re-renders the affected selectors.
 */
function addMutatingId(prev, id) {
    const next = new Set(prev);
    next.add(id);
    return next;
}
function removeMutatingId(prev, id) {
    if (!prev.has(id))
        return prev;
    const next = new Set(prev);
    next.delete(id);
    return next;
}
// ---------------------------------------------------------------------------
// Store implementation
// ---------------------------------------------------------------------------
let toastTimer = null;
/** Saves of an issue so far, to tell a board read before one from one read after. */
let savesStarted = 0;
let movesInFlight = 0;
/** The version of the board in `tasks`. Reset whenever `tasks` stops being what it describes. */
let boardEtag = null;
let boardRequests = 0;
let boardApplied = 0;
/** The same for the issue in the panel, and what stops a read from undoing a write around it. */
let detailEtag = null;
let detailRequests = 0;
let detailWrites = 0;
let detailWritesInFlight = 0;
const boardQueryKey = (s) => JSON.stringify([s.filters, s.columnLimits, s.includedIds]);
const filterScope = (filters) => (hasFilters(filters) ? JSON.stringify(filters) : '');
/** The first open question of a run of the executor, as its card shows it, from its comments. */
function questionsOf(comments) {
    return { pendingQuestionText: (comments ?? []).find((c) => c.type === 'question' && !c.resolved)?.text };
}
/** What the server worked out for a card, which an answer about just that issue does not bring. */
function cardFields(card) {
    const { epic, parentKey, progress, pendingQuestionText } = card;
    return { epic, parentKey, progress, pendingQuestionText };
}
/** A column with these ranks put back, in the order they give. */
function withRanks(list, ranks) {
    return list
        .map((t) => (ranks.has(t.id) ? { ...t, rank: ranks.get(t.id) } : t))
        .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.createdAt.localeCompare(b.createdAt));
}
/** Comments are only for the panel: a card has their count. */
function withoutComments({ comments: _comments, ...task }) {
    return task;
}
/** A write of comments, during which what the panel reads must not undo it. */
async function writeComment(write, taskId) {
    detailWrites += 1;
    detailWritesInFlight += 1;
    try {
        return await write();
    }
    finally {
        detailWrites += 1;
        detailWritesInFlight -= 1;
        const { detailTask, refreshDetail } = useAppStore.getState();
        if (detailTask?.id === taskId)
            void refreshDetail();
    }
}
/** Change the comments of the issue in the panel, and what its card says about them. */
function applyToComments(taskId, change) {
    const { detailTask: open, tasks } = useAppStore.getState();
    if (open?.id !== taskId)
        return;
    const comments = change(open.comments ?? []);
    useAppStore.setState({
        detailTask: { ...open, comments },
        tasks: mapBoard(tasks, (t) => (t.id === taskId ? { ...t, ...questionsOf(comments) } : t)),
    });
}
export const useAppStore = create((set, get) => ({
    // ── Spaces ──────────────────────────────────────────────────────────────
    spaces: [],
    activeSpaceId: safeStorage.getItem(ACTIVE_SPACE_KEY) || 'default',
    setActiveSpace: (id) => {
        safeStorage.setItem(ACTIVE_SPACE_KEY, id);
        // Opening an issue of this same space must not lose what the user was looking at.
        if (id === get().activeSpaceId)
            return;
        // An epic of the old space would hide every card in the new one.
        boardEtag = null;
        set({
            activeSpaceId: id, filters: {}, columnLimits: {}, includedIds: [],
            tasks: emptyBoard(), columnTotals: {}, columnBounds: {}, epics: [], boardScope: `${id}|`, boardVersion: null,
        });
    },
    loadSpaces: async () => {
        try {
            const spaces = await api.getSpaces();
            const { activeSpaceId, setActiveSpace, loadBoard } = get();
            // Guard: stored activeSpaceId might refer to a deleted space.
            const exists = spaces.some((s) => s.id === activeSpaceId);
            if (!exists && spaces.length > 0) {
                const fallback = spaces.find((s) => s.id === 'default') || spaces[0];
                setActiveSpace(fallback.id);
            }
            set({ spaces });
            await loadBoard();
        }
        catch (err) {
            get().showToast(`Failed to load spaces: ${err.message}`, 'error');
        }
    },
    createSpace: async (name, workingDirectory, key) => {
        const newSpace = await api.createSpace(name, workingDirectory, key);
        get().setActiveSpace(newSpace.id);
        await get().loadSpaces();
        get().showToast('Space created.');
    },
    renameSpace: async (id, name, workingDirectory, key) => {
        await api.renameSpace(id, name, workingDirectory, key);
        await get().loadSpaces();
        get().showToast('Space updated.');
    },
    deleteSpace: async (id) => {
        const { spaces, activeSpaceId, setActiveSpace, loadSpaces, showToast } = get();
        const spaceName = spaces.find((s) => s.id === id)?.name;
        await api.deleteSpace(id);
        // If we deleted the active space, switch to fallback
        if (id === activeSpaceId) {
            const remaining = spaces.filter((s) => s.id !== id);
            if (remaining.length > 0) {
                const fallback = remaining.find((s) => s.id === 'default') || remaining[0];
                setActiveSpace(fallback.id);
            }
        }
        await loadSpaces();
        showToast(`Space "${spaceName}" deleted.`);
    },
    // ── Space pinning ────────────────────────────────────────────────
    pinSpace: async (id) => {
        const { spaces, showToast } = get();
        const maxRank = Math.max(-1, ...spaces.filter((s) => s.pinned).map((s) => s.pinnedRank ?? -1));
        try {
            await apiUpdateSpace(id, { pinned: true, pinnedRank: maxRank + 1 });
            await get().loadSpaces();
        }
        catch (err) {
            showToast(`Failed to pin space: ${err.message}`, 'error');
        }
    },
    unpinSpace: async (id) => {
        const { showToast } = get();
        try {
            await apiUpdateSpace(id, { pinned: false, pinnedRank: null });
            await get().loadSpaces();
        }
        catch (err) {
            showToast(`Failed to unpin space: ${err.message}`, 'error');
        }
    },
    reorderPinnedSpaces: async (orderedIds) => {
        const { showToast } = get();
        // Snapshot for rollback if persistence fails after the optimistic update.
        const prevSpaces = get().spaces;
        // Optimistic: reorder local state immediately so the UI snaps without a
        // round-trip. Non-pinned spaces retain their positions after the pinned block.
        set((state) => {
            const idxMap = new Map(orderedIds.map((id, i) => [id, i]));
            const pinned = orderedIds
                .map((id) => state.spaces.find((s) => s.id === id))
                .filter(Boolean);
            const nonPinned = state.spaces.filter((s) => !idxMap.has(s.id));
            return { spaces: [...pinned, ...nonPinned] };
        });
        try {
            // Persist each rank in parallel.
            await Promise.all(orderedIds.map((id, rank) => apiUpdateSpace(id, { pinned: true, pinnedRank: rank })));
            await get().loadSpaces();
        }
        catch (err) {
            // Roll back the optimistic reorder so the UI never diverges from the server.
            set({ spaces: prevSpaces });
            showToast(`Failed to reorder spaces: ${err.message}`, 'error');
        }
    },
    // ── Tasks ───────────────────────────────────────────────────────────────
    tasks: emptyBoard(),
    columnTotals: {},
    columnBounds: {},
    columnLimits: {},
    includedIds: [],
    keepOnBoard: (taskId) => {
        set({ includedIds: [...get().includedIds.filter((id) => id !== taskId), taskId].slice(-MAX_INCLUDED) });
    },
    epics: [],
    boardScope: '',
    boardVersion: null,
    isMutating: false,
    mutatingTaskIds: new Set(),
    today: localToday(),
    loadBoard: async () => {
        const { activeSpaceId, showToast } = get();
        try {
            const startedAt = savesStarted;
            const asked = get();
            const queryKey = boardQueryKey(asked);
            const request = ++boardRequests;
            const fresh = await api.getBoard(activeSpaceId, { limits: asked.columnLimits, filters: asked.filters, include: asked.includedIds, etag: boardEtag });
            // The user may have moved to another space while this was on its way.
            if (get().activeSpaceId !== activeSpaceId)
                return;
            // From before a save, it would undo it on the screen until the next one.
            if (savesStarted !== startedAt)
                return;
            // Started during a move, and answered before the server applied it.
            if (movesInFlight > 0)
                return;
            // Of another filter, or of fewer cards than are asked for now. Whoever changed that asked again.
            if (boardQueryKey(get()) !== queryKey)
                return;
            const today = localToday();
            if (!fresh) {
                // Nothing changed, not even on the screen. Only the day goes on.
                if (today !== get().today)
                    set({ today });
                // A card that is not loaded changes without the board finding out.
                const { detailTask, detailLoaded, tasks } = get();
                if (detailTask && (!detailLoaded || !boardIndex(tasks).byId.has(detailTask.id)))
                    void get().refreshDetail();
                return;
            }
            if (request < boardApplied)
                return;
            boardApplied = request;
            const { data, etag } = fresh;
            const { filters } = get();
            boardEtag = etag;
            const statuses = Object.entries(data.columns);
            const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
            const totals = Object.fromEntries(statuses.map(([id, column]) => [id, column.total]));
            const bounds = Object.fromEntries(statuses.map(([id, { rankBefore, rankAfter }]) => [id, { rankBefore, rankAfter }]));
            const now = get();
            set({
                tasks: keepUnchanged(now.tasks, Object.fromEntries(statuses.map(([id, column]) => [id, column.tasks]))),
                columnTotals: same(now.columnTotals, totals) ? now.columnTotals : totals,
                columnBounds: same(now.columnBounds, bounds) ? now.columnBounds : bounds,
                epics: same(now.epics, data.epics) ? now.epics : data.epics,
                boardScope: `${activeSpaceId}|${filterScope(filters)}`,
                boardVersion: etag,
                ...(today !== now.today && { today }),
            });
            if (get().detailTask)
                void get().refreshDetail();
            // Someone changed the statuses: the board must show them as they are now.
            const known = get().spaces.find((s) => s.id === activeSpaceId)?.statuses;
            const columns = Object.keys(data.columns);
            if (known && (columns.length !== known.length || columns.some((id) => !known.some((s) => s.id === id)))) {
                set({ spaces: await api.getSpaces() });
            }
        }
        catch (err) {
            showToast(`Failed to load tasks: ${err.message}`, 'error');
        }
    },
    showMoreCards: async (column) => {
        const { columnLimits, tasks, loadBoard } = get();
        const limit = Math.min(MAX_COLUMN_LIMIT, (own(columnLimits, column) ?? own(tasks, column)?.length ?? 0) + SHOW_MORE_STEP);
        set({ columnLimits: { ...columnLimits, [column]: limit } });
        await loadBoard();
    },
    refreshSpaces: async () => {
        try {
            const spaces = await api.getSpaces();
            // Only if something changed: every subscriber re-renders otherwise.
            if (JSON.stringify(spaces) !== JSON.stringify(get().spaces))
                set({ spaces });
        }
        catch {
            // The next poll tries again.
        }
    },
    createTask: async (payload) => {
        const { activeSpaceId, closeCreateModal, loadBoard, showToast } = get();
        set({ isMutating: true });
        try {
            const created = await api.createTask(activeSpaceId, payload);
            if (created?.id)
                get().keepOnBoard(created.id);
            closeCreateModal();
            await loadBoard();
            showToast('Issue created');
        }
        catch (err) {
            showToast(err.message, 'error');
            throw err; // Re-throw so the modal can re-enable the submit button
        }
        finally {
            set({ isMutating: false });
        }
    },
    moveTask: async (taskId, statusId) => {
        const { activeSpaceId, spaces, tasks, loadBoard, showToast } = get();
        const target = spaces.find((s) => s.id === activeSpaceId)?.statuses?.find((s) => s.id === statusId);
        const source = Object.keys(tasks).find((column) => tasks[column]?.some((t) => t.id === taskId));
        const moved = source && source !== statusId ? tasks[source].find((t) => t.id === taskId) : undefined;
        // The panel shows it too, and it may be the only place that does: not every card is loaded.
        const { detailTask } = get();
        const panelBefore = detailTask?.id === taskId ? { statusId: detailTask.statusId, category: detailTask.category } : null;
        get().keepOnBoard(taskId);
        savesStarted += 1;
        movesInFlight += 1;
        detailWrites += 1;
        detailWritesInFlight += 1;
        let movedInFlight = true;
        const totals = get().columnTotals;
        set({
            isMutating: true,
            mutatingTaskIds: addMutatingId(get().mutatingTaskIds, taskId),
            ...(detailTask && panelBefore && {
                detailTask: { ...detailTask, statusId, category: target?.category ?? detailTask.category },
            }),
            // At once, and last in the column: where the server will put it.
            ...(moved && {
                columnTotals: {
                    ...totals,
                    [source]: (own(totals, source) ?? tasks[source].length) - 1,
                    [statusId]: (own(totals, statusId) ?? own(tasks, statusId)?.length ?? 0) + 1,
                },
                tasks: {
                    ...tasks,
                    [source]: tasks[source].filter((t) => t.id !== taskId),
                    [statusId]: [
                        ...(own(tasks, statusId) ?? []),
                        {
                            ...moved,
                            statusId,
                            category: target?.category ?? moved.category,
                            rank: Math.max(0, ...(own(tasks, statusId) ?? []).map((t) => t.rank ?? 0)) + 1000,
                        },
                    ],
                },
            }),
        });
        try {
            await api.moveTask(activeSpaceId, taskId, statusId);
            // A poll that left while this was on its way still carries the old column.
            savesStarted += 1;
            movesInFlight -= 1;
            movedInFlight = false;
            showToast(`Moved to ${target?.name ?? statusId}`);
            await loadBoard();
        }
        catch (err) {
            // What is on screen may no longer be what the version says: the next poll has to bring it.
            boardEtag = null;
            if (movedInFlight)
                movesInFlight -= 1;
            // Only this card, and only here: the columns may have changed since, or this may be another space.
            if (moved && get().activeSpaceId === activeSpaceId) {
                const now = get().tasks;
                set({
                    tasks: {
                        ...now,
                        [statusId]: (own(now, statusId) ?? []).filter((t) => t.id !== taskId),
                        [source]: [...(own(now, source) ?? []).filter((t) => t.id !== taskId), moved]
                            .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.createdAt.localeCompare(b.createdAt)),
                    },
                    columnTotals: {
                        ...get().columnTotals,
                        [source]: (own(get().columnTotals, source) ?? 0) + 1,
                        [statusId]: Math.max(0, (own(get().columnTotals, statusId) ?? 0) - 1),
                    },
                });
            }
            const open = get().detailTask;
            if (panelBefore && open?.id === taskId)
                set({ detailTask: { ...open, ...panelBefore } });
            showToast(err.message, 'error');
        }
        finally {
            set({ isMutating: false, mutatingTaskIds: removeMutatingId(get().mutatingTaskIds, taskId) });
            detailWrites += 1;
            detailWritesInFlight -= 1;
            if (get().detailTask?.id === taskId)
                void get().refreshDetail();
        }
    },
    deleteTask: async (taskId) => {
        const { activeSpaceId, loadBoard, showToast } = get();
        set({ isMutating: true, mutatingTaskIds: addMutatingId(get().mutatingTaskIds, taskId) });
        try {
            await api.deleteTask(activeSpaceId, taskId);
            showToast('Issue deleted');
            await loadBoard();
        }
        catch (err) {
            showToast(err.message, 'error');
        }
        finally {
            set({ isMutating: false, mutatingTaskIds: removeMutatingId(get().mutatingTaskIds, taskId) });
        }
    },
    rebalanceColumn: async (column, taskId, overId, insertBefore) => {
        const { activeSpaceId, tasks, keepOnBoard, loadBoard, showToast } = get();
        const others = (own(tasks, column) ?? []).filter((t) => t.id !== taskId);
        const moved = own(tasks, column)?.find((t) => t.id === taskId);
        if (moved) {
            const over = overId === null ? -1 : others.findIndex((t) => t.id === overId);
            others.splice(over === -1 ? others.length : over + (insertBefore ? 0 : 1), 0, moved);
        }
        keepOnBoard(taskId);
        savesStarted += 1;
        set({
            ...(moved && { tasks: { ...tasks, [column]: others } }),
            isMutating: true,
            mutatingTaskIds: addMutatingId(get().mutatingTaskIds, taskId),
        });
        try {
            await api.rebalanceColumn(activeSpaceId, { id: taskId, overId, insertBefore });
            // Every rank of the column changed, and a poll that left before this has the old ones.
            savesStarted += 1;
            await loadBoard();
        }
        catch (err) {
            // Its ranks never changed here, so their order is where it was.
            boardEtag = null;
            if (get().activeSpaceId === activeSpaceId) {
                set({ tasks: { ...get().tasks, [column]: withRanks(own(get().tasks, column) ?? [], new Map()) } });
            }
            showToast(err.message, 'error');
        }
        finally {
            set({ isMutating: false, mutatingTaskIds: removeMutatingId(get().mutatingTaskIds, taskId) });
        }
    },
    reorderTask: async (taskId, column, newRank) => {
        const { activeSpaceId, tasks, showToast } = get();
        // For rollback
        const prevRank = new Map((own(tasks, column) ?? []).filter((t) => t.id === taskId).map((t) => [t.id, t.rank]));
        // Optimistic update: set new rank and re-sort
        const updated = (own(tasks, column) ?? []).map((t) => t.id === taskId ? { ...t, rank: newRank } : t);
        updated.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.createdAt.localeCompare(b.createdAt));
        get().keepOnBoard(taskId);
        // Mark in flight (same contract as moveTask / deleteTask) so rapid Alt+Arrow
        // presses and polling can't overlap the write.
        set({
            tasks: { ...tasks, [column]: updated },
            isMutating: true,
            mutatingTaskIds: addMutatingId(get().mutatingTaskIds, taskId),
        });
        try {
            await api.reorderTask(activeSpaceId, taskId, newRank);
        }
        catch (err) {
            // Rollback of this card, in the space it was moved in.
            boardEtag = null;
            if (get().activeSpaceId === activeSpaceId) {
                set({ tasks: { ...get().tasks, [column]: withRanks(own(get().tasks, column) ?? [], prevRank) } });
            }
            showToast(err.message, 'error');
        }
        finally {
            set({ isMutating: false, mutatingTaskIds: removeMutatingId(get().mutatingTaskIds, taskId) });
        }
    },
    // ── Create task modal ────────────────────────────────────────────────────
    createModalOpen: false,
    openCreateModal: () => set({ createModalOpen: true }),
    closeCreateModal: () => set({ createModalOpen: false }),
    // ── Attachment modal ─────────────────────────────────────────────────────
    attachmentModal: null,
    openAttachmentModal: (spaceId, taskId, index, name, attachments) => set({ attachmentModal: { open: true, spaceId, taskId, index, name, attachments } }),
    closeAttachmentModal: () => set({ attachmentModal: null }),
    // ── Markdown modal ───────────────────────────────────────────────────────
    markdownModal: null,
    openMarkdownModal: (title, content, source) => set({ markdownModal: { open: true, title, content, source } }),
    closeMarkdownModal: () => set({ markdownModal: null }),
    // ── Space modal ──────────────────────────────────────────────────────────
    spaceModal: null,
    openSpaceModal: (mode, space) => set({ spaceModal: { open: true, mode, space } }),
    closeSpaceModal: () => set({ spaceModal: null }),
    // ── Delete space dialog ──────────────────────────────────────────────────
    deleteSpaceDialog: null,
    openDeleteSpaceDialog: (spaceId) => set({ deleteSpaceDialog: { open: true, spaceId } }),
    closeDeleteSpaceDialog: () => set({ deleteSpaceDialog: null }),
    // ── Toast ────────────────────────────────────────────────────────────────
    toast: null,
    toastLeaving: false,
    showToast: (message, type = 'success', action) => {
        if (toastTimer)
            clearTimeout(toastTimer);
        set({ toast: { message, type, action }, toastLeaving: false });
        // Toasts with action buttons stay visible longer (6s) so the user can click.
        const displayMs = action ? 6000 : 2800;
        toastTimer = setTimeout(() => {
            set({ toastLeaving: true });
            setTimeout(() => {
                set({ toast: null, toastLeaving: false });
                toastTimer = null;
            }, 200);
        }, displayMs);
    },
    // ── Task detail panel (ADR-1: task-detail-edit) ───────────────────────────
    detailTask: null,
    detailLoaded: false,
    detailFailed: false,
    openDetailPanel: (task) => {
        // Already open: what it has is at least as complete as what this brings, which may be a card.
        if (get().detailTask?.id === task.id) {
            void get().refreshDetail();
            return;
        }
        detailEtag = null;
        set({ detailTask: task, detailLoaded: false, detailFailed: false });
        void get().refreshDetail();
    },
    closeDetailPanel: () => {
        detailEtag = null;
        set({ detailTask: null, detailLoaded: false, detailFailed: false });
    },
    refreshDetail: async () => {
        const { activeSpaceId, detailTask, detailLoaded } = get();
        if (!detailTask)
            return;
        const taskId = detailTask.id;
        const request = ++detailRequests;
        const writesAtStart = detailWrites;
        const isStale = () => request !== detailRequests || get().detailTask?.id !== taskId || get().activeSpaceId !== activeSpaceId;
        try {
            const fresh = await api.getTaskForPanel(activeSpaceId, taskId, detailLoaded ? detailEtag : null);
            if (isStale() || !fresh)
                return;
            // From before a write finished. Whoever wrote asks again when done.
            if (detailWrites !== writesAtStart || detailWritesInFlight > 0)
                return;
            detailEtag = fresh.etag;
            set({ detailTask: fresh.data, detailLoaded: true, detailFailed: false });
        }
        catch (err) {
            if (isStale())
                return;
            // Anything else, and the next poll tries again: the panel goes on waiting, and says so.
            if (err.code !== 'TASK_NOT_FOUND') {
                if (!get().detailLoaded)
                    set({ detailFailed: true });
                return;
            }
            get().showToast(`${detailTask.key ?? 'This issue'} was deleted`, 'info');
            get().closeDetailPanel();
        }
    },
    editConflict: null,
    conflictQueue: [],
    resumedEdit: null,
    resolveConflict: (choice) => {
        const conflict = get().editConflict;
        if (!conflict)
            return;
        const { taskId, field, mine, theirs, base } = conflict;
        const [next = null, ...rest] = get().conflictQueue;
        set({ editConflict: next, conflictQueue: rest });
        const isOpen = get().detailTask?.id === taskId;
        if (choice === 'mine') {
            if (isOpen)
                set({ resumedEdit: { taskId, field, text: mine, base: theirs } });
            // If it fails, they have not chosen yet, and their text has nowhere else to be.
            void get().updateTask(taskId, { [field]: mine, base: { [field]: theirs } }).then((saved) => {
                if (saved === false && !get().editConflict)
                    set({ editConflict: conflict });
            });
        }
        else if (choice === 'theirs') {
            if (isOpen)
                set({ resumedEdit: { taskId, field, text: theirs, base: theirs } });
        }
        else {
            // From what it started from, so that saving asks again rather than overwrite what they saw.
            set({ resumedEdit: { taskId, field, text: mine, base, focus: true } });
            if (!isOpen) {
                const task = boardIndex(get().tasks).byId.get(taskId);
                if (task)
                    get().openDetailPanel(task);
                else {
                    // Not among the cards loaded, which says nothing about whether it exists.
                    const { activeSpaceId, showToast } = get();
                    void api.getTaskForPanel(activeSpaceId, taskId).then((fresh) => {
                        if (fresh && get().activeSpaceId === activeSpaceId && !get().detailTask)
                            get().openDetailPanel(fresh.data);
                    }).catch((err) => showToast(err.message, 'error'));
                }
            }
        }
    },
    updateTask: async (taskId, { base, ...patch }) => {
        const { activeSpaceId, tasks, detailTask, showToast } = get();
        savesStarted += 1;
        detailWrites += 1;
        detailWritesInFlight += 1;
        // Optimistic update: apply patch immediately in-place across all statuses.
        const optimisticTasks = mapBoard(tasks, (t) => (t.id === taskId ? { ...t, ...patch } : t));
        // Also optimistically update detailTask if it's the same task.
        const optimisticDetail = detailTask?.id === taskId ? { ...detailTask, ...patch } : detailTask;
        set({
            isMutating: true,
            mutatingTaskIds: addMutatingId(get().mutatingTaskIds, taskId),
            tasks: optimisticTasks,
            detailTask: optimisticDetail,
        });
        try {
            const updated = await api.updateTask(activeSpaceId, taskId, { ...patch, ...(base && { base }) });
            // Reconcile with server response (authoritative timestamps, etc.).
            // The response does not derive these, and a poll would flicker them back.
            const derived = (t) => ({
                ...(!('dependsOn' in patch) && { isBlocked: t.isBlocked, blockedByCount: t.blockedByCount }),
            });
            const open = get().detailTask;
            set({
                tasks: mapBoard(get().tasks, (t) => (t.id === taskId
                    ? { ...withoutComments(updated), ...cardFields(t), ...derived(t) }
                    : t)),
                detailTask: open?.id === taskId
                    ? { ...updated, ...derived(open), ...(!('parentId' in patch) && { parent: open.parent }) }
                    : open,
            });
            showToast('Saved');
            // What a card shows of its place in the hierarchy is the server's to work out.
            if ('parentId' in patch || 'type' in patch)
                void get().loadBoard();
            return true;
        }
        catch (err) {
            // Roll back optimistic changes on error. Only what was changed: the rest may have arrived
            // since, such as the whole description. A panel closed meanwhile stays closed.
            // What is on screen may no longer be what the version says: the next poll has to bring it.
            boardEtag = null;
            const sameSpace = get().activeSpaceId === activeSpaceId;
            const cardBefore = boardIndex(tasks).byId.get(taskId);
            const open = get().detailTask;
            let restored = open;
            if (sameSpace && open && open.id === taskId && detailTask?.id === taskId) {
                const fields = { ...open };
                for (const field of Object.keys(patch)) {
                    if (field in detailTask)
                        fields[field] = detailTask[field];
                    else
                        delete fields[field];
                }
                restored = fields;
            }
            set({
                detailTask: restored,
                ...(sameSpace && cardBefore && { tasks: mapBoard(get().tasks, (t) => (t.id === taskId ? cardBefore : t)) }),
            });
            const { code, details } = err;
            if (code === 'EDIT_CONFLICT' && details) {
                // Nothing is lost: what they wrote waits for them to choose.
                const { field, theirs, by, at } = details;
                const mine = patch[field] ?? '';
                const key = boardIndex(tasks).byId.get(taskId)?.key ?? (detailTask?.id === taskId ? detailTask.key : undefined);
                const conflict = { taskId, key, field, mine, theirs, base: base?.[field] ?? '', by, at };
                if (get().editConflict)
                    set({ conflictQueue: [...get().conflictQueue, conflict] });
                else
                    set({ editConflict: conflict });
                void get().loadBoard();
            }
            else {
                showToast(`Failed to save: ${err.message}`, 'error');
            }
            return false;
        }
        finally {
            set({ isMutating: false, mutatingTaskIds: removeMutatingId(get().mutatingTaskIds, taskId) });
            detailWrites += 1;
            detailWritesInFlight -= 1;
            if (get().detailTask?.id === taskId)
                void get().refreshDetail();
        }
    },
    // ── Task comments (task-ui-comments) ────────────────────────────────────
    addComment: async (taskId, payload) => {
        const { activeSpaceId, showToast } = get();
        try {
            const comment = await writeComment(() => api.createComment(activeSpaceId, taskId, payload), taskId);
            applyToComments(taskId, (comments) => [...comments, comment]);
        }
        catch (err) {
            showToast(`Failed to post comment: ${err.message}`, 'error');
            throw err;
        }
    },
    patchComment: async (taskId, commentId, patch) => {
        const { activeSpaceId, showToast } = get();
        try {
            const updated = await writeComment(() => api.updateComment(activeSpaceId, taskId, commentId, patch), taskId);
            applyToComments(taskId, (comments) => comments.map((c) => (c.id === commentId ? updated : c)));
            if (patch.resolved)
                void useTaskRunStore.getState().load(activeSpaceId); // The agent may be starting again.
        }
        catch (err) {
            showToast(`Failed to update comment: ${err.message}`, 'error');
            throw err;
        }
    },
    answerQuestion: async (taskId, questionCommentId, text) => {
        const { activeSpaceId, showToast } = get();
        try {
            const { question, answer } = await writeComment(() => api.answerQuestion(activeSpaceId, taskId, questionCommentId, text), taskId);
            applyToComments(taskId, (comments) => [
                ...comments.map((c) => (c.id === questionCommentId ? { ...c, ...question } : c)),
                answer,
            ]);
            void useTaskRunStore.getState().load(activeSpaceId); // The agent may be starting again.
        }
        catch (err) {
            showToast(`Failed to answer question: ${err.message}`, 'error');
            throw err;
        }
    },
    // ── Filters and views ─────────────────────────────────────────────────────
    filters: {},
    setFilters: (next) => {
        const filters = cleanFilters(next);
        if (JSON.stringify(filters) === JSON.stringify(get().filters))
            return;
        // The server filters, and what it sent was for the other filter.
        boardEtag = null;
        set({ filters, columnLimits: {}, includedIds: [] });
        void get().loadBoard();
    },
    view: 'board',
    setView: (view) => set({ view }),
    listSort: DEFAULT_SORT,
    setListSort: (listSort) => set({ listSort }),
    // ── Global search (ADR-1: global-search) ─────────────────────────────────
    isGlobalSearchOpen: false,
    openGlobalSearch: () => set({ isGlobalSearchOpen: true }),
    closeGlobalSearch: () => set({ isGlobalSearchOpen: false }),
}));
export const useTasks = () => useAppStore((s) => s.tasks);
export const useToast = () => useAppStore((s) => s.toast);
/** T-1: true during the exit animation window (200ms before toast clears). */
export const useToastLeaving = () => useAppStore((s) => s.toastLeaving);
