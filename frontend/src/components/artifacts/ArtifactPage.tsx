/**
 * The page of an artifact: the document across the screen, and beside it the issues it is linked
 * to. On a phone the document takes the whole screen, and the issues are in a sheet that a bar at
 * the bottom opens. Its back button goes where it was opened from: the library, the board, or the
 * issue whose detail opened it. A video and an audio have another shape, with the same in it: VideoRoom
 * and AudioRoom.
 *
 * While it is open, its issues, their progress and its versions follow what others do. The
 * document stays as it was opened: a new version is announced, and opened by whoever wants it.
 * When someone deletes the document, the page says so in its place.
 */

import React, { useEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { ArtifactViewer } from '@/components/artifacts/ArtifactViewer';
import { ArtifactLinks, linksSummary } from '@/components/artifacts/ArtifactLinks';
import { DeleteArtifactButton, DeleteArtifactDialog } from '@/components/artifacts/DeleteArtifactDialog';
import { ArtifactVersions, ReplacedNotice } from '@/components/artifacts/ArtifactVersions';
import { AudioRoom } from '@/components/artifacts/AudioRoom';
import { VideoRoom } from '@/components/artifacts/VideoRoom';
import { ArtifactIconTile, ProgressBar, StatusDot } from '@/components/artifacts/ArtifactProgress';
import { BottomSheet } from '@/components/shared/BottomSheet';
import { Button } from '@/components/shared/Button';
import { BAR_BUTTON, BAR_BUTTON_QUIET, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useMediaQuery, WIDE_LAYOUT } from '@/hooks/useMediaQuery';
import { usePolled } from '@/hooks/usePolled';
import { useVisibleArea } from '@/hooks/useVisibleArea';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import { isUnderDialog } from '@/utils/dialogs';
import { countByStatus, publishedLine, taskOfCard } from '@/utils/artifacts';
import { closeAsking, goAsking } from '@/utils/unsent';
import type { ArtifactCard, ArtifactOrigin } from '@/types';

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
  const [sheetAsked, setSheetAsked] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLDivElement>(null);

  const id = page?.id ?? null;

  const { data: shown, failed, gone, refresh } = usePolled(id && `${spaceId}/${id}`, (etag) => api.getArtifact(spaceId, id!, etag));

  const isVideo = shown?.view === 'video';
  const isAudio = shown?.view === 'audio';
  // With room, the details of a video are beside it, and not in a sheet.
  const beside = useMediaQuery(WIDE_LAYOUT) && isVideo;
  // Deleted by someone, there is nothing for the sheet to show.
  const sheetOpen = sheetAsked && shown !== null && !beside;

  // Whether it was already an old version when it was opened, or was replaced while it was read.
  const [opened, setOpened] = useState<{ id?: string; old: boolean }>({ old: false });
  if (opened.id !== shown?.id) setOpened({ id: shown?.id, old: shown?.replacedBy != null });

  // An issue made from it while the page was open belongs in its list.
  const wasCreating = useRef(createOpen);
  useEffect(() => {
    if (wasCreating.current && !createOpen) refresh();
    wasCreating.current = createOpen;
  }, [createOpen, refresh]);

  // Opening: the keyboard comes into the page. Closing towards the board or the library: back
  // to what opened it. Towards an issue, its detail takes the keyboard itself.
  const open = page !== null;
  useEffect(() => {
    if (!open) return undefined;
    requestAnimationFrame(() => {
      // By now a dialog it was opened from, such as the search, has given the keyboard back.
      const active = document.activeElement;
      if (active instanceof HTMLElement && !active.closest('[role="dialog"]')) opener = active;
      container.current?.focus();
    });
    return () => {
      const { artifactPage, detailTask } = useAppStore.getState();
      if (!artifactPage && !detailTask && opener?.isConnected) opener.focus();
    };
  }, [open]);

  useEffect(() => { setSheetAsked(false); setDeleteOpen(false); }, [id]);

  useFocusTrap(container, open && !sheetOpen);
  // A note is written under its video: both fit in what the keyboard leaves.
  useVisibleArea(container, open && (isVideo || isAudio));

  // Escape goes back, unless something on top of the page — a sheet, a modal — is the one to close.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      // Of a field that has its own use for it, or of the full screen of a video.
      if (e.key !== 'Escape' || (e.target as HTMLElement).closest?.('[data-escape-local]') || document.fullscreenElement) return;
      if (isUnderDialog(container.current)) return;
      closeAsking(document, useAppStore.getState().closeArtifact);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!page) return null;

  const { closeArtifact, openDetailPanel, openArtifact, openCreateFromArtifact } = useAppStore.getState();
  const cameFrom = cameFromOf(page.origin);

  const openIssue = (card: ArtifactCard) => goAsking(() => {
    setSheetAsked(false);
    openDetailPanel(taskOfCard(card));
  });
  const newIssue = () => {
    if (!shown) return;
    setSheetAsked(false);
    openCreateFromArtifact(shown);
  };
  const readDocument = () => {
    // Until there is a frame, what is in its place: that it loads, or that it could not.
    const frame = main.current?.querySelector<HTMLIFrameElement>('iframe[data-testid="artifact-frame"]');
    (frame ?? main.current)?.focus();
  };

  const onDeleted = () => {
    // Whoever left the page meanwhile is not moved from where they went.
    if (useAppStore.getState().artifactPage?.id === page.id) closeArtifact();
  };

  const openAnother = (next: string) => goAsking(() => {
    setSheetAsked(false);
    openArtifact(next, page.origin);
    // What was pressed goes away with the document it was in, and the page takes the keyboard once
    // the sheet no longer holds it.
    requestAnimationFrame(() => container.current?.focus());
  });

  const links = shown && (
    <div className="flex flex-col gap-6">
      <ArtifactLinks artifact={shown} cameFrom={cameFrom} onOpenIssue={openIssue} onOpenArtifact={openAnother} />
      <ArtifactVersions artifact={shown} canEdit={canEdit} onOpen={openAnother} onRefused={refresh} />
    </div>
  );
  const newIssueButton = canEdit && shown && (
    <Button variant="secondary" size="sm" className="max-sm:touch-hit" onClick={newIssue} data-testid="artifact-new-issue">
      <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">add</span>
      New issue from this {isVideo ? 'video' : isAudio ? 'audio' : 'document'}
    </Button>
  );
  const summary = shown && linksSummary(shown);

  const back = (
    <button
      type="button"
      onClick={() => closeAsking(document, closeArtifact)}
      data-testid="artifact-back"
      className={`${BAR_BUTTON} px-3 ${BAR_BUTTON_QUIET}`}
    >
      <span className={BAR_ICON} aria-hidden="true">arrow_back</span>
      <span className={page.origin.kind === 'issue' ? 'tabular-nums' : ''}><span className="sr-only">Back to </span>{backLabel(page.origin)}</span>
    </button>
  );
  const actions = shown && (
    <>
      <a
        href={api.artifactContentUrl(spaceId, shown.id)}
        download={shown.name}
        aria-label={`Download ${shown.name}`}
        title="Download"
        className={`${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_QUIET}`}
      >
        <span className={BAR_ICON} aria-hidden="true">download</span>
      </a>
      {shown.canDelete && <DeleteArtifactButton name={shown.name} onClick={() => setDeleteOpen(true)} />}
    </>
  );

  /** What a video and an audio have alike. */
  const room = shown && {
    spaceId,
    artifact: shown,
    page: container,
    wasOld: opened.old,
    back,
    actions,
    links: <>{links}{newIssueButton && <div>{newIssueButton}</div>}</>,
    onOpenVersion: openAnother,
    onAnswered: refresh,
  };

  return (
    <div
      ref={container}
      role="dialog"
      aria-modal="true"
      aria-labelledby="artifact-page-title"
      tabIndex={-1}
      inert={sheetOpen || undefined}
      data-testid="artifact-page"
      className="fixed inset-x-0 top-in-sight h-[var(--visible-height,100%)] z-[100] flex flex-col bg-background outline-none animate-fade-in-up"
    >
      {/* The key, their own: the dialog that deletes it, beside them, goes by the id. */}
      {isAudio && room ? <AudioRoom key={`audio-${shown.id}`} {...room} /> : isVideo && room ? (
        <VideoRoom key={`video-${shown.id}`} {...room} beside={beside} detailsOpen={sheetAsked} onDetails={setSheetAsked} />
      ) : (
        <>
          {/* ── Top bar ── */}
          <header className="flex items-center gap-2 md:gap-3 h-header px-2 md:px-5 border-b border-border-subtle bg-background flex-shrink-0">
            {back}
            <span className="hidden md:block w-px h-5 bg-border flex-shrink-0" aria-hidden="true" />
            {shown && <ArtifactIconTile name={shown.name} className="hidden md:flex w-7 h-7" />}
            <div className="min-w-0 flex-1 flex items-baseline gap-2">
              <h1 id="artifact-page-title" className="text-[14.5px] md:text-base font-extrabold tracking-[-0.015em] text-text-primary truncate">{shown?.name ?? 'Artifact'}</h1>
              {shown && <span className="hidden md:block text-xs text-text-tertiary truncate">{publishedLine(shown)}</span>}
            </div>
            {shown?.view === 'html' && (
              <button type="button" onClick={readDocument} aria-label="Read the document" title="Read the document" className={`${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_QUIET}`}>
                <span className={BAR_ICON} aria-hidden="true">visibility</span>
              </button>
            )}
            {actions}
          </header>

          {/* ── The document, and the issues beside it ── */}
          <div className="flex-1 min-h-0 flex">
            <div ref={main} tabIndex={-1} className="flex-1 min-w-0 min-h-0 flex flex-col outline-none">
              {gone ? (
                <div role="alert" className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center" data-testid="artifact-gone">
                  <span className="material-symbols-outlined text-[32px] leading-none text-text-tertiary" aria-hidden="true">delete</span>
                  <p className="text-sm text-text-secondary">This artifact was deleted. It is no longer in Prism.</p>
                  <Button variant="secondary" size="sm" className="max-sm:touch-hit" onClick={closeArtifact}>Back to {backLabel(page.origin)}</Button>
                </div>
              ) : failed ? (
                <div role="alert" className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center">
                  <span className="material-symbols-outlined text-[32px] leading-none text-text-tertiary" aria-hidden="true">error</span>
                  <p className="text-sm text-text-secondary">This artifact could not be opened. Check the connection.</p>
                  <Button variant="secondary" size="sm" className="max-sm:touch-hit" onClick={refresh}>Try again</Button>
                </div>
              ) : shown ? (
                <>
                  {opened.old && <ReplacedNotice artifact={shown} onOpen={openAnother} />}
                  <div className="flex-1 min-h-0"><ArtifactViewer spaceId={spaceId} artifact={shown} /></div>
                  {!opened.old && <ReplacedNotice artifact={shown} arrived onOpen={openAnother} />}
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
              onClick={() => setSheetAsked(true)}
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

          <BottomSheet open={sheetOpen} onClose={() => setSheetAsked(false)} label="Issues and versions">
            <div className="px-4 pt-2 pb-4">{links}</div>
            {newIssueButton && <div className="px-4 pb-4">{newIssueButton}</div>}
          </BottomSheet>
        </>
      )}

      {shown && <DeleteArtifactDialog key={shown.id} artifact={shown} open={deleteOpen} onClose={() => setDeleteOpen(false)} onDeleted={onDeleted} />}
    </div>
  );
}
