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
import { FilterBar } from '@/components/layout/FilterBar';
import { IssueList } from '@/components/list/IssueList';
import { Board } from '@/components/board/Board';
import { TaskDetailPanel } from '@/components/board/TaskDetailPanel';
import { ArtifactsView } from '@/components/artifacts/ArtifactsView';
import { ArtifactPage } from '@/components/artifacts/ArtifactPage';
import { CreateTaskModal } from '@/components/modals/CreateTaskModal';
import { AttachmentModal } from '@/components/modals/AttachmentModal';
import { MarkdownModal } from '@/components/modals/MarkdownModal';
import { ManualCopyModal } from '@/components/modals/ManualCopyModal';
import { SpaceModal } from '@/components/modals/SpaceModal';
import { DeleteSpaceDialog } from '@/components/modals/DeleteSpaceDialog';
import { DeleteTaskDialog } from '@/components/modals/DeleteTaskDialog';
import { GlobalSearchModal } from '@/components/modals/GlobalSearchModal';
import { EditConflictDialog } from '@/components/modals/EditConflictDialog';
import { Toast } from '@/components/shared/Toast';
import { AuthGate } from '@/components/auth/AuthGate';
import { useAppStore } from '@/stores/useAppStore';
import { usePolling } from '@/hooks/usePolling';
import { useTheme } from '@/hooks/useTheme';
import { getIssue } from '@/api/client';
import { readLocation, writeLocation } from '@/utils/issueFilters';

/** React Error Boundary to prevent white-screen crashes. */
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-4 p-8 text-center">
          <span className="material-symbols-outlined text-5xl text-error" aria-hidden="true">
            error
          </span>
          <h1 className="text-xl font-semibold text-text-primary">Something went wrong</h1>
          <p className="text-sm text-text-secondary max-w-md">
            {this.state.error?.message ?? 'An unexpected error occurred.'}
          </p>
          <button
            className="px-4 py-2 bg-primary text-white rounded-md text-sm font-medium hover:bg-primary-hover"
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const loadSpaces           = useAppStore((s) => s.loadSpaces);
  const isGlobalSearchOpen     = useAppStore((s) => s.isGlobalSearchOpen);
  const openGlobalSearch       = useAppStore((s) => s.openGlobalSearch);
  const closeGlobalSearch      = useAppStore((s) => s.closeGlobalSearch);
  const view                   = useAppStore((s) => s.view);

  useEffect(() => {
    // A link keeps the space, the view, the filters and the order.
    const { space, view: linkedView, filters, sort } = readLocation(window.location.search);
    // Not kept as the last space used until it is known to exist.
    useAppStore.setState({ ...(space && { activeSpaceId: space }), view: linkedView, filters, listSort: sort });

    void (async () => {
      await loadSpaces({ pickStart: window.location.search === '' });
      const now = useAppStore.getState();
      if (space && now.spaces.length > 0 && !now.spaces.some((s) => s.id === space)) now.showToast('The space in that link does not exist', 'error');
      // A link to an issue, such as /?issue=WEB-142. Old keys keep working.
      const params = new URLSearchParams(window.location.search);
      const key = params.get('issue');
      if (!key) return;
      params.delete('issue');
      window.history.replaceState(null, '', `${window.location.pathname}${params.size > 0 ? `?${params}` : ''}`);
      const { setActiveSpace, loadBoard, openDetailPanel, showToast } = useAppStore.getState();
      try {
        const { spaceId, ...task } = await getIssue(key);
        setActiveSpace(spaceId);
        await loadBoard();
        openDetailPanel(task);
      } catch {
        showToast(`Issue ${key} not found`, 'error');
      }
    })();
  }, [loadSpaces]);

  // The address follows what is on screen, so that it can be shared at any moment.
  useEffect(() => useAppStore.subscribe((s, before) => {
    if (s.view === before.view && s.filters === before.filters && s.listSort === before.listSort && s.activeSpaceId === before.activeSpaceId) return;
    const query = writeLocation(window.location.search, { space: s.activeSpaceId, view: s.view, filters: s.filters, sort: s.listSort });
    window.history.replaceState(null, '', `${window.location.pathname}${query}`);
  }), []);

  // Global ⌘K / Ctrl+K keyboard shortcut — opens GlobalSearchModal.
  // Does NOT fire when focus is already inside a text input / textarea /
  // contenteditable that is NOT the search input itself (ADR-1 §FR-3, NFR-4).
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.key === 'k' && (e.metaKey || e.ctrlKey))) return;

      const target = e.target as HTMLElement;
      const tag    = target.tagName.toLowerCase();
      const isTextInput =
        tag === 'textarea' ||
        (tag === 'input' && (target as HTMLInputElement).type !== 'hidden') ||
        target.isContentEditable;

      // Allow the shortcut to fire when the focused element is the search input
      // (role="combobox") so the user can re-open without moving focus elsewhere.
      const isSearchInput = target.getAttribute('role') === 'combobox';

      if (isTextInput && !isSearchInput) return;

      e.preventDefault();
      openGlobalSearch();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openGlobalSearch]);

  usePolling();

  return (
    <div className="flex flex-col h-full">
      <Header />

      <div className="flex-1 overflow-hidden flex flex-col">
        <SpaceTabs />
        <FilterBar />
        <div className="flex-1 overflow-hidden relative">
          {view === 'list' ? <IssueList /> : view === 'artifacts' ? <ArtifactsView /> : <Board />}
        </div>
      </div>

      {/* Task detail panel — z-50, above board (z-0/10), below modals (z-60+).
          Rendered at App root so it overlays the full viewport without being
          inside any scrollable column container. ADR-1 (task-detail-edit) §3.4. */}
      <TaskDetailPanel />
      {/* The page of an artifact: over the board, the list or the library, in place of the detail. */}
      <ArtifactPage />

      <CreateTaskModal />
      <AttachmentModal />
      <MarkdownModal />
      <ManualCopyModal />
      <SpaceModal />
      <DeleteSpaceDialog />
      <DeleteTaskDialog />
      <GlobalSearchModal open={isGlobalSearchOpen} onClose={closeGlobalSearch} />
      <EditConflictDialog />

      <Toast />
    </div>
  );
}

export default function App() {
  // Whatever is on screen, 'system' goes on following the device.
  useTheme();
  return (
    <ErrorBoundary>
      <AuthGate>
        <AppContent />
      </AuthGate>
    </ErrorBoundary>
  );
}
