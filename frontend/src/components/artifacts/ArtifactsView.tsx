/**
 * The artifacts of a space, next to its board and its list: every document, what kind it is,
 * who added it and when, and how it is linked to the issues — how the issues that came from it
 * are going, the issue that made it, or nothing. They are found by their words and by their kind.
 * Each opens its page. It follows what others do while it is on screen.
 */

import React, { useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { DeleteArtifactButton, DeleteArtifactDialog } from '@/components/artifacts/DeleteArtifactDialog';
import { ProgressBar, SECTION_LABEL, StatusDot, doneLabel } from '@/components/artifacts/ArtifactProgress';
import { ArtifactTile, ROW_STILL } from '@/components/artifacts/VideoStill';
import { Marked } from '@/components/artifacts/Marked';
import { UploadButton } from '@/components/artifacts/UploadButton';
import { uploadArtifactFile } from '@/components/artifacts/uploadArtifactFile';
import { BAR_ICON } from '@/components/shared/barButton';
import { useKeepPlace } from '@/hooks/useKeepPlace';
import { usePolled } from '@/hooks/usePolled';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import { artifactKind, formatBytes } from '@/utils/artifacts';
import { findArtifacts, wordsOf } from '@/utils/findArtifacts';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { getGradient, getInitial } from '@/utils/avatar';
import { isTouch } from '@/utils/platform';
import { keepFieldFocus } from '@/utils/touch';
import type { ArtifactListItem } from '@/types';

type Filter = 'all' | 'documents' | 'videos' | 'images' | 'audio';

const FILTERS: { id: Filter; label: string; matches: (a: ArtifactListItem) => boolean }[] = [
  { id: 'all', label: 'All', matches: () => true },
  { id: 'documents', label: 'Documents', matches: (a) => !['video', 'image', 'audio'].includes(a.view) },
  { id: 'videos', label: 'Videos', matches: (a) => a.view === 'video' },
  { id: 'images', label: 'Images', matches: (a) => a.view === 'image' },
  { id: 'audio', label: 'Audio', matches: (a) => a.view === 'audio' },
];

/** How a document is linked, in the words of its row. While looking, first the issue that made it: it may be why it was found. */
export function LinkSummary({ artifact, words }: { artifact: ArtifactListItem; words: string[] }) {
  const isSearching = words.length > 0;
  if (artifact.cards.total > 0 && !(isSearching && artifact.producer)) {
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
        <span className={`inline-flex gap-1.5 min-w-0 px-2.5 bg-surface-variant text-xs font-semibold text-text-primary ${isSearching ? 'items-baseline py-1 rounded-note' : 'items-center h-6 rounded-full'}`}>
          <StatusDot statusId={producer.statusId} category={producer.category} className="w-1.5 h-1.5" />
          {producer.key && <span className="tabular-nums text-text-secondary flex-shrink-0"><Marked text={producer.key} words={words} /></span>}
          <span className={isSearching ? 'line-clamp-2' : 'truncate'}><Marked text={producer.title} words={words} /></span>
        </span>
      </span>
    );
  }
  return <span className="text-xs text-text-tertiary" data-testid="link-summary">Not linked</span>;
}

function AddedBy({ name, words }: { name: string; words: string[] }) {
  return (
    <span className="flex items-center gap-1.5 min-w-0">
      <span className={`w-4 h-4 rounded-full ${getGradient(name)} flex items-center justify-center text-[9px] font-bold text-white flex-shrink-0`} aria-hidden="true">
        {getInitial(name)}
      </span>
      <span className="text-xs text-text-secondary truncate"><Marked text={name} words={words} /></span>
    </span>
  );
}

export function ArtifactsView() {
  const spaceId = useAppStore((s) => s.activeSpaceId);
  const pageOpen = useAppStore((s) => s.artifactPage !== null);
  const openArtifact = useAppStore((s) => s.openArtifact);
  const searchEverySpace = useAppStore((s) => s.searchEverySpace);
  const canEdit = useCanEdit();
  const spaceName = useAppStore((s) => s.spaces.find((space) => space.id === s.activeSpaceId)?.name);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<Filter>('all');
  const [progress, setProgress] = useState<number | null>(null);
  // The one to delete stays while its dialog goes away.
  const [doomed, setDoomed] = useState<ArtifactListItem | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const allKinds = useRef<HTMLButtonElement>(null);

  // The page of one covers it. Again on coming back: issues may have been made from it, or moved on.
  const { data: shown, failed, refresh } = usePolled(spaceId, (etag) => api.listArtifacts(spaceId, undefined, etag), { paused: pageOpen });

  useEffect(() => { setQuery(''); setChosen('all'); }, [spaceId]);

  const upload = async (file: File) => {
    setProgress(0);
    try {
      if (await uploadArtifactFile(spaceId, file, undefined, setProgress)) refresh();
    } finally {
      setProgress(null);
    }
  };

  const artifacts = shown?.artifacts ?? [];
  const isEmpty = shown?.artifacts.length === 0;
  const someToDelete = artifacts.some((a) => a.canDelete);
  // Where there are videos or audio every icon takes the room of a picture, so that the names stay in line.
  const tile = artifacts.some((a) => a.view === 'video' || a.view === 'audio') ? ROW_STILL : undefined;
  // What is typed shows at once; a long list may follow a moment later.
  const lookedFor = useDeferredValue(query);
  const words = wordsOf(lookedFor);
  const found = findArtifacts(artifacts, words);
  // All, and the kinds there are: with only one, there is nothing to choose.
  const kinds = FILTERS.filter(({ matches }) => artifacts.some(matches));
  const offered = kinds.length > 2 ? kinds : [];
  const filter = offered.find(({ id }) => id === chosen) ?? FILTERS[0];
  // The last one of the kind shown went away: when there is another, it does not come back to it.
  if (shown && filter.id !== chosen) setChosen(filter.id);
  const visible = found.filter(filter.matches);
  useKeepPlace(root, visible.map((a) => a.id).join(','));
  // What is looked for starts at its top, whatever place was kept.
  useLayoutEffect(() => { if (root.current) root.current.scrollTop = 0; }, [lookedFor, filter.id]);
  const clear = () => { setQuery(''); field.current?.focus(); };
  const open = (artifact: ArtifactListItem) => openArtifact(artifact.id, { kind: 'artifacts' });

  return (
    // The page's margin on the scroller; the content keeps its width on a wide screen.
    <div ref={root} role="region" aria-label="Artifacts" tabIndex={-1} className="h-full overflow-y-auto [scrollbar-gutter:stable] px-page focus:outline-hidden" data-testid="artifacts-view">
      <div className="max-w-[1112px] mx-auto py-4 md:py-6 flex flex-col gap-4">
        <h1 className="sr-only">Artifacts</h1>
        {/* Finding one, how much there is, and adding one: in sight however far down the list is. What the
            keyboard goes to in the list stops below it, with a scroll margin of its height. */}
        <div className="tall:sticky top-0 z-10 flex items-center gap-x-3 gap-y-2.5 max-md:flex-wrap -mx-page px-page -my-2 py-2 bg-background">
          {!failed && !isEmpty && (
            <div className="relative flex-1 min-w-0 md:max-w-[300px]">
              <label className="block max-sm:touch-hit pointer-coarse:touch-hit" onMouseDown={keepFieldFocus}>
                <span className={`${BAR_ICON} absolute left-3 inset-y-0 flex items-center text-text-secondary pointer-events-none`} aria-hidden="true">search</span>
                <input
                  ref={field}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === 'Escape') setQuery('');
                    // On a phone, the keyboard gets out of the way of what was found.
                    if (e.key === 'Enter' && isTouch()) e.currentTarget.blur();
                  }}
                  placeholder="Find…"
                  aria-label="Find an artifact by its name, its issue or who added it"
                  maxLength={200}
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  data-testid="artifacts-search"
                  className="w-full h-control px-9 rounded-full bg-surface-variant text-field text-text-primary placeholder:text-text-tertiary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-search-cancel-button]:hidden"
                />
              </label>
              {query && (
                <span className="absolute right-1.5 inset-y-0 flex items-center">
                  <button
                    type="button"
                    aria-label="Clear"
                    onClick={clear}
                    className="grid place-items-center size-6 max-sm:touch-hit pointer-coarse:touch-hit rounded-full text-text-secondary hover:bg-border hover:text-text-primary press focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className={BAR_ICON} aria-hidden="true">close</span>
                  </button>
                </span>
              )}
            </div>
          )}
          {/* On a phone, a row of its own from side to side. What does not fit fades: hence the room after the last one. */}
          {offered.length > 0 && (
            <div
              role="group"
              aria-label="Show"
              className="flex items-center gap-1 max-md:order-last max-md:w-[calc(100%+2*var(--spacing-page))] max-md:-mx-page max-md:pl-page max-md:-my-1.5 max-md:py-1.5 max-md:overflow-x-auto [scrollbar-width:none] max-md:scroll-px-10 max-md:mask-r-from-[calc(100%-2.5rem)] max-md:after:shrink-0 max-md:after:w-9"
            >
              {offered.map(({ id, label, matches }) => (
                <button
                  key={id}
                  ref={id === 'all' ? allKinds : undefined}
                  type="button"
                  onClick={(e) => { setChosen(id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}
                  aria-pressed={filter.id === id}
                  data-testid={`artifacts-filter-${id}`}
                  className={`flex items-center gap-1.5 h-8 max-sm:touch-hit pointer-coarse:touch-hit px-3 rounded-full text-[13px] font-semibold whitespace-nowrap focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press ${
                    filter.id === id ? 'bg-surface-variant text-text-primary' : 'text-text-secondary hover:text-text-primary hover:bg-surface-variant'
                  }`}
                >
                  {label}
                  {/* On a phone there is little room: how many, only while looking. */}
                  <span className={`text-xs font-bold text-text-tertiary tabular-nums ${words.length > 0 ? '' : 'max-sm:sr-only'}`}>{found.filter(matches).length}</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-3 ml-auto">
            {shown && (
              <span className="hidden lg:inline text-xs text-text-secondary whitespace-nowrap" data-testid="artifacts-total">
                {artifacts.length}{shown.truncated && '+'} {artifacts.length === 1 ? 'file' : 'files'} · {formatBytes(shown.used)}
              </span>
            )}
            {canEdit && (
              <UploadButton
                label="Upload"
                variant="secondary"
                inputLabel="Upload an artifact"
                inputTestId="artifacts-upload-input"
                progress={progress}
                onFile={(file) => { void upload(file); }}
                className="pointer-coarse:touch-hit"
              />
            )}
          </div>
        </div>
        <p role="status" className="sr-only">{words.length > 0 || filter.id !== 'all' ? `${visible.length} of ${artifacts.length} artifacts` : ''}</p>
        <p role="status" className="sr-only">{progress !== null ? 'Uploading…' : ''}</p>

        {failed ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
            <p className="text-sm text-text-secondary">The artifacts of this space could not be loaded.</p>
            <Button variant="secondary" size="sm" className="max-sm:touch-hit" onClick={refresh}>Try again</Button>
          </div>
        ) : !shown ? (
          <div role="status" className="h-48 rounded-card bg-surface-variant/60 animate-pulse"><span className="sr-only">Loading artifacts</span></div>
        ) : isEmpty ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center" data-testid="artifacts-empty">
            <span className="material-symbols-outlined text-[32px] leading-none text-text-tertiary" aria-hidden="true">folder_open</span>
            <p className="text-sm font-medium text-text-primary">No artifacts in this space yet</p>
            <p className="text-xs text-text-secondary max-w-[48ch]">A plan, a design or a report: upload one, or let an agent publish it. Issues can come from it, and it shows how they are going.</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center" data-testid="artifacts-none">
            <p className="text-sm text-text-secondary max-w-[40ch] text-pretty wrap-anywhere">
              {found.length > 0 ? `No ${filter.label.toLowerCase()} with` : `Nothing in ${spaceName} has`} “{lookedFor.trim()}”.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="max-sm:touch-hit pointer-coarse:touch-hit"
              // The first goes away with the press, and the keyboard goes to what it has changed.
              onClick={found.length > 0 ? () => { setChosen('all'); allKinds.current?.focus(); } : () => searchEverySpace(query.trim())}
            >
              {found.length > 0 ? `Show ${found.length} of other kinds` : 'Search every space'}
            </Button>
          </div>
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
                    {someToDelete && <th scope="col" className="w-14"><span className="sr-only">Delete</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((artifact) => (
                    <tr
                      key={artifact.id}
                      data-id={artifact.id}
                      onClick={() => open(artifact)}
                      data-testid="artifact-row"
                      className="group border-b border-border-subtle last:border-b-0 cursor-pointer hover:bg-surface-sunken transition-colors duration-fast"
                    >
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-3 min-w-0">
                          <ArtifactTile spaceId={spaceId} artifact={artifact} className={tile} />
                          <span className="min-w-0">
                            {/* The row opens on a click anywhere; the keyboard opens it from its name. */}
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); open(artifact); }}
                              className="block max-w-full tall:scroll-mt-14 text-[13.5px] font-bold text-text-primary truncate text-left rounded-xs focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              <Marked text={artifact.name} words={words} />
                            </button>
                            <span className="block text-[11px] text-text-tertiary">{artifactKind(artifact)}</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3"><LinkSummary artifact={artifact} words={words} /></td>
                      <td className="px-4 py-3"><AddedBy name={artifact.createdBy} words={words} /></td>
                      <td className="px-4 py-3 text-xs text-text-secondary whitespace-nowrap">
                        <time dateTime={artifact.createdAt} title={formatTimestamp(artifact.createdAt)}>{formatRelativeTime(artifact.createdAt)}</time>
                      </td>
                      {someToDelete && (
                        <td className="pr-3">
                          {artifact.canDelete && (
                            <DeleteArtifactButton
                              name={artifact.name}
                              onClick={(e) => { e.stopPropagation(); setDoomed(artifact); setDeleteOpen(true); }}
                              className="ml-auto tall:scroll-mt-14 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100"
                            />
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone: a list */}
            <ul className="md:hidden flex flex-col gap-card-stack" aria-label="Artifacts">
              {visible.map((artifact) => (
                <li key={artifact.id} data-id={artifact.id}>
                  <button
                    type="button"
                    onClick={() => open(artifact)}
                    data-testid="artifact-item"
                    className="w-full max-sm:touch-hit tall:scroll-mt-24 flex flex-col gap-2.5 px-card-x py-card-y rounded-card bg-surface shadow-card text-left hover:bg-surface-sunken focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-ui active:scale-[0.99] motion-reduce:active:scale-100"
                  >
                    <span className="flex items-center gap-3 min-w-0 w-full">
                      <ArtifactTile spaceId={spaceId} artifact={artifact} className={tile} />
                      <span className="min-w-0">
                        <span className="block text-[14.5px] font-bold tracking-[-0.01em] text-text-primary truncate"><Marked text={artifact.name} words={words} /></span>
                        <span className="block text-[11px] text-text-tertiary truncate">
                          {artifactKind(artifact)} · <Marked text={artifact.createdBy} words={words} />, {formatRelativeTime(artifact.createdAt)}
                        </span>
                      </span>
                    </span>
                    <LinkSummary artifact={artifact} words={words} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {shown?.truncated && <p className="text-xs text-text-tertiary text-center text-balance">{words.length > 0 ? `Only the newest ${artifacts.length} were searched` : `The newest ${artifacts.length}`}. Older ones are not listed.</p>}
        {doomed && (
          <DeleteArtifactDialog
            key={doomed.id}
            artifact={doomed}
            open={deleteOpen}
            onClose={() => setDeleteOpen(false)}
            onDeleted={() => { setDeleteOpen(false); refresh(); }}
          />
        )}
      </div>
    </div>
  );
}
