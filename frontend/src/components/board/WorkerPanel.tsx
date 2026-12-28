/**
 * The agent of an issue, in the sidebar of its detail: who works on it now and how, with a way
 * to free it; after it delivers, who did and the pull request. Also whether agents may take
 * the issue at all. Whom it waits for is WaitPanel's.
 */

import { useId, useState } from 'react';
import type { Task, Worker } from '@/types';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { Modal, ModalBody } from '@/components/shared/Modal';
import { WorkerLine } from '@/components/board/WorkerLine';
import { useAppStore } from '@/stores/useAppStore';
import { formatRelativeTime, formatTimeUntil } from '@/utils/formatRelativeTime';
import { useNow } from '@/hooks/useNow';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { WORKER_STATE_TONE, workerStateText, workerView } from '@/utils/workers';

// What only the detail says about the agent, under the block the card shares.
const FACTS = 'grid grid-cols-[64px_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs m-0 mt-3 pt-3 border-t border-border-subtle';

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

/** For how long nobody else can take the issue. */
function claimText({ state, expiresAt }: Worker, now: number) {
  if (state === 'blocked') return 'Kept until the agent resumes';
  if (state === 'quiet') return 'Another agent can take it';
  return `Another agent can take it ${formatTimeUntil(expiresAt, now)} if this one stays quiet`;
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
      <section aria-label="Delivered by" data-testid="worker-panel" className="rounded-[14px] bg-surface shadow-card px-3.5 py-3 flex flex-col">
        <div className="mt-[9px]"><WorkerLine task={task} /></div>
        <dl className={FACTS}>
          <Fact term="When"><time dateTime={lastWorker.submittedAt} title={formatTimestamp(lastWorker.submittedAt)}>{formatRelativeTime(lastWorker.submittedAt)}</time></Fact>
          {lastWorker.model && <Fact term="Model">{lastWorker.model}</Fact>}
          {lastWorker.branch && <Fact term="Branch"><span className="font-mono">{lastWorker.branch}</span></Fact>}
        </dl>
      </section>
    );
  }

  const live = worker!;
  const view = workerView(live, task.waitingFor, now);
  return (
    // «B · Papel»: the agent's block is a card with the line of its state, as on the board.
    // On top, the same block as the card; under it, what only the detail says.
    <section aria-label="Working now" data-testid="worker-panel" className={`rounded-[14px] bg-surface px-3.5 py-3 flex flex-col ${view === 'working' ? 'shadow-card-working' : view === 'blocked' ? 'shadow-card-waiting' : 'shadow-card'}`}>
      <div className="mt-[9px]"><WorkerLine task={task} /></div>
      <dl className={FACTS}>
        <dt className="text-text-tertiary">State</dt>
        <dd data-testid="worker-state" className={`m-0 min-w-0 break-words ${WORKER_STATE_TONE[view]} ${view === 'blocked' ? 'font-semibold' : ''}`}>
          {workerStateText(view, live, now)}{view !== 'stale' && ` · last seen ${formatRelativeTime(live.lastSeenAt, now)}`}
        </dd>
        {live.label && <Fact term="Agent">{live.label}</Fact>}
        {live.model && <Fact term="Model">{live.model}</Fact>}
        <Fact term="Since"><time dateTime={live.claimedAt} title={formatTimestamp(live.claimedAt)}>{formatRelativeTime(live.claimedAt, now)}</time></Fact>
        <Fact term="Claim">
          <span data-testid="worker-expires" title={live.state === 'blocked' ? undefined : formatTimestamp(live.expiresAt)}>{claimText(live, now)}</span>
        </Fact>
        {live.branch && <Fact term="Branch"><span className="font-mono">{live.branch}</span></Fact>}
      </dl>
      {canEdit && (
        <div className="flex gap-2 mt-1">
          <Button variant="outlined" size="sm" disabled={busy} data-testid="worker-release" onClick={() => setAsking(true)}>Release</Button>
        </div>
      )}
      {asking && <ReleaseDialog busy={busy} onClose={() => setAsking(false)} onConfirm={() => void run(() => api.releaseClaim(spaceId, task.id), 'Released')} />}
    </section>
  );
}
