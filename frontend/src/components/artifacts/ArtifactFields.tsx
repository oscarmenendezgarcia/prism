/**
 * In the details of an issue: the artifact it came from, and the ones it produced.
 * Either can be uploaded from here; the source can also be one the space already has.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';
import { Button } from '@/components/shared/Button';
import { ARTIFACT_ACCEPT, artifactIcon, formatBytes } from '@/utils/artifacts';
import type { Artifact, ArtifactRef, Task } from '@/types';

const MAX_BYTES = 5 * 1024 * 1024;

const SECTION_LABEL = 'text-[10px] font-semibold text-text-tertiary uppercase tracking-[0.10em]';
const ROW = 'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-ui duration-fast ease-default focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary';
// At least 28px tall: these are the only way to unlink a source and to add a result.
const SMALL_ACTION = 'inline-flex items-center gap-1 min-h-7 px-2 rounded-xs text-[11px] text-text-tertiary hover:text-text-primary hover:bg-surface-variant/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-50 aria-disabled:cursor-wait transition-colors duration-fast';

export type ArtifactRole = 'source' | 'result';

interface ArtifactFieldsProps {
  spaceId: string;
  task: Task;
  canEdit: boolean;
  /** The artifact the main pane shows now, if any. */
  viewingId: string | null;
  onView: (artifact: ArtifactRef, role: ArtifactRole) => void;
  /** The source was unlinked: the pane that was showing it should let it go. */
  onUnlink: () => void;
  /** The issue changed: its source, or what it produced. */
  onChanged: () => void;
}

function ArtifactRow({ artifact, active, onOpen, meta }: { artifact: ArtifactRef; active: boolean; onOpen: () => void; meta?: string }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active || undefined}
      data-testid="artifact-row"
      className={`${ROW} ${active ? 'bg-primary/[0.08] border-primary/30' : 'bg-surface/50 border-border/35 hover:bg-surface-variant hover:border-primary/30'}`}
    >
      <span className={`material-symbols-outlined text-[16px] leading-none flex-shrink-0 ${active ? 'text-primary' : 'text-text-secondary'}`} aria-hidden="true">{artifactIcon(artifact.name)}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-text-primary truncate">{artifact.name}</span>
        {meta && <span className="block text-[11px] text-text-tertiary truncate">{meta}</span>}
      </span>
    </button>
  );
}

export function ArtifactFields({ spaceId, task, canEdit, viewingId, onView, onUnlink, onChanged }: ArtifactFieldsProps) {
  const showToast = useAppStore((s) => s.showToast);
  const [results, setResults] = useState<Artifact[] | null>(null);
  const [space, setSpace] = useState<Artifact[] | null>(null);
  const [busy, setBusy] = useState<ArtifactRole | 'link' | null>(null);
  const [status, setStatus] = useState('');
  const [tick, setTick] = useState(0);
  const sourceInput = useRef<HTMLInputElement>(null);
  const resultInput = useRef<HTMLInputElement>(null);
  const sourceHeading = useRef<HTMLHeadingElement>(null);

  // The card changed under us: forget what was listed for the previous one, and drop whatever
  // of its answers is still on its way, so a slow reply cannot overwrite the new card's list.
  useEffect(() => {
    setResults(null);
    setSpace(null);
    let live = true;
    api.listArtifacts(spaceId, task.id)
      .then((r) => { if (live) setResults(r.artifacts); })
      .catch(() => { if (live) setResults([]); });
    return () => { live = false; };
  }, [spaceId, task.id, task.updatedAt, tick]);

  /** One thing at a time, but without disabling the control that started it: a button that
   *  disables itself under the keyboard throws focus out of the dialog. */
  const begin = (what: ArtifactRole | 'link', message: string): boolean => {
    if (busy) return false;
    setBusy(what);
    setStatus(message);
    return true;
  };
  const end = () => { setBusy(null); setStatus(''); };
  const idle = (disabled: boolean) => ({ 'aria-disabled': disabled || undefined });

  const upload = async (file: File | undefined, as: ArtifactRole) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      showToast(`${file.name} is ${formatBytes(file.size)}. An artifact can be 5 MB at most.`, 'error');
      return;
    }
    if (!begin(as, `Uploading ${file.name}…`)) return;
    try {
      const { artifact, created, sameName, alreadyResultOf } = await api.uploadArtifact(spaceId, file, { taskId: task.id, as });
      const note = !created
        ? ' The space already had it.'
        : sameName.length > 0 ? ` ${artifact.name} was already here: kept as a new artifact.` : '';
      // The bytes may already be the result of another card: the artifact is that one, and this
      // card got nothing. Saying so beats a green tick over an empty list.
      const taken = alreadyResultOf ? ` Already the result of another issue.` : '';
      showToast(`${as === 'source' ? 'Linked' : 'Added'} ${artifact.name}.${note}${taken}`, created || !alreadyResultOf ? 'success' : 'error');
      if (as === 'result' && !alreadyResultOf) setTick((n) => n + 1);
      onView(artifact, as);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'The upload failed.', 'error');
    } finally {
      end();
    }
  };

  const setSource = async (artifactId: string | null, name?: string) => {
    if (!begin('link', artifactId ? `Linking ${name ?? 'the document'}…` : 'Unlinking…')) return;
    try {
      await api.updateTask(spaceId, task.id, { sourceArtifactId: artifactId });
      if (artifactId) showToast(`Linked ${name ?? 'the document'}.`, 'success');
      else {
        onUnlink();
        // The button that was pressed is gone with the source: keep the keyboard in the dialog.
        sourceHeading.current?.focus();
      }
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change the source.', 'error');
    } finally {
      end();
    }
  };

  const loadSpace = () => {
    if (space) return;
    api.listArtifacts(spaceId).then((r) => setSpace(r.artifacts)).catch(() => setSpace([]));
  };

  const linkFromSpace = (id: string) => {
    const chosen = space?.find((a) => a.id === id);
    void setSource(id, chosen?.name);
    if (chosen) onView(chosen, 'source');
  };

  const source = task.source;

  return (
    <div className="flex flex-col gap-4 mt-3 pt-3 border-t border-border/30" data-testid="artifact-fields">
      {/* What is happening now, for a screen reader: the buttons keep their place and say nothing. */}
      <p role="status" className="sr-only">{status}</p>

      {/* Source */}
      <section className="flex flex-col gap-2" aria-labelledby="artifact-source-label">
        <div className="flex items-center justify-between gap-2 min-h-7">
          <h3 id="artifact-source-label" ref={sourceHeading} tabIndex={-1} className={`${SECTION_LABEL} focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs`}>Source</h3>
          {canEdit && source && (
            <button
              type="button"
              className={SMALL_ACTION}
              onClick={() => { if (!busy) void setSource(null, source.name); }}
              aria-label={`Unlink ${source.name}`}
              {...idle(busy !== null)}
            >
              <span className="material-symbols-outlined text-[13px] leading-none" aria-hidden="true">link_off</span>
              Unlink
            </button>
          )}
        </div>
        {source ? (
          <>
            <ArtifactRow artifact={source} active={viewingId === source.id} onOpen={() => onView(source, 'source')} meta={source.size != null ? formatBytes(source.size) : undefined} />
            {canEdit && (
              <div className="flex flex-col gap-1">
                <label className="sr-only" htmlFor="artifact-replace-source">Replace the source with another artifact of this space</label>
                <select
                  id="artifact-replace-source"
                  value=""
                  onFocus={loadSpace}
                  onPointerDown={loadSpace}
                  onChange={(e) => { if (e.target.value) linkFromSpace(e.target.value); }}
                  aria-disabled={busy !== null || undefined}
                  className="h-7 w-full px-2 rounded-lg text-[11px] bg-transparent border border-border/40 text-text-tertiary hover:text-text-secondary hover:border-border focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="">Link another…</option>
                  {space === null && <option value="" disabled>Loading…</option>}
                  {space?.length === 0 && <option value="" disabled>This space has none yet</option>}
                  {space?.filter((a) => a.id !== source.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            )}
          </>
        ) : canEdit ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-text-secondary">The document this issue comes from, such as a plan or a design. It opens beside the issue.</p>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="tonal"
                size="sm"
                onClick={() => sourceInput.current?.click()}
                aria-busy={busy === 'source' || undefined}
                {...idle(busy !== null)}
                className="focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-50 aria-disabled:cursor-wait"
              >
                <span className={`material-symbols-outlined text-[15px] leading-none ${busy === 'source' ? 'animate-spin' : ''}`} aria-hidden="true">{busy === 'source' ? 'progress_activity' : 'upload'}</span>
                {busy === 'source' ? 'Uploading…' : 'Upload'}
              </Button>
              <label className="sr-only" htmlFor="artifact-link-existing">Link an artifact of this space</label>
              <select
                id="artifact-link-existing"
                value=""
                onFocus={loadSpace}
                onPointerDown={loadSpace}
                onChange={(e) => { if (e.target.value) linkFromSpace(e.target.value); }}
                aria-disabled={busy !== null || undefined}
                className="h-8 min-w-0 flex-1 px-2 rounded-lg text-xs bg-surface border border-border/60 text-text-secondary hover:border-border focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="">Or link one of this space…</option>
                {space === null && <option value="" disabled>Loading…</option>}
                {space?.length === 0 && <option value="" disabled>This space has none yet</option>}
                {space?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <input
              ref={sourceInput}
              type="file"
              accept={ARTIFACT_ACCEPT}
              className="hidden"
              tabIndex={-1}
              aria-label="Upload the document this issue comes from"
              data-testid="artifact-source-input"
              onChange={(e) => { void upload(e.target.files?.[0], 'source'); e.target.value = ''; }}
            />
          </div>
        ) : (
          <p className="text-xs text-text-tertiary">None</p>
        )}
      </section>

      {/* Results */}
      <section className="flex flex-col gap-2" aria-labelledby="artifact-results-label">
        <div className="flex items-center justify-between gap-2 min-h-7">
          <h3 id="artifact-results-label" className={SECTION_LABEL}>Results</h3>
          {canEdit && (
            <button
              type="button"
              className={SMALL_ACTION}
              onClick={() => { if (!busy) resultInput.current?.click(); }}
              {...idle(busy !== null)}
            >
              <span className={`material-symbols-outlined text-[13px] leading-none ${busy === 'result' ? 'animate-spin' : ''}`} aria-hidden="true">{busy === 'result' ? 'progress_activity' : 'add'}</span>
              {busy === 'result' ? 'Uploading…' : 'Add'}
            </button>
          )}
        </div>
        {results === null ? (
          <div role="status" className="h-9 rounded-lg bg-surface-variant/30 animate-pulse"><span className="sr-only">Loading results</span></div>
        ) : results.length === 0 ? (
          <p className="text-xs text-text-tertiary">What this issue produces, such as a report, shows here.</p>
        ) : (
          <ul className="flex flex-col gap-1.5" aria-label="Results">
            {results.map((a) => (
              <li key={a.id}>
                <ArtifactRow artifact={a} active={viewingId === a.id} onOpen={() => onView(a, 'result')} meta={`${formatBytes(a.size)} · ${a.createdBy}`} />
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <input
            ref={resultInput}
            type="file"
            accept={ARTIFACT_ACCEPT}
            className="hidden"
            tabIndex={-1}
            aria-label="Upload what this issue produced"
            data-testid="artifact-result-input"
            onChange={(e) => { void upload(e.target.files?.[0], 'result'); e.target.value = ''; }}
          />
        )}
      </section>
    </div>
  );
}
