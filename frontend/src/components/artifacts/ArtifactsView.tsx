/**
 * The artifacts of a space, next to its board and its list: every document, what kind it is,
 * who added it and when, and how it is linked to the issues — how the issues that came from it
 * are going, the issue that made it, or nothing. Each opens its page.
 */

import React, { useEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { ArtifactIconTile, ProgressBar, SECTION_LABEL, StatusDot, doneLabel } from '@/components/artifacts/ArtifactProgress';
import { uploadArtifactFile } from '@/components/artifacts/uploadArtifactFile';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import { ARTIFACT_ACCEPT, artifactKind, formatBytes } from '@/utils/artifacts';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { getGradient, getInitial } from '@/utils/avatar';
import type { ArtifactListItem } from '@/types';

type Filter = 'all' | 'sources' | 'results' | 'unlinked';

const FILTERS: { id: Filter; label: string; matches: (a: ArtifactListItem) => boolean }[] = [
  { id: 'all', label: 'All', matches: () => true },
  { id: 'sources', label: 'Sources', matches: (a) => a.cards.total > 0 },
  { id: 'results', label: 'Results', matches: (a) => a.producer !== null },
  { id: 'unlinked', label: 'Not linked', matches: (a) => a.cards.total === 0 && a.producer === null },
];

/** How a document is linked, in the words of its row. */
export function LinkSummary({ artifact }: { artifact: ArtifactListItem }) {
  if (artifact.cards.total > 0) {
    return (
      <span className="flex items-center gap-2.5 min-w-0" data-testid="link-summary">
        <ProgressBar counts={artifact.cards.statuses} />
        <span className="text-xs text-text-secondary whitespace-nowrap">{doneLabel(artifact.cards.done, artifact.cards.total)}</span>
      </span>
    );
  }
  if (artifact.producer) {
    const { producer } = artifact;
    return (
      <span className="flex items-center gap-2 min-w-0" data-testid="link-summary">
        <span className="text-xs text-text-secondary whitespace-nowrap">Result of</span>
        <span className="inline-flex items-center gap-1.5 min-w-0 h-6 px-2.5 rounded-full bg-surface-variant text-xs font-semibold text-text-primary">
          <StatusDot statusId={producer.statusId} category={producer.category} className="w-1.5 h-1.5" />
          {producer.key && <span className="tabular-nums text-text-secondary flex-shrink-0">{producer.key}</span>}
          <span className="truncate">{producer.title}</span>
        </span>
      </span>
    );
  }
  return <span className="text-xs text-text-tertiary" data-testid="link-summary">Not linked</span>;
}

function AddedBy({ name }: { name: string }) {
  return (
    <span className="flex items-center gap-1.5 min-w-0">
      <span className={`w-4 h-4 rounded-full ${getGradient(name)} flex items-center justify-center text-[9px] font-bold text-white flex-shrink-0`} aria-hidden="true">
        {getInitial(name)}
      </span>
      <span className="text-xs text-text-secondary truncate">{name}</span>
    </span>
  );
}

export function ArtifactsView() {
  const spaceId = useAppStore((s) => s.activeSpaceId);
  const pageOpen = useAppStore((s) => s.artifactPage !== null);
  const openArtifact = useAppStore((s) => s.openArtifact);
  const canEdit = useCanEdit();
  const [listed, setListed] = useState<{ spaceId: string; artifacts: ArtifactListItem[]; used: number; truncated: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [uploading, setUploading] = useState(false);
  const [tick, setTick] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  // Again on coming back from a page: issues may have been made from it, or moved on.
  useEffect(() => {
    if (pageOpen) return undefined;
    let live = true;
    setFailed(false);
    api.listArtifacts(spaceId)
      .then((r) => { if (live) setListed({ spaceId, artifacts: r.artifacts, used: r.used, truncated: r.truncated === true }); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [spaceId, pageOpen, tick]);

  useEffect(() => { setFilter('all'); }, [spaceId]);

  const upload = async (file: File | undefined) => {
    if (!file || uploading) return;
    setUploading(true);
    try {
      if (await uploadArtifactFile(spaceId, file)) setTick((n) => n + 1);
    } finally {
      setUploading(false);
    }
  };

  const shown = listed?.spaceId === spaceId ? listed : null;
  const artifacts = shown?.artifacts ?? [];
  const visible = artifacts.filter(FILTERS.find((f) => f.id === filter)!.matches);
  const open = (artifact: ArtifactListItem) => openArtifact(artifact.id, { kind: 'artifacts' });

  return (
    // The page's margin on the scroller; the content keeps its width on a wide screen.
    <div className="h-full overflow-y-auto px-page" data-testid="artifacts-view">
      <div className="max-w-[1112px] mx-auto py-4 md:py-6 flex flex-col gap-4">
        <h1 className="sr-only">Artifacts</h1>
        {/* What to show, how much there is, and adding one */}
        <div className="flex items-center gap-2 flex-wrap">
          <div role="group" aria-label="Show" className="flex items-center gap-1.5 flex-wrap">
            {FILTERS.map(({ id, label, matches }) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                aria-pressed={filter === id}
                data-testid={`artifacts-filter-${id}`}
                // A little narrower on the phone, so that the four fit in one row inside its margin.
                className={`flex items-center gap-1.5 h-8 max-sm:min-h-touch max-sm:border-y-6 max-sm:border-transparent max-sm:bg-clip-padding px-3 md:px-3.5 rounded-full text-[13px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary press ${
                  filter === id ? 'bg-surface-variant text-text-primary' : 'text-text-secondary hover:text-text-primary hover:bg-surface-variant'
                }`}
              >
                {label}
                <span className="text-xs font-bold text-text-tertiary tabular-nums">{artifacts.filter(matches).length}</span>
              </button>
            ))}
          </div>
          <div className="flex-1" />
          {shown && (
            <span className="hidden sm:inline text-xs text-text-secondary whitespace-nowrap" data-testid="artifacts-total">
              {artifacts.length} {artifacts.length === 1 ? 'file' : 'files'} · {formatBytes(shown.used)}
            </span>
          )}
          {canEdit && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => input.current?.click()}
                aria-busy={uploading || undefined}
                aria-disabled={uploading || undefined}
                className="max-sm:min-h-touch focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-50 aria-disabled:cursor-wait"
              >
                <span className={`material-symbols-outlined text-[16px] leading-none ${uploading ? 'animate-spin' : ''}`} aria-hidden="true">{uploading ? 'progress_activity' : 'upload'}</span>
                {uploading ? 'Uploading…' : 'Upload'}
              </Button>
              <input
                ref={input}
                type="file"
                accept={ARTIFACT_ACCEPT}
                className="hidden"
                tabIndex={-1}
                aria-label="Upload an artifact"
                data-testid="artifacts-upload-input"
                onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }}
              />
            </>
          )}
        </div>
        <p role="status" className="sr-only">{uploading ? 'Uploading…' : ''}</p>

        {failed && !shown ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
            <p className="text-sm text-text-secondary">The artifacts of this space could not be loaded.</p>
            <Button variant="secondary" size="sm" className="max-sm:min-h-touch" onClick={() => setTick((n) => n + 1)}>Try again</Button>
          </div>
        ) : !shown ? (
          <div role="status" className="h-48 rounded-card bg-surface-variant/60 animate-pulse"><span className="sr-only">Loading artifacts</span></div>
        ) : artifacts.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center" data-testid="artifacts-empty">
            <span className="material-symbols-outlined text-[32px] leading-none text-text-tertiary" aria-hidden="true">folder_open</span>
            <p className="text-sm font-medium text-text-primary">No artifacts in this space yet</p>
            <p className="text-xs text-text-secondary max-w-[48ch]">A plan, a design or a report: upload one, or let an agent publish it. Issues can come from it, and it shows how they are going.</p>
          </div>
        ) : visible.length === 0 ? (
          <p className="py-12 text-center text-sm text-text-secondary">None of these.</p>
        ) : (
          <>
            {/* Desktop: a table */}
            <div className="hidden md:block rounded-card bg-surface shadow-card overflow-hidden">
              <table className="w-full table-fixed text-left">
                <thead>
                  <tr className={`border-b border-border ${SECTION_LABEL}`}>
                    <th scope="col" className="px-4 py-3 font-semibold">File</th>
                    <th scope="col" className="w-[34%] px-4 py-3 font-semibold">Linked issues</th>
                    <th scope="col" className="w-[14%] px-4 py-3 font-semibold">Added by</th>
                    <th scope="col" className="w-[13%] px-4 py-3 font-semibold">Added</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((artifact) => (
                    <tr
                      key={artifact.id}
                      onClick={() => open(artifact)}
                      data-testid="artifact-row"
                      className="border-b border-border-subtle last:border-b-0 cursor-pointer hover:bg-surface-sunken transition-colors duration-fast"
                    >
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-3 min-w-0">
                          <ArtifactIconTile name={artifact.name} />
                          <span className="min-w-0">
                            {/* The row opens on a click anywhere; the keyboard opens it from its name. */}
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); open(artifact); }}
                              className="block max-w-full text-[13.5px] font-bold text-text-primary truncate text-left rounded-xs focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              {artifact.name}
                            </button>
                            <span className="block text-[11px] text-text-tertiary">{artifactKind(artifact)}</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3"><LinkSummary artifact={artifact} /></td>
                      <td className="px-4 py-3"><AddedBy name={artifact.createdBy} /></td>
                      <td className="px-4 py-3 text-xs text-text-secondary whitespace-nowrap">
                        <time dateTime={artifact.createdAt} title={formatTimestamp(artifact.createdAt)}>{formatRelativeTime(artifact.createdAt)}</time>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone: a list */}
            <ul className="md:hidden flex flex-col gap-card-stack" aria-label="Artifacts">
              {visible.map((artifact) => (
                <li key={artifact.id}>
                  <button
                    type="button"
                    onClick={() => open(artifact)}
                    data-testid="artifact-item"
                    className="w-full max-sm:min-h-touch flex flex-col gap-2.5 px-card-x py-card-y rounded-card bg-surface shadow-card text-left hover:bg-surface-sunken focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-fast"
                  >
                    <span className="flex items-center gap-3 min-w-0 w-full">
                      <ArtifactIconTile name={artifact.name} />
                      <span className="min-w-0">
                        <span className="block text-[14.5px] font-bold tracking-[-0.01em] text-text-primary truncate">{artifact.name}</span>
                        <span className="block text-[11px] text-text-tertiary truncate">
                          {artifactKind(artifact)} · {artifact.createdBy}, {formatRelativeTime(artifact.createdAt)}
                        </span>
                      </span>
                    </span>
                    <LinkSummary artifact={artifact} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {shown?.truncated && <p className="text-xs text-text-tertiary text-center">The newest {artifacts.length}. Older ones are not listed.</p>}
      </div>
    </div>
  );
}
