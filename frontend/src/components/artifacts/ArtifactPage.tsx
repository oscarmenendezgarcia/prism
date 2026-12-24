/**
 * The page of an artifact: the document across the screen, and beside it the issues it is linked
 * to. On a phone the document takes the whole screen, and the issues are in a sheet that a bar at
 * the bottom opens. Its back button goes where it was opened from: the library, the board, or the
 * issue whose detail opened it.
 */

import React, { useEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { ArtifactViewer } from '@/components/artifacts/ArtifactViewer';
import { ArtifactLinks, linksSummary } from '@/components/artifacts/ArtifactLinks';
import { ArtifactVersions, ReplacedNotice } from '@/components/artifacts/ArtifactVersions';
import { ArtifactIconTile, ProgressBar, StatusDot } from '@/components/artifacts/ArtifactProgress';
import { BottomSheet } from '@/components/shared/BottomSheet';
import { Button } from '@/components/shared/Button';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import { countByStatus, publishedLine } from '@/utils/artifacts';
import type { ArtifactCard, ArtifactDetail, ArtifactOrigin } from '@/types';

// 36px to the thumb on a phone, 32px on a desktop.
const ICON_BUTTON = 'h-9 w-9 md:h-8 md:w-8 max-sm:touch-hit flex items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant hover:text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press flex-shrink-0';

/** What the back button says. */
function backLabel(origin: ArtifactOrigin): string {
  if (origin.kind === 'artifacts') return 'Artifacts';
  if (origin.kind === 'board') return 'Board';
  return origin.task.key ?? 'Issue';
}

/** The issue the page was opened from, if any: its row says «You came from here». */
function cameFromOf(origin: ArtifactOrigin): string | null {
  if (origin.kind === 'board') return origin.taskId;
  if (origin.kind === 'issue') return origin.task.id;
  return null;
}

/**
 * Who gets the keyboard back when the page closes towards the board or the library. Kept across
 * the page giving way to an issue and coming back, which is not an opening of its own.
 */
let opener: HTMLElement | null = null;

export function ArtifactPage(): React.ReactElement | null {
  const page = useAppStore((s) => s.artifactPage);
  const spaceId = useAppStore((s) => s.activeSpaceId);
  const createOpen = useAppStore((s) => s.createModalOpen);
  const canEdit = useCanEdit();
  const [artifact, setArtifact] = useState<ArtifactDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLDivElement>(null);

  const id = page?.id ?? null;

  useEffect(() => {
    if (!id) return undefined;
    setFailed(false);
    let live = true;
    api.getArtifact(spaceId, id)
      .then((detail) => { if (live) setArtifact(detail); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [spaceId, id, reload]);

  // An issue made from it while the page was open belongs in its list.
  const wasCreating = useRef(createOpen);
  useEffect(() => {
    if (wasCreating.current && !createOpen) setReload((n) => n + 1);
    wasCreating.current = createOpen;
  }, [createOpen]);

  // Opening: the keyboard comes into the page. Closing towards the board or the library: back
  // to what opened it. Towards an issue, its detail takes the keyboard itself.
  const open = page !== null;
  useEffect(() => {
    if (!open) return undefined;
    const active = document.activeElement;
    if (active instanceof HTMLElement && !active.closest('[role="dialog"]')) opener = active;
    requestAnimationFrame(() => container.current?.focus());
    return () => {
      const { artifactPage, detailTask } = useAppStore.getState();
      if (!artifactPage && !detailTask && opener?.isConnected) opener.focus();
    };
  }, [open]);

  useEffect(() => { setSheetOpen(false); }, [id]);
  useEffect(() => { if (!open) setArtifact(null); }, [open]);

  useFocusTrap(container, open && !sheetOpen);

  // Escape goes back, unless something on top of the page — a sheet, a modal — is the one to close.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const above = [...document.querySelectorAll('[aria-modal="true"]')].some((el) => el !== container.current);
      if (above) return;
      useAppStore.getState().closeArtifact();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!page) return null;

  const { closeArtifact, openDetailPanel, openArtifact, openCreateFromArtifact } = useAppStore.getState();
  const shown = artifact && artifact.id === page.id ? artifact : null;
  const cameFrom = cameFromOf(page.origin);

  const openIssue = (card: ArtifactCard) => {
    setSheetOpen(false);
    openDetailPanel({ id: card.id, key: card.key ?? undefined, title: card.title, statusId: card.statusId, category: card.category, type: 'chore', createdAt: '', updatedAt: '' });
  };
  const newIssue = () => {
    if (!shown) return;
    setSheetOpen(false);
    openCreateFromArtifact(shown);
  };
  const readDocument = () => {
    // Until there is a frame, what is in its place: that it loads, or that it could not.
    const frame = main.current?.querySelector<HTMLIFrameElement>('iframe[data-testid="artifact-frame"]');
    (frame ?? main.current)?.focus();
  };

  const openAnother = (next: string) => {
    setSheetOpen(false);
    openArtifact(next, page.origin);
    // What was pressed goes away with the document it was in, and the page takes the keyboard once
    // the sheet no longer holds it.
    requestAnimationFrame(() => container.current?.focus());
  };

  const links = shown && (
    <div className="flex flex-col gap-6">
      <ArtifactLinks artifact={shown} cameFrom={cameFrom} onOpenIssue={openIssue} onOpenArtifact={openAnother} />
      <ArtifactVersions artifact={shown} canEdit={canEdit} onOpen={openAnother} onRefused={() => setReload((n) => n + 1)} />
    </div>
  );
  const newIssueButton = canEdit && shown && (
    <Button variant="secondary" size="sm" className="max-sm:touch-hit" onClick={newIssue} data-testid="artifact-new-issue">
      <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">add</span>
      New issue from this document
    </Button>
  );
  const summary = shown && linksSummary(shown);

  return (
    <div
      ref={container}
      role="dialog"
      aria-modal="true"
      aria-labelledby="artifact-page-title"
      tabIndex={-1}
      inert={sheetOpen || undefined}
      data-testid="artifact-page"
      className="fixed inset-0 z-[100] flex flex-col bg-background outline-none animate-fade-in-up"
    >
      {/* ── Top bar ── */}
      <header className="flex items-center gap-2 md:gap-3 h-14 px-2 md:px-5 border-b border-border-subtle bg-background flex-shrink-0">
        <button
          type="button"
          onClick={closeArtifact}
          data-testid="artifact-back"
          className="inline-flex items-center gap-1.5 h-9 max-sm:touch-hit px-3 rounded-full text-sm font-semibold text-text-secondary hover:bg-surface-variant hover:text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press flex-shrink-0"
        >
          <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">arrow_back</span>
          <span className={page.origin.kind === 'issue' ? 'tabular-nums' : ''}><span className="sr-only">Back to </span>{backLabel(page.origin)}</span>
        </button>
        <span className="hidden md:block w-px h-5 bg-border flex-shrink-0" aria-hidden="true" />
        {shown && <ArtifactIconTile name={shown.name} className="hidden md:flex w-7 h-7" />}
        <div className="min-w-0 flex-1 flex items-baseline gap-2">
          <h1 id="artifact-page-title" className="text-[14.5px] md:text-base font-extrabold tracking-[-0.015em] text-text-primary truncate">{shown?.name ?? 'Artifact'}</h1>
          {shown && <span className="hidden md:block text-xs text-text-tertiary truncate">{publishedLine(shown)}</span>}
        </div>
        {shown?.view === 'html' && (
          <button type="button" onClick={readDocument} aria-label="Read the document" title="Read the document" className={ICON_BUTTON}>
            <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">visibility</span>
          </button>
        )}
        {shown && (
          <a
            href={api.artifactContentUrl(spaceId, shown.id)}
            download={shown.name}
            aria-label={`Download ${shown.name}`}
            title="Download"
            className={ICON_BUTTON}
          >
            <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">download</span>
          </a>
        )}
      </header>

      {/* ── The document, and the issues beside it ── */}
      <div className="flex-1 min-h-0 flex">
        <div ref={main} tabIndex={-1} className="flex-1 min-w-0 min-h-0 flex flex-col outline-none">
          {failed ? (
            <div role="alert" className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center">
              <span className="material-symbols-outlined text-[32px] leading-none text-text-tertiary" aria-hidden="true">error</span>
              <p className="text-sm text-text-secondary">This artifact could not be opened. It may have been deleted.</p>
              <Button variant="secondary" size="sm" className="max-sm:touch-hit" onClick={() => setReload((n) => n + 1)}>Try again</Button>
            </div>
          ) : shown ? (
            <>
              <ReplacedNotice artifact={shown} onOpen={openAnother} />
              <div className="flex-1 min-h-0"><ArtifactViewer spaceId={spaceId} artifact={shown} /></div>
            </>
          ) : (
            <div role="status" className="h-full animate-pulse bg-surface-variant/60"><span className="sr-only">Loading the artifact</span></div>
          )}
        </div>

        {shown && (
          <aside className="hidden lg:flex flex-col w-[380px] flex-shrink-0 border-l border-border-subtle bg-background" aria-label="Issues and versions">
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-5">{links}</div>
            {newIssueButton && <div className="px-5 py-3 border-t border-border-subtle flex-shrink-0">{newIssueButton}</div>}
          </aside>
        )}
      </div>

      {/* ── Phone: a bar that opens the issues ── */}
      {shown && summary && (
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          data-testid="artifact-links-bar"
          className="lg:hidden flex items-center gap-3 max-sm:touch-hit px-4 py-3 bg-surface shadow-sheet rounded-t-sheet text-left flex-shrink-0 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          {shown.cards.total === 0 && shown.producer && <StatusDot statusId={shown.producer.statusId} category={shown.producer.category} />}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-text-primary truncate">{summary.title}</span>
            <span className="block text-[11px] text-text-tertiary truncate">{summary.detail}</span>
          </span>
          {shown.cards.total > 0 && <ProgressBar counts={countByStatus(shown.cards.tasks)} width="w-[72px]" />}
          <span className="material-symbols-outlined text-[20px] leading-none text-text-secondary flex-shrink-0" aria-hidden="true">expand_less</span>
        </button>
      )}

      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} label="Issues and versions">
        <div className="px-4 pt-2 pb-4">{links}</div>
        {newIssueButton && <div className="px-4 pb-4">{newIssueButton}</div>}
      </BottomSheet>
    </div>
  );
}
