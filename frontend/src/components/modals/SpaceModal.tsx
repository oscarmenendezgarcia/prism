/**
 * A new space, or the settings of one. What is seldom set is under «More settings»; deleting the space, last.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { getColumnTotals, updateSpaceStatuses, validateDirectory } from '@/api/client';
import type { Status } from '@/types';
import { StatusesEditor, StatusRow, toStatusRows } from './StatusesEditor';
import type { ApiError } from '@/api/client';
import { Modal, ModalHeader, ModalTitle, ModalBody, ModalFooter } from '@/components/shared/Modal';
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import { goAsking, unsent } from '@/utils/unsent';

const SPACE_NAME_MAX    = 100;
const TITLE_ID          = 'space-modal-title';
const KEY_PATTERN       = /^[A-Z][A-Z0-9]{1,9}$/;

const inputClass =
  'w-full bg-surface border border-border rounded-lg px-4 py-3 text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-ui duration-fast text-sm';

const statusesOf = (rows: StatusRow[]) => JSON.stringify(rows.map(({ id, name, category }) => [id, name, category]));

export function SpaceModal() {
  const spaceModal = useAppStore((s) => s.spaceModal);
  const closeModal = useAppStore((s) => s.closeSpaceModal);
  const createSpace = useAppStore((s) => s.createSpace);
  const renameSpace = useAppStore((s) => s.renameSpace);
  const openDeleteSpaceDialog = useAppStore((s) => s.openDeleteSpaceDialog);
  const isOnlySpace = useAppStore((s) => s.spaces.length <= 1);

  const [name, setName] = useState('');
  const [workingDirectory, setWorkingDirectory] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [directoryError, setDirectoryError] = useState('');
  const [key, setKey] = useState('');
  const [keyError, setKeyError] = useState('');
  const [rows, setRows] = useState<StatusRow[]>([]);
  const [moves, setMoves] = useState<Record<string, string>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [statusError, setStatusError] = useState('');
  const [more, setMore] = useState(false);
  const moreId = useId();
  const moreRef = useRef<HTMLDivElement>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const isOpen = spaceModal?.open ?? false;
  const mode = spaceModal?.mode ?? 'create';
  const space = spaceModal?.space;

  // Pre-fill and reset on open
  useEffect(() => {
    if (isOpen) {
      setDirectoryError('');
      setName(mode === 'rename' && space ? space.name : '');
      setWorkingDirectory(mode === 'rename' && space ? (space.workingDirectory ?? '') : '');
      setError('');
      setKey(mode === 'rename' && space ? (space.key ?? '') : '');
      setKeyError('');
      setRows(toStatusRows(space?.statuses));
      setMoves({});
      setCounts({});
      setStatusError('');
      setMore(false);
      if (mode === 'rename' && space) {
        getColumnTotals(space.id)
          .then(setCounts)
          .catch(() => {}); // The server still refuses to lose issues.
      }
      setSubmitting(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen, mode, space]);

  // From the store, not from when the form opened: a refused save may have saved a part.
  const currentSpace = useAppStore((s) => s.spaces.find((sp) => sp.id === space?.id)) ?? space;
  const savedStatuses: Status[] = currentSpace?.statuses ?? [];
  const removed = savedStatuses.filter((s) => !rows.some((r) => r.id === s.id));

  function handleRemoveStatus(row: StatusRow) {
    setRows(rows.filter((r) => r.rowKey !== row.rowKey));
    setStatusError('');
    // Issues cannot go to a status that is also going.
    setMoves(Object.fromEntries(Object.entries(moves).filter(([, target]) => target !== row.id)));
  }

  /** Its field may be folded away. */
  function refuseDirectory(message: string) {
    flushSync(() => {
      setDirectoryError(message);
      setMore(true);
    });
    moreRef.current?.querySelector('input')?.focus();
  }

  async function handleSubmit() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Space name is required.');
      inputRef.current?.focus();
      return;
    }
    if (trimmed.length > SPACE_NAME_MAX) {
      setError(`Name must not exceed ${SPACE_NAME_MAX} characters.`);
      return;
    }

    const trimmedKey = key.trim();
    if (mode === 'rename' && currentSpace?.key && !trimmedKey) {
      setKeyError('A space needs a key.');
      return;
    }
    if (trimmedKey && !KEY_PATTERN.test(trimmedKey)) {
      setKeyError('A key has 2 to 10 capital letters or digits and starts with a letter.');
      return;
    }

    let wd = workingDirectory.trim() || undefined;
    setSubmitting(true);
    try {
      setDirectoryError('');
      if (wd) {
        try {
          const checked = await validateDirectory(wd);
          if (!checked.isGitRepo) {
            refuseDirectory('This folder is not a git repository. Agents need one to work in.');
            return;
          }
          wd = checked.path;
        } catch (err) {
          refuseDirectory((err as Error).message);
          return;
        }
      }
      if (mode === 'create') {
        await createSpace(trimmed, wd, trimmedKey || undefined);
        closeModal();
      } else if (mode === 'rename' && space) {
        const { loadSpaces } = useAppStore.getState();
        setStatusError('');
        setKeyError('');
        // First, because the server refuses these while an agent runs, and then nothing
        // else has changed and the form stays open with the reason.
        const nextStatuses = rows.map(({ id, name: statusName, category }) => ({ ...(id && { id }), name: statusName.trim(), category }));
        if (JSON.stringify(nextStatuses) !== JSON.stringify(savedStatuses)) {
          try {
            const updated = await updateSpaceStatuses(space.id, nextStatuses, moves);
            // Saved now, whatever happens next: saving again must not create them again.
            setRows(toStatusRows(updated.statuses));
            setMoves({});
          } catch (err) {
            setStatusError((err as Error).message);
            return;
          }
          await loadSpaces();
        }
        await renameSpace(space.id, trimmed, wd ?? '', trimmedKey || undefined);
        closeModal();
      }
    } catch (err) {
      if ((err as ApiError).code === 'DUPLICATE_KEY') setKeyError((err as Error).message);
      else setError((err as Error).message || 'Failed to save space');
    } finally {
      setSubmitting(false);
    }
  }

  const isChanged = name !== (space?.name ?? '') || workingDirectory !== (space?.workingDirectory ?? '') || key !== (space?.key ?? '')
    || statusesOf(rows) !== statusesOf(toStatusRows(space?.statuses));

  return (
    <Modal open={isOpen} onClose={closeModal} labelId={TITLE_ID}>
      <ModalHeader onClose={closeModal}>
        <ModalTitle id={TITLE_ID}>
          {mode === 'create' ? 'New space' : `${space?.name ?? 'Space'} settings`}
        </ModalTitle>
      </ModalHeader>

      <ModalBody className="flex flex-col gap-4">
        {mode === 'create' && <p className="text-sm text-text-secondary">Give your space a name to organize your issues.</p>}

        <div {...unsent(isChanged && !submitting)}>
          <label htmlFor="space-name-input" className="block text-sm font-medium text-text-primary mb-1.5">
            Space name
          </label>
          <input
            id="space-name-input"
            ref={inputRef}
            className={`${inputClass} ${error ? 'border-error ring-1 ring-error' : ''}`}
            type="text"
            maxLength={SPACE_NAME_MAX}
            placeholder="e.g. Marketing, Dev, Sprint 1"
            value={name}
            onChange={(e) => { setName(e.target.value); setError(''); }}
            autoComplete="off"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmit();
              }
            }}
          />
          {error && (
            <span className="text-xs text-error mt-1 block" role="alert">{error}</span>
          )}
        </div>

        <div>
          <label htmlFor="space-key-input" className="block text-sm font-medium text-text-primary mb-1.5">
            Key {mode === 'create' && <span className="text-text-tertiary font-normal">(optional)</span>}
          </label>
          <input
            id="space-key-input"
            className={`${inputClass} font-mono max-w-[160px] ${keyError ? 'border-error ring-1 ring-error' : ''}`}
            type="text"
            maxLength={10}
            placeholder="e.g. WEB"
            value={key}
            onChange={(e) => { setKey(e.target.value.toUpperCase()); setKeyError(''); }}
            autoComplete="off"
            aria-describedby="space-key-hint"
          />
          {keyError && <span className="text-xs text-error mt-1 block" role="alert">{keyError}</span>}
          <span id="space-key-hint" className="text-xs text-text-tertiary mt-1 block">
            Issues are numbered {key.trim() || 'WEB'}-1, {key.trim() || 'WEB'}-2… Old links keep working if you change it.
          </span>
        </div>

        {mode === 'rename' && space && (
          <div>
            <StatusesEditor
              rows={rows}
              onChange={(next) => { setRows(next); setStatusError(''); }}
              counts={counts}
              removed={removed}
              moves={moves}
              onRemove={handleRemoveStatus}
              onMoveChange={(statusId, targetId) => setMoves({ ...moves, [statusId]: targetId })}
            />
            {statusError && <span className="text-xs text-error mt-1 block" role="alert">{statusError}</span>}
          </div>
        )}

        <div>
          <button
            type="button"
            aria-expanded={more}
            aria-controls={moreId}
            onClick={() => {
              flushSync(() => setMore(!more));
              moreRef.current?.scrollIntoView({ block: 'nearest' });
            }}
            className="flex items-center gap-1 h-control max-sm:touch-hit pointer-coarse:touch-hit -ml-1 pr-2 rounded-sm text-sm font-medium text-text-secondary hover:text-text-primary press focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className={`material-symbols-outlined text-lg leading-none transition-transform duration-fast ease-out ${more ? 'rotate-90' : ''}`} aria-hidden="true">chevron_right</span>
            More settings
          </button>
          {more && (
            <div ref={moreRef} id={moreId} className="mt-2">
              <label htmlFor="space-wd-input" className="block text-sm font-medium text-text-primary mb-1.5">
                Working directory <span className="text-text-tertiary font-normal">(optional)</span>
              </label>
              <input
                id="space-wd-input"
                className={`${inputClass} ${directoryError ? 'border-error ring-1 ring-error' : ''}`}
                type="text"
                placeholder="e.g. /Users/me/projects/my-app"
                value={workingDirectory}
                onChange={(e) => { setWorkingDirectory(e.target.value); setDirectoryError(''); }}
                autoComplete="off"
                aria-describedby="space-wd-hint"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSubmit(); } }}
              />
              {directoryError && (
                <span className="text-xs text-error mt-1 block" role="alert">{directoryError}</span>
              )}
              <span id="space-wd-hint" className="text-xs text-text-tertiary mt-1 block">
                A git repository on the computer that runs Prism. Only for issues with files attached by their path.
              </span>
            </div>
          )}
        </div>

        {mode === 'rename' && space && (
          <Button
            type="button"
            variant="ghost-danger"
            className="self-start -ml-4 max-sm:touch-hit pointer-coarse:touch-hit"
            disabled={isOnlySpace}
            onClick={() => goAsking(() => {
              closeModal();
              openDeleteSpaceDialog(space);
            })}
          >
            Delete space
          </Button>
        )}
      </ModalBody>

      <ModalFooter>
        <Button type="button" variant="ghost" onClick={closeModal}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={submitting}
          onClick={handleSubmit}
        >
          {submitting ? 'Saving…' : mode === 'create' ? 'Create space' : 'Save'}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
