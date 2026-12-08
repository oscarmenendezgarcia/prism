/**
 * The agent of an issue, in the sidebar of its detail: who works on it now and how, with a way
 * to free it or unblock it; after it delivers, who did and the pull request. Also whether
 * agents may take the issue at all.
 */

import { useId, useState } from 'react';
import type { Task } from '@/types';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { Modal, ModalBody } from '@/components/shared/Modal';
import { WorkerChip } from '@/components/shared/WorkerChip';
import { useAppStore } from '@/stores/useAppStore';
import { formatRelativeTime, formatTimeUntil } from '@/utils/formatRelativeTime';
import { useNow } from '@/hooks/useNow';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { WORKER_STATE_TEXT, workerView } from '@/utils/workers';

const TONE = { working: 'text-text-secondary', waiting: 'text-warning-on', blocked: 'text-error', stale: 'text-text-tertiary' } as const;

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-text-tertiary">{term}</dt>
      <dd className="m-0 min-w-0 break-words text-text-secondary">{children}</dd>
    </>
  );
}

/** Frees the issue after asking, since the agent loses what it was doing. */
function ReleaseDialog({ onConfirm, onClose, busy }: { onConfirm: () => void; onClose: () => void; busy: boolean }) {
  const labelId = useId();
  return (
    <Modal open onClose={onClose} labelId={labelId} role="alertdialog" maxWidth="max-w-sm">
      <ModalBody className="flex flex-col gap-3">
        <h2 id={labelId} className="text-base font-semibold text-text-primary">Release this issue?</h2>
        <p className="text-sm text-text-secondary">The agent stops holding it and the issue goes back to To do. What it did so far stays in the history.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="danger" onClick={onConfirm} disabled={busy} data-testid="release-confirm">{busy ? 'Releasing…' : 'Release'}</Button>
        </div>
      </ModalBody>
    </Modal>
  );
}

interface WorkerPanelProps {
  task: Task;
  spaceId: string;
  canEdit: boolean;
  /** Called with what the server answers, to show it. */
  onChanged: () => void;
}

export function WorkerPanel({ task, spaceId, canEdit, onChanged }: WorkerPanelProps) {
  const showToast = useAppStore((s) => s.showToast);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { worker, lastWorker } = task;
  const now = useNow(60_000, Boolean(worker));

  const run = async (call: () => Promise<Task>, done: string) => {
    setBusy(true);
    try {
      await call();
      showToast(done, 'success');
      setAsking(false);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'It could not be done', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!worker && !lastWorker) return null;

  if (!worker && lastWorker) {
    const prUrl = task.prUrl ?? lastWorker.pr?.url;
    return (
      <section aria-label="Delivered by" data-testid="worker-panel" className="mb-3 rounded-lg border border-border bg-surface p-3 flex flex-col gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">Delivered by</h3>
        <WorkerChip worker={lastWorker} className="self-start" />
        <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs m-0">
          <Fact term="When"><time dateTime={lastWorker.submittedAt} title={formatTimestamp(lastWorker.submittedAt)}>{formatRelativeTime(lastWorker.submittedAt)}</time></Fact>
          {lastWorker.model && <Fact term="Model">{lastWorker.model}</Fact>}
          {lastWorker.branch && <Fact term="Branch"><span className="font-mono">{lastWorker.branch}</span></Fact>}
        </dl>
        {prUrl && (
          <a href={prUrl} target="_blank" rel="noopener noreferrer" data-testid="worker-pr" className="inline-flex items-center gap-1 text-xs text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-sm self-start">
            <span className="material-symbols-outlined text-sm leading-none" aria-hidden="true">call_merge</span>
            {lastWorker.pr?.number ? `Pull request #${lastWorker.pr.number}` : 'Pull request'}
          </a>
        )}
      </section>
    );
  }

  const live = worker!;
  const view = workerView(live, now);
  const sinceSign = formatRelativeTime(live.lastSeenAt, now);
  return (
    <section aria-label="Working now" data-testid="worker-panel" className="mb-3 rounded-lg border border-border bg-surface p-3 flex flex-col gap-2">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">Working now</h3>
      <WorkerChip worker={live} view={view} className="self-start" />
      <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs m-0">
        <dt className="text-text-tertiary">State</dt>
        <dd data-testid="worker-state" className={`m-0 ${TONE[view]}`}>
          {WORKER_STATE_TEXT[view]}{view === 'stale' ? ` for ${sinceSign.replace(' ago', '')}` : ` · last signal ${sinceSign}`}
        </dd>
        {live.label && <Fact term="Agent">{live.label}</Fact>}
        {live.model && <Fact term="Model">{live.model}</Fact>}
        <Fact term="Since"><time dateTime={live.claimedAt} title={formatTimestamp(live.claimedAt)}>{formatRelativeTime(live.claimedAt, now)}</time></Fact>
        <Fact term="Claim">
          <span data-testid="worker-expires" title={formatTimestamp(live.expiresAt)}>{`Ends ${formatTimeUntil(live.expiresAt, now)} if the agent stays quiet`}</span>
        </Fact>
        {live.branch && <Fact term="Branch"><span className="font-mono">{live.branch}</span></Fact>}
        {live.blockReason && <Fact term="Blocked"><span className="text-error">{live.blockReason}</span></Fact>}
      </dl>
      {canEdit && (
        <div className="flex gap-2 mt-1">
          {live.state === 'blocked' && (
            <Button variant="secondary" size="sm" disabled={busy} data-testid="worker-unblock" onClick={() => void run(() => api.unblockClaim(spaceId, task.id), 'Unblocked')}>
              Unblock
            </Button>
          )}
          <Button variant="outlined" size="sm" disabled={busy} data-testid="worker-release" onClick={() => setAsking(true)}>Release</Button>
        </div>
      )}
      {asking && <ReleaseDialog busy={busy} onClose={() => setAsking(false)} onConfirm={() => void run(() => api.releaseClaim(spaceId, task.id), 'Released')} />}
    </section>
  );
}
