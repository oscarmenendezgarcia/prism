import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Top-level application component.
 * Renders the Kanban board directly — no routing needed.
 *
 * Layout:
 *   Header (sticky)
 *   SpaceTabs + Board
 *   Portals: modals + Toast
 */
import React, { useEffect } from 'react';
import { Header } from '@/components/layout/Header';
import { SpaceTabs } from '@/components/layout/SpaceTabs';
import { SpaceSettingsButton } from '@/components/layout/SpaceSettingsButton';
import { FilterBar } from '@/components/layout/FilterBar';
import { IssueList } from '@/components/list/IssueList';
import { Board } from '@/components/board/Board';
import { TaskDetailPanel } from '@/components/board/TaskDetailPanel';
import { CreateTaskModal } from '@/components/modals/CreateTaskModal';
import { AttachmentModal } from '@/components/modals/AttachmentModal';
import { MarkdownModal } from '@/components/modals/MarkdownModal';
import { SpaceModal } from '@/components/modals/SpaceModal';
import { DeleteSpaceDialog } from '@/components/modals/DeleteSpaceDialog';
import { GlobalSearchModal } from '@/components/modals/GlobalSearchModal';
import { EditConflictDialog } from '@/components/modals/EditConflictDialog';
import { Toast } from '@/components/shared/Toast';
import { AuthGate } from '@/components/auth/AuthGate';
import { useAppStore } from '@/stores/useAppStore';
import { usePolling } from '@/hooks/usePolling';
import { useTaskRunsPolling } from '@/hooks/useTaskRunsPolling';
import { getIssue } from '@/api/client';
import { readLocation, writeLocation } from '@/utils/issueFilters';
/** React Error Boundary to prevent white-screen crashes. */
class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }
    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }
    componentDidCatch(error, info) {
        console.error('[ErrorBoundary]', error, info);
    }
    render() {
        if (this.state.hasError) {
            return (_jsxs("div", { className: "flex flex-col items-center justify-center h-screen gap-4 p-8 text-center", children: [_jsx("span", { className: "material-symbols-outlined text-5xl text-error", "aria-hidden": "true", children: "error" }), _jsx("h1", { className: "text-xl font-semibold text-text-primary", children: "Something went wrong" }), _jsx("p", { className: "text-sm text-text-secondary max-w-md", children: this.state.error?.message ?? 'An unexpected error occurred.' }), _jsx("button", { className: "px-4 py-2 bg-primary text-white rounded-md text-sm font-medium hover:bg-primary-hover", onClick: () => window.location.reload(), children: "Reload page" })] }));
        }
        return this.props.children;
    }
}
function AppContent() {
    const loadSpaces = useAppStore((s) => s.loadSpaces);
    const isGlobalSearchOpen = useAppStore((s) => s.isGlobalSearchOpen);
    const openGlobalSearch = useAppStore((s) => s.openGlobalSearch);
    const closeGlobalSearch = useAppStore((s) => s.closeGlobalSearch);
    const view = useAppStore((s) => s.view);
    useEffect(() => {
        // A link keeps the space, the view, the filters and the order.
        const { space, view: linkedView, filters, sort } = readLocation(window.location.search);
        // Not kept as the last space used until it is known to exist.
        useAppStore.setState({ ...(space && { activeSpaceId: space }), view: linkedView, filters, listSort: sort });
        void (async () => {
            await loadSpaces();
            const now = useAppStore.getState();
            if (space && now.spaces.length > 0 && now.activeSpaceId !== space)
                now.showToast('The space in that link does not exist', 'error');
            // A link to an issue, such as /?issue=WEB-142. Old keys keep working.
            const params = new URLSearchParams(window.location.search);
            const key = params.get('issue');
            if (!key)
                return;
            params.delete('issue');
            window.history.replaceState(null, '', `${window.location.pathname}${params.size > 0 ? `?${params}` : ''}`);
            const { setActiveSpace, loadBoard, openDetailPanel, showToast } = useAppStore.getState();
            try {
                const { spaceId, ...task } = await getIssue(key);
                setActiveSpace(spaceId);
                await loadBoard();
                openDetailPanel(task);
            }
            catch {
                showToast(`Issue ${key} not found`, 'error');
            }
        })();
    }, [loadSpaces]);
    // The address follows what is on screen, so that it can be shared at any moment.
    useEffect(() => useAppStore.subscribe((s, before) => {
        if (s.view === before.view && s.filters === before.filters && s.listSort === before.listSort && s.activeSpaceId === before.activeSpaceId)
            return;
        const query = writeLocation(window.location.search, { space: s.activeSpaceId, view: s.view, filters: s.filters, sort: s.listSort });
        window.history.replaceState(null, '', `${window.location.pathname}${query}`);
    }), []);
    // Global ⌘K / Ctrl+K keyboard shortcut — opens GlobalSearchModal.
    // Does NOT fire when focus is already inside a text input / textarea /
    // contenteditable that is NOT the search input itself (ADR-1 §FR-3, NFR-4).
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (!(e.key === 'k' && (e.metaKey || e.ctrlKey)))
                return;
            const target = e.target;
            const tag = target.tagName.toLowerCase();
            const isTextInput = tag === 'textarea' ||
                (tag === 'input' && target.type !== 'hidden') ||
                target.isContentEditable;
            // Allow the shortcut to fire when the focused element is the search input
            // (role="combobox") so the user can re-open without moving focus elsewhere.
            const isSearchInput = target.getAttribute('role') === 'combobox';
            if (isTextInput && !isSearchInput)
                return;
            e.preventDefault();
            openGlobalSearch();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [openGlobalSearch]);
    usePolling();
    useTaskRunsPolling();
    return (_jsxs("div", { className: "flex flex-col h-full", children: [_jsx(Header, {}), _jsxs("div", { className: "flex-1 overflow-hidden flex flex-col", children: [_jsxs("div", { className: "flex items-stretch flex-shrink-0", children: [_jsx("div", { className: "flex-1 min-w-0", children: _jsx(SpaceTabs, {}) }), _jsx(SpaceSettingsButton, {})] }), _jsx(FilterBar, {}), _jsx("div", { className: "flex-1 overflow-hidden relative", children: view === 'list' ? _jsx(IssueList, {}) : _jsx(Board, {}) })] }), _jsx(TaskDetailPanel, {}), _jsx(CreateTaskModal, {}), _jsx(AttachmentModal, {}), _jsx(MarkdownModal, {}), _jsx(SpaceModal, {}), _jsx(DeleteSpaceDialog, {}), _jsx(GlobalSearchModal, { open: isGlobalSearchOpen, onClose: closeGlobalSearch }), _jsx(EditConflictDialog, {}), _jsx(Toast, {})] }));
}
export default function App() {
    return (_jsx(ErrorBoundary, { children: _jsx(AuthGate, { children: _jsx(AppContent, {}) }) }));
}
