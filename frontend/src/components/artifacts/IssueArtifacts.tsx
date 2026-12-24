/**
 * In the detail of an issue: the document it came from, above its description, with how the
 * other issues of that document are going; and what it produced, below. Each opens the page of
 * its artifact. Either can be uploaded from here; the source can also be one the space has.
 */

import React, { useEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { Select } from '@/components/shared/Select';
import { uploadArtifactFile } from '@/components/artifacts/uploadArtifactFile';
import { ArtifactIconTile, ProgressBar, SECTION_LABEL, doneLabel } from '@/components/artifacts/ArtifactProgress';
import { useAppStore } from '@/stores/useAppStore';
import { ARTIFACT_ACCEPT, countByStatus, publishedLine } from '@/utils/artifacts';
import type { Artifact, ArtifactDetail, ArtifactListItem, ArtifactRef, Task } from '@/types';

// At least 28px tall, and a thumb's zone on the phone: these are the only way to unlink a source and to replace it.
const SMALL_ACTION = 'inline-flex items-center gap-1 min-h-7 max-sm:touch-hit px-2.5 rounded-full text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-50 aria-disabled:cursor-wait press';
// «B · Papel»: a document is a sheet of paper, as a card on the board.
const CARD = 'rounded-[14px] bg-surface shadow-card overflow-hidden';
const CARD_ROW = 'w-full flex items-center gap-3 max-sm:touch-hit px-3.5 py-3 text-left hover:bg-surface-sunken focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary transition-colors duration-fast';

/** A document as a card: what it is, and a chevron that says it opens. */
function ArtifactCardButton({ artifact, onOpen }: { artifact: Omit<ArtifactRef, 'mime'> & Partial<Pick<Artifact, 'createdBy' | 'createdAt'>>; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={CARD_ROW} data-testid="artifact-card">
      <ArtifactIconTile name={artifact.name} />
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold text-text-primary truncate">{artifact.name}</span>
        <span className="block text-xs text-text-tertiary truncate">{publishedLine(artifact)}</span>
      </span>
      <span className="material-symbols-outlined text-[18px] leading-none text-text-tertiary flex-shrink-0" aria-hidden="true">chevron_right</span>
    </button>
  );
}

/** Under a document that has moved on: the version this issue came from, or made. */
function OwnVersion({ version, verb, onOpen }: { version: number; verb: 'came from' | 'made'; onOpen: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 pl-3.5 pr-2 py-1.5 border-t border-border-subtle" data-testid="own-version">
      <span className="text-xs text-text-secondary">This issue {verb} version {version}</span>
      <button type="button" onClick={onOpen} className={SMALL_ACTION}>Open version {version}</button>
    </div>
  );
}

interface IssueArtifactProps {
  spaceId: string;
  task: Task;
  canEdit: boolean;
  /** The issue changed: its source, or what it produced. */
  onChanged: () => void;
  /** Open the page of an artifact, from this issue. */
  onOpen: (artifactId: string) => void;
}

/** One thing at a time, without disabling the control that started it: a button that disables
 *  itself under the keyboard throws focus out of the dialog. */
function useBusy<T extends string>() {
  const [busy, setBusy] = useState<T | null>(null);
  const [status, setStatus] = useState('');
  return {
    busy,
    status,
    begin: (what: T, message: string): boolean => {
      if (busy) return false;
      setBusy(what);
      setStatus(message);
      return true;
    },
    end: () => { setBusy(null); setStatus(''); },
    idle: () => ({ 'aria-disabled': busy !== null || undefined }),
  };
}

/** The artifacts of the space, listed only when someone reaches for them. */
function useSpaceArtifacts(spaceId: string) {
  const [space, setSpace] = useState<ArtifactListItem[] | null>(null);
  const load = () => {
    if (space) return;
    api.listArtifacts(spaceId).then((r) => setSpace(r.artifacts)).catch(() => setSpace([]));
  };
  return { space, load };
}

export function IssueSource({ spaceId, task, canEdit, onChanged, onOpen }: IssueArtifactProps) {
  const source = task.source ?? null;
  const [detail, setDetail] = useState<ArtifactDetail | null>(null);
  const { busy, status, begin, end, idle } = useBusy<'upload' | 'link'>();
  const { space, load } = useSpaceArtifacts(spaceId);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // What the document is, and how its issues are going. The issue changed under us: forget what
  // was known of the previous one, and drop whatever of its answers is still on its way.
  useEffect(() => {
    setDetail((known) => (known && known.id === source?.id ? known : null));
    if (!source) return undefined;
    let live = true;
    api.getArtifact(spaceId, source.id).then((d) => { if (live) setDetail(d); }).catch(() => {});
    return () => { live = false; };
  }, [spaceId, task.id, source?.id, task.updatedAt, task.statusId]); // eslint-disable-line react-hooks/exhaustive-deps

  const upload = async (file: File | undefined) => {
    if (!file || !begin('upload', `Uploading ${file.name}…`)) return;
    try {
      if (await uploadArtifactFile(spaceId, file, { taskId: task.id, as: 'source' })) onChanged();
    } finally {
      end();
    }
  };

  const setSource = async (artifactId: string | null, name?: string) => {
    if (!begin('link', artifactId ? `Linking ${name ?? 'the document'}…` : 'Unlinking…')) return;
    try {
      await api.updateTask(spaceId, task.id, { sourceArtifactId: artifactId });
      if (artifactId) useAppStore.getState().showToast(`Linked ${name ?? 'the document'}.`, 'success');
      // The button that was pressed is gone with the source: keep the keyboard in the dialog.
      else heading.current?.focus();
      onChanged();
    } catch (err) {
      useAppStore.getState().showToast(err instanceof Error ? err.message : 'Could not change the source.', 'error');
    } finally {
      end();
    }
  };

  const linkFromSpace = (id: string) => {
    void setSource(id, space?.find((a) => a.id === id)?.name);
  };

  const cards = detail?.cards;
  const index = cards ? cards.tasks.findIndex((t) => t.id === task.id) : -1;
  const others = cards ? cards.total - (index >= 0 ? 1 : 0) : 0;
  const known = detail ?? source;
  // The document as it is now, whichever version the issue came from.
  const last = known?.replacedBy ?? known;

  return (
    <section className="flex flex-col gap-2" aria-labelledby="issue-source-label" data-testid="issue-source">
      <p role="status" className="sr-only">{status}</p>
      <div className="flex items-center justify-between gap-2 sm:min-h-7">
        <h3 id="issue-source-label" ref={heading} tabIndex={-1} className={`${SECTION_LABEL} focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs`}>Source</h3>
        {canEdit && source && (
          <div className="flex items-center gap-1">
            <label className="sr-only" htmlFor="issue-source-replace">Replace the source with another artifact of this space</label>
            <Select
              wrapperClassName="rounded-full text-text-secondary hover:text-text-primary hover:bg-surface-variant"
              inset={2}
              icon="xs"
              id="issue-source-replace"
              value=""
              onFocus={load}
              onPointerDown={load}
              onChange={(e) => { if (e.target.value) linkFromSpace(e.target.value); }}
              aria-disabled={busy !== null || undefined}
              className="h-7 pointer-coarse:touch-pad-7 max-w-[9rem] px-2 rounded-full text-xs font-semibold border border-transparent focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            >
              <option value="">Replace…</option>
              {space === null && <option value="" disabled>Loading…</option>}
              {space?.filter((a) => a.id !== source.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
            <button
              type="button"
              className={SMALL_ACTION}
              onClick={() => { if (!busy) void setSource(null, source.name); }}
              aria-label={`Unlink ${source.name}`}
              aria-busy={busy === 'link' || undefined}
              {...idle()}
            >
              <span className="material-symbols-outlined text-[13px] leading-none" aria-hidden="true">link_off</span>
              Unlink
            </button>
          </div>
        )}
      </div>

      {source && last ? (
        <div className={CARD}>
          <ArtifactCardButton artifact={last} onOpen={() => onOpen(last.id)} />
          {last.id !== source.id && <OwnVersion version={source.version ?? 1} verb="came from" onOpen={() => onOpen(source.id)} />}
          {cards && cards.total > 0 && (
            <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap px-3.5 py-2.5 border-t border-border-subtle" data-testid="issue-source-progress">
              <ProgressBar counts={countByStatus(cards.tasks)} />
              <span className="text-xs text-text-secondary">
                {index >= 0 ? `Issue ${index + 1} of ${cards.total} from this document` : `${cards.total} issues from this document`} · {doneLabel(cards.done, cards.total)}
              </span>
              {others > 0 && (
                <button
                  type="button"
                  onClick={() => onOpen(last.id)}
                  className="ml-auto inline-flex items-center min-h-7 max-sm:touch-hit max-sm:touch-hit-down px-1 text-xs font-bold text-on-primary-container hover:underline underline-offset-2 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                >
                  See the other {others}
                </button>
              )}
            </div>
          )}
        </div>
      ) : canEdit ? (
        <div className="rounded-[14px] border border-dashed border-border px-4 py-3.5 flex flex-col gap-2.5">
          <div>
            <p className="text-sm font-medium text-text-primary">No source document</p>
            <p className="text-xs text-text-secondary max-w-[60ch]">The plan or design this issue comes from. Link one and it shows here, with the other issues that came out of it.</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="sr-only" htmlFor="issue-source-link">Link an artifact of this space</label>
            <Select
              inset={3}
              icon="xs"
              id="issue-source-link"
              // The wrapper draws the pill: under a finger the select is taller than it (touch-pad).
              wrapperClassName="rounded-full bg-surface-variant hover:bg-border"
              value=""
              onFocus={load}
              onPointerDown={load}
              onChange={(e) => { if (e.target.value) linkFromSpace(e.target.value); }}
              aria-disabled={busy !== null || undefined}
              className="h-8 pointer-coarse:touch-pad-8 min-w-0 max-w-full px-3 rounded-full text-xs font-semibold border border-transparent text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            >
              <option value="">Link one from this space…</option>
              {space === null && <option value="" disabled>Loading…</option>}
              {space?.length === 0 && <option value="" disabled>This space has none yet</option>}
              {space?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => { if (!busy) input.current?.click(); }}
              aria-busy={busy === 'upload' || undefined}
              {...idle()}
              className="max-sm:touch-hit focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-50 aria-disabled:cursor-wait"
            >
              <span className={`material-symbols-outlined text-[15px] leading-none ${busy === 'upload' ? 'animate-spin' : ''}`} aria-hidden="true">{busy === 'upload' ? 'progress_activity' : 'upload'}</span>
              {busy === 'upload' ? 'Uploading…' : 'Upload'}
            </Button>
          </div>
          <input
            ref={input}
            type="file"
            accept={ARTIFACT_ACCEPT}
            className="hidden"
            tabIndex={-1}
            aria-label="Upload the document this issue comes from"
            data-testid="artifact-source-input"
            onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }}
          />
        </div>
      ) : (
        <p className="text-xs text-text-tertiary">None</p>
      )}
    </section>
  );
}

export function IssueResults({ spaceId, task, canEdit, onChanged, onOpen }: IssueArtifactProps) {
  const [results, setResults] = useState<ArtifactListItem[] | null>(null);
  const [tick, setTick] = useState(0);
  const { busy, status, begin, end, idle } = useBusy<'upload'>();
  const input = useRef<HTMLInputElement>(null);
  const listedFor = useRef(task.id);

  useEffect(() => {
    // Another issue: what was listed was the previous one's. The same one, changed: keep it until the answer.
    if (listedFor.current !== task.id) setResults(null);
    listedFor.current = task.id;
    let live = true;
    api.listArtifacts(spaceId, task.id)
      .then((r) => { if (live) setResults(r.artifacts); })
      .catch(() => { if (live) setResults([]); });
    return () => { live = false; };
  }, [spaceId, task.id, task.updatedAt, tick]);

  const upload = async (file: File | undefined) => {
    if (!file || !begin('upload', `Uploading ${file.name}…`)) return;
    try {
      const answer = await uploadArtifactFile(spaceId, file, { taskId: task.id, as: 'result' });
      if (answer && !answer.alreadyResultOf) {
        setTick((n) => n + 1);
        onChanged();
      }
    } finally {
      end();
    }
  };

  return (
    <section className="flex flex-col gap-2" aria-labelledby="issue-results-label" data-testid="issue-results">
      <p role="status" className="sr-only">{status}</p>
      <h3 id="issue-results-label" className={SECTION_LABEL}>Results</h3>
      {results === null ? (
        <div role="status" className="h-14 rounded-[14px] bg-surface-variant/60 animate-pulse"><span className="sr-only">Loading results</span></div>
      ) : results.length === 0 ? (
        <p className="text-xs text-text-secondary max-w-[60ch]">Nothing produced yet. A report, a build or a screenshot this issue delivers shows here.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Results">
          {results.map((a) => (
            <li key={a.id} className={CARD}>
              <ArtifactCardButton artifact={a.replacedBy ?? a} onOpen={() => onOpen((a.replacedBy ?? a).id)} />
              {a.replacedBy && <OwnVersion version={a.version} verb="made" onOpen={() => onOpen(a.id)} />}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { if (!busy) input.current?.click(); }}
            aria-busy={busy === 'upload' || undefined}
            {...idle()}
            className="self-start max-sm:touch-hit focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-50 aria-disabled:cursor-wait"
          >
            <span className={`material-symbols-outlined text-[15px] leading-none ${busy === 'upload' ? 'animate-spin' : ''}`} aria-hidden="true">{busy === 'upload' ? 'progress_activity' : 'add'}</span>
            {busy === 'upload' ? 'Uploading…' : 'Add result'}
          </Button>
          <input
            ref={input}
            type="file"
            accept={ARTIFACT_ACCEPT}
            className="hidden"
            tabIndex={-1}
            aria-label="Upload what this issue produced"
            data-testid="artifact-result-input"
            onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }}
          />
        </>
      )}
    </section>
  );
}
