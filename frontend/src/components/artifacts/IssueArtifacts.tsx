/**
 * In the detail of an issue: what it produced, and the document it came from, with how the other
 * issues of that document are going. Each opens the page of its artifact. Either can be uploaded
 * from here; the source can also be one the space has. Both follow what others do while the issue is
 * open. With nothing to show they take no room: they begin in the «Add» of the issue.
 */

import { useRef, useState, type RefObject } from 'react';
import * as api from '@/api/client';
import { MoreMenu } from '@/components/shared/MoreMenu';
import { Select } from '@/components/shared/Select';
import { UploadButton } from '@/components/artifacts/UploadButton';
import { uploadArtifactFile } from '@/components/artifacts/uploadArtifactFile';
import { ProgressBar, SECTION_LABEL, doneLabel } from '@/components/artifacts/ArtifactProgress';
import { ArtifactTile, VideoStill } from '@/components/artifacts/VideoStill';
import { usePolled } from '@/hooks/usePolled';
import { useAppStore } from '@/stores/useAppStore';
import { artifactDisplayName, artifactKind, countByStatus, publishedLine } from '@/utils/artifacts';
import type { Artifact, ArtifactListItem, ArtifactRef, Task, VideoPicture } from '@/types';

// At least 28px tall, and a thumb's zone on the phone.
const SMALL_ACTION = 'inline-flex items-center gap-1 min-h-7 max-sm:touch-hit px-2.5 rounded-full text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-primary press';
// «B · Papel»: a document is a sheet of paper, as a card on the board.
const CARD = 'rounded-[14px] bg-surface shadow-card overflow-hidden';
const CARD_ROW = 'w-full flex items-center gap-3 max-sm:touch-hit px-3.5 py-3 text-left hover:bg-surface-sunken focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary transition-colors duration-fast';

/** A document as a card: what it is, and a chevron that says it opens. */
function ArtifactCardButton({ spaceId, artifact, onOpen }: { spaceId: string; artifact: Omit<ArtifactRef, 'mime'> & Partial<Pick<Artifact, 'createdBy' | 'createdAt'>>; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={CARD_ROW} data-testid="artifact-card">
      <ArtifactTile spaceId={spaceId} artifact={artifact} />
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold text-text-primary truncate">{artifact.name}</span>
        <span className="block text-xs text-text-tertiary truncate">{publishedLine(artifact)}</span>
      </span>
      <span className="material-symbols-outlined text-[18px] leading-none text-text-tertiary flex-shrink-0" aria-hidden="true">chevron_right</span>
    </button>
  );
}

/** A video an issue made, large enough to know it by. */
function ResultStill({ spaceId, artifact, picture, onOpen }: { spaceId: string; artifact: ArtifactRef; picture: VideoPicture; onOpen: () => void }) {
  const shape = picture.width > picture.height ? 'aspect-video' : 'aspect-[9/16]';
  return (
    <button type="button" onClick={onOpen} title={artifact.name} data-testid="artifact-still" className="flex flex-col gap-2 w-min max-sm:touch-hit text-left rounded-[12px] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface press">
      <VideoStill spaceId={spaceId} artifactId={artifact.id} picture={picture} className={`h-[132px] ${shape} rounded-[12px]`} />
      {/* As wide as its picture, and no wider. */}
      <span className="w-0 min-w-full text-[13.5px] leading-snug font-semibold text-text-primary line-clamp-2 break-words">{artifactDisplayName(artifact.name)}</span>
      <span className="sr-only">{artifactKind(artifact)}</span>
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
  const [progress, setProgress] = useState(0);
  return {
    busy,
    status,
    /** Of an upload, from 0 to 100. */
    progress,
    setProgress,
    begin: (what: T, message: string): boolean => {
      if (busy) return false;
      setBusy(what);
      setStatus(message);
      setProgress(0);
      return true;
    },
    end: () => { setBusy(null); setStatus(''); },
  };
}

interface SpaceArtifactSelectProps {
  spaceId: string;
  label: string;
  /** What it says with nothing chosen. */
  prompt: string;
  /** The one it is already linked to. */
  except?: string;
  busy: boolean;
  onPick: (artifactId: string, name: string) => void;
}

/** One of the artifacts of the space, listed only when someone reaches for them: it has just been asked for. */
function SpaceArtifactSelect({ spaceId, label, prompt, except, busy, onPick }: SpaceArtifactSelectProps) {
  const [space, setSpace] = useState<ArtifactListItem[] | null>(null);
  const load = () => {
    if (space) return;
    api.listArtifacts(spaceId).then((fresh) => setSpace(fresh?.data.artifacts ?? [])).catch(() => setSpace([]));
  };
  const artifacts = space?.filter((a) => a.id !== except);
  return (
    <Select
      inset={3}
      icon="xs"
      aria-label={label}
      // The wrapper draws the pill: under a finger the select is taller than it (touch-pad).
      wrapperClassName="rounded-full bg-surface-variant hover:bg-border"
      value=""
      onFocus={load}
      onPointerDown={load}
      onChange={(e) => {
        const chosen = artifacts?.find((a) => a.id === e.target.value);
        if (chosen) onPick(chosen.id, chosen.name);
      }}
      aria-disabled={busy || undefined}
      className="h-8 pointer-coarse:touch-pad-8 min-w-0 max-w-full px-3 rounded-full text-xs font-semibold border border-transparent text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
      autoFocus
    >
      <option value="">{prompt}</option>
      {!artifacts && <option value="" disabled>Loading…</option>}
      {artifacts?.length === 0 && <option value="" disabled>{except ? 'This space has no other' : 'This space has none yet'}</option>}
      {artifacts?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </Select>
  );
}

interface IssueSourceProps extends IssueArtifactProps {
  /** In sight without one, to choose it. */
  asked: boolean;
  /** It has none any more, and another can be chosen. */
  onUnlinked: () => void;
  /** None was chosen. */
  onLeave: () => void;
}

export function IssueSource({ spaceId, task, canEdit, onChanged, onOpen, asked, onUnlinked, onLeave }: IssueSourceProps) {
  const source = task.source ?? null;
  const { busy, status, progress, setProgress, begin, end } = useBusy<'upload' | 'link'>();
  const [replacing, setReplacing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // What the document is, and how its issues are going. This one may be what changed.
  const { data: detail } = usePolled(
    source && `${spaceId}/${source.id}`,
    (etag) => api.getArtifact(spaceId, source!.id, etag),
    { refreshOn: `${task.updatedAt} ${task.statusId}` },
  );

  /** What was pressed goes with what it did: the keyboard stays here, unless it went on to something else. */
  const keepFocus = () => {
    const at = document.activeElement;
    if (at === document.body || heading.current?.closest('section')?.contains(at)) heading.current?.focus();
  };

  const upload = async (file: File) => {
    if (!begin('upload', `Uploading ${file.name}…`)) return;
    try {
      if (await uploadArtifactFile(spaceId, file, { taskId: task.id, as: 'source' }, setProgress)) {
        keepFocus();
        onChanged();
      }
    } finally {
      end();
    }
  };

  const stopReplacing = () => {
    setReplacing(false);
    heading.current?.focus();
  };

  const setSource = async (artifactId: string | null, message: string, onSet: () => void) => {
    if (!begin('link', message)) return;
    try {
      await api.updateTask(spaceId, task.id, { sourceArtifactId: artifactId });
      onSet();
      keepFocus();
      onChanged();
    } catch (err) {
      useAppStore.getState().showToast(err instanceof Error ? err.message : 'Could not change the source.', 'error');
    } finally {
      end();
    }
  };

  const link = (artifactId: string, name: string) => {
    if (replacing) stopReplacing();
    void setSource(artifactId, `Linking ${name}…`, () => useAppStore.getState().showToast(`Linked ${name}.`, 'success'));
  };

  if (!source && !(asked && canEdit)) return null;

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
          <MoreMenu
            label={`More for ${source.name}`}
            items={[
              { id: 'replace', label: 'Replace…', icon: 'swap_horiz', disabled: busy !== null },
              { id: 'unlink', label: 'Unlink', icon: 'link_off', disabled: busy !== null },
            ]}
            onSelect={(id) => (id === 'replace' ? setReplacing(true) : void setSource(null, 'Unlinking…', onUnlinked))}
          />
        )}
      </div>

      {replacing && source && (
        <div data-escape-local onKeyDown={(e) => { if (e.key === 'Escape') stopReplacing(); }} className="flex items-center gap-2">
          <SpaceArtifactSelect
            spaceId={spaceId}
            label="Replace the source with another artifact of this space"
            prompt="Replace with…"
            except={source.id}
            busy={busy !== null}
            onPick={link}
          />
          <button type="button" onClick={stopReplacing} className={SMALL_ACTION}>Cancel</button>
        </div>
      )}

      {source && last ? (
        <div className={CARD}>
          <ArtifactCardButton spaceId={spaceId} artifact={last} onOpen={() => onOpen(last.id)} />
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
      ) : (
        <div data-escape-local onKeyDown={(e) => { if (e.key === 'Escape') onLeave(); }} className="rounded-[14px] border border-dashed border-border px-4 py-3.5 flex flex-col gap-2.5">
          <div>
            <p className="text-sm font-medium text-text-primary">No source document</p>
            <p className="text-xs text-text-secondary max-w-[60ch]">The plan or design this issue comes from. Link one and it shows here, with the other issues that came out of it.</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <SpaceArtifactSelect
              spaceId={spaceId}
              label="Link an artifact of this space"
              prompt="Link one from this space…"
              busy={busy !== null}
              onPick={link}
            />
            <UploadButton
              label="Upload"
              variant="secondary"
              inputLabel="Upload the document this issue comes from"
              inputTestId="artifact-source-input"
              progress={busy === 'upload' ? progress : null}
              waits={busy === 'link'}
              onFile={(file) => { void upload(file); }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

interface IssueResultsProps extends IssueArtifactProps {
  /** Where its file is chosen: the «Add» of the issue opens it. */
  fileInput?: RefObject<HTMLInputElement | null>;
}

export function IssueResults({ spaceId, task, canEdit, onChanged, onOpen, fileInput }: IssueResultsProps) {
  const { busy, status, progress, setProgress, begin, end } = useBusy<'upload'>();
  const { data, failed, refresh } = usePolled(`${spaceId}/${task.id}`, (etag) => api.listArtifacts(spaceId, task.id, etag), { refreshOn: task.updatedAt });
  const results = data?.artifacts ?? null;
  // One that another version replaced has more to say than a picture.
  const stills = results?.flatMap((a) => (a.picture && !a.replacedBy ? [{ artifact: a, picture: a.picture }] : [])) ?? [];
  const cards = results?.filter((a) => !a.picture || a.replacedBy) ?? [];

  const upload = async (file: File) => {
    if (!begin('upload', `Uploading ${file.name}…`)) {
      useAppStore.getState().showToast(`${file.name} was not uploaded: wait for the other file to finish.`, 'info');
      return;
    }
    try {
      const answer = await uploadArtifactFile(spaceId, file, { taskId: task.id, as: 'result' }, setProgress);
      if (answer && !answer.alreadyResultOf) {
        refresh();
        onChanged();
      }
    } finally {
      end();
    }
  };

  const isLoading = results === null && !failed && Boolean(task.resultCount);
  const isEmpty = !busy && !failed && !isLoading && !results?.length;

  return (
    <>
      <p role="status" className="sr-only">{status}</p>
      {/* Empty, it is only out of sight: it has where the file is chosen. */}
      <section hidden={isEmpty} className="flex flex-col gap-2" aria-labelledby="issue-results-label" data-testid="issue-results">
        <h3 id="issue-results-label" className={SECTION_LABEL}>Results</h3>
        {failed ? (
          <p className="text-xs text-text-secondary">The results could not be loaded yet.</p>
        ) : isLoading ? (
          <div role="status" className="h-14 rounded-[14px] bg-surface-variant/60 animate-pulse"><span className="sr-only">Loading results</span></div>
        ) : results && results.length > 0 && (
          <ul className="flex flex-wrap gap-x-3 gap-y-2" aria-label="Results">
            {stills.map(({ artifact, picture }) => (
              <li key={artifact.id}><ResultStill spaceId={spaceId} artifact={artifact} picture={picture} onOpen={() => onOpen(artifact.id)} /></li>
            ))}
            {cards.map((a) => (
              <li key={a.id} className={`${CARD} w-full`}>
                <ArtifactCardButton spaceId={spaceId} artifact={a.replacedBy ?? a} onOpen={() => onOpen((a.replacedBy ?? a).id)} />
                {a.replacedBy && <OwnVersion version={a.version} verb="made" onOpen={() => onOpen(a.id)} />}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <UploadButton
            label="Add result"
            // It is a button only while it says how far the file has got.
            offered={busy !== null}
            inputRef={fileInput}
            variant="ghost"
            inputLabel="Upload what this issue produced"
            inputTestId="artifact-result-input"
            progress={busy === 'upload' ? progress : null}
            onFile={(file) => { void upload(file); }}
            className="self-start"
          />
        )}
      </section>
    </>
  );
}
