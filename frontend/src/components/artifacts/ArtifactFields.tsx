/**
 * In the details of an issue: the artifact it came from, and the ones it produced.
 * Either can be uploaded from here; the source can also be one the space already has.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '@/api/client';
import { useAppStore } from '@/stores/useAppStore';
import { ARTIFACT_ACCEPT, artifactIcon, formatBytes } from '@/utils/artifacts';
import type { Artifact, ArtifactRef, Task } from '@/types';

const MAX_BYTES = 5 * 1024 * 1024;

const SECTION_LABEL = 'text-[10px] font-semibold text-text-tertiary uppercase tracking-[0.10em]';
const ROW = 'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-ui duration-fast ease-default focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary';
const SMALL_ACTION = 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-xs text-[11px] text-text-tertiary hover:text-text-primary hover:bg-surface-variant/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-wait transition-colors duration-fast';

export type ArtifactRole = 'source' | 'result';

interface ArtifactFieldsProps {
  spaceId: string;
  task: Task;
  canEdit: boolean;
  /** The artifact the main pane shows now, if any. */
  viewingId: string | null;
  onView: (artifact: ArtifactRef, role: ArtifactRole) => void;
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

export function ArtifactFields({ spaceId, task, canEdit, viewingId, onView, onChanged }: ArtifactFieldsProps) {
  const showToast = useAppStore((s) => s.showToast);
  const [results, setResults] = useState<Artifact[] | null>(null);
  const [space, setSpace] = useState<Artifact[] | null>(null);
  const [busy, setBusy] = useState<ArtifactRole | 'link' | null>(null);
  const sourceInput = useRef<HTMLInputElement>(null);
  const resultInput = useRef<HTMLInputElement>(null);

  const loadResults = useCallback(() => {
    api.listArtifacts(spaceId, task.id).then((r) => setResults(r.artifacts)).catch(() => setResults([]));
  }, [spaceId, task.id]);

  useEffect(() => { loadResults(); }, [loadResults, task.updatedAt]);
  useEffect(() => setSpace(null), [spaceId, task.id]);

  const upload = async (file: File | undefined, as: ArtifactRole) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      showToast(`${file.name} is ${formatBytes(file.size)}. An artifact can be 5 MB at most.`, 'error');
      return;
    }
    setBusy(as);
    try {
      const { artifact, created, sameName } = await api.uploadArtifact(spaceId, file, { taskId: task.id, as });
      const note = !created
        ? ' The space already had it.'
        : sameName.length > 0 ? ` Another ${artifact.name} was already here: this one is kept as new.` : '';
      showToast(`${as === 'source' ? 'Linked' : 'Added'} ${artifact.name}.${note}`, 'success');
      if (as === 'result') loadResults();
      onView(artifact, as);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'The upload failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const setSource = async (artifactId: string | null) => {
    setBusy('link');
    try {
      await api.updateTask(spaceId, task.id, { sourceArtifactId: artifactId });
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change the source.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const loadSpace = () => {
    if (space) return;
    api.listArtifacts(spaceId).then((r) => setSpace(r.artifacts)).catch(() => setSpace([]));
  };

  const source = task.source;

  return (
    <div className="flex flex-col gap-4 mt-3 pt-3 border-t border-border/30" data-testid="artifact-fields">
      {/* Source */}
      <section className="flex flex-col gap-2" aria-labelledby="artifact-source-label">
        <div className="flex items-center justify-between gap-2 min-h-5">
          <h3 id="artifact-source-label" className={SECTION_LABEL}>Source</h3>
          {canEdit && source && (
            <button type="button" className={SMALL_ACTION} disabled={busy !== null} onClick={() => setSource(null)} aria-label={`Unlink ${source.name}`}>
              <span className="material-symbols-outlined text-[13px] leading-none" aria-hidden="true">link_off</span>
              Unlink
            </button>
          )}
        </div>
        {source ? (
          <ArtifactRow artifact={source} active={viewingId === source.id} onOpen={() => onView(source, 'source')} />
        ) : canEdit ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-text-secondary">The document this issue comes from, such as a plan or a design. It opens beside the issue.</p>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => sourceInput.current?.click()}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-medium bg-primary/[0.12] text-primary hover:bg-primary/[0.20] active:scale-[0.97] disabled:opacity-50 disabled:cursor-wait focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-ui duration-fast ease-default"
              >
                <span className={`material-symbols-outlined text-[15px] leading-none ${busy === 'source' ? 'animate-spin' : ''}`} aria-hidden="true">{busy === 'source' ? 'progress_activity' : 'upload'}</span>
                {busy === 'source' ? 'Uploading…' : 'Upload'}
              </button>
              <label className="sr-only" htmlFor="artifact-link-existing">Link an artifact of this space</label>
              <select
                id="artifact-link-existing"
                value=""
                onFocus={loadSpace}
                onPointerDown={loadSpace}
                onChange={(e) => { if (e.target.value) void setSource(e.target.value); }}
                disabled={busy !== null}
                className="h-8 min-w-0 flex-1 px-2 rounded-lg text-xs bg-surface border border-border/60 text-text-secondary hover:border-border focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="">Or link one of this space…</option>
                {space === null && <option value="" disabled>Loading…</option>}
                {space?.length === 0 && <option value="" disabled>This space has none yet</option>}
                {space?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <input ref={sourceInput} type="file" accept={ARTIFACT_ACCEPT} className="hidden" data-testid="artifact-source-input"
              onChange={(e) => { void upload(e.target.files?.[0], 'source'); e.target.value = ''; }} />
          </div>
        ) : (
          <p className="text-xs text-text-tertiary">None</p>
        )}
      </section>

      {/* Results */}
      <section className="flex flex-col gap-2" aria-labelledby="artifact-results-label">
        <div className="flex items-center justify-between gap-2 min-h-5">
          <h3 id="artifact-results-label" className={SECTION_LABEL}>Results</h3>
          {canEdit && (
            <button type="button" className={SMALL_ACTION} disabled={busy !== null} onClick={() => resultInput.current?.click()}>
              <span className={`material-symbols-outlined text-[13px] leading-none ${busy === 'result' ? 'animate-spin' : ''}`} aria-hidden="true">{busy === 'result' ? 'progress_activity' : 'add'}</span>
              {busy === 'result' ? 'Uploading…' : 'Add'}
            </button>
          )}
        </div>
        {results === null ? (
          <div className="h-9 rounded-lg bg-surface-variant/30 animate-pulse" aria-hidden="true" />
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
          <input ref={resultInput} type="file" accept={ARTIFACT_ACCEPT} className="hidden" data-testid="artifact-result-input"
            onChange={(e) => { void upload(e.target.files?.[0], 'result'); e.target.value = ''; }} />
        )}
      </section>
    </div>
  );
}
