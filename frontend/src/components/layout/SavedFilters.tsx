/**
 * Filters kept for later, inside the filter: those there are, above what can be chosen; and at the foot,
 * while something is chosen, saving it.
 */

import { useId, useState, type ReactNode } from 'react';
import type { IssueFilters, SavedFilter } from '@/types';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { FIELD } from '@/components/shared/fieldClasses';
import { MoreMenu } from '@/components/shared/MoreMenu';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import { cleanFilters, hasFilters } from '@/utils/issueFilters';

const NAME_MAX = 80;
const THUMB = 'max-sm:touch-hit pointer-coarse:touch-hit';
/** Stuck to the end of the panel, over its padding. */
const FOOT = 'sticky -bottom-4 z-10 -mx-4 -mb-4 px-4 py-3 flex flex-wrap items-center gap-2 bg-surface-elevated border-t border-border-subtle';

/** The same filters, whatever order their values were chosen in. */
function sameFilters(a: IssueFilters, b: IssueFilters): boolean {
  const canonical = (filters: IssueFilters) => JSON.stringify(
    Object.entries(cleanFilters(filters))
      .map(([field, value]) => [field, Array.isArray(value) ? [...value].sort() : value])
      .sort(([x], [y]) => String(x).localeCompare(String(y))),
  );
  return canonical(a) === canonical(b);
}

/** A name, and for one's own who can see it. */
function NameForm({ renaming, nothingOn, onSave, onCancel }: { renaming?: SavedFilter; nothingOn: boolean; onSave: (name: string, shared: boolean) => Promise<void>; onCancel: () => void }) {
  const canEdit = useCanEdit();
  const cannotSave = !renaming && nothingOn;
  const [name, setName] = useState(renaming?.name ?? '');
  const [shared, setShared] = useState(renaming?.shared ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave(name.trim(), shared);
    } catch (err) {
      // Here, with what was typed.
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form
      className={FOOT}
      onSubmit={(e) => { e.preventDefault(); if (name.trim() && !cannotSave) void save(); }}
      // Only the form, not the filter around it.
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }}
    >
      <label className="w-full max-sm:touch-hit pointer-coarse:touch-hit">
        <span className="sr-only">Name of the filter</span>
        <input
          autoFocus
          value={name}
          maxLength={NAME_MAX}
          placeholder="Name of the filter"
          onChange={(e) => setName(e.target.value)}
          data-testid="saved-filter-name"
          className={FIELD}
        />
      </label>
      {canEdit && (!renaming || renaming.mine) && (
        <label className="flex items-center gap-2 pointer-coarse:min-h-touch max-sm:min-h-touch text-sm text-text-primary cursor-pointer">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} data-testid="saved-filter-team" className="accent-primary" />
          For the whole team
        </label>
      )}
      <div className="flex gap-2 ml-auto">
        <Button type="button" variant="ghost" size="sm" className={THUMB} onClick={onCancel}>Cancel</Button>
        <Button type="submit" size="sm" className={THUMB} disabled={busy || cannotSave || !name.trim()}>Save</Button>
      </div>
      {error && <p role="alert" className="w-full text-xs text-error">{error}</p>}
    </form>
  );
}

interface SavedFiltersProps {
  saved: SavedFilter[];
  failed: boolean;
  reload: () => Promise<void>;
  onApply: (filters: IssueFilters) => void;
  onClear: () => void;
  /** What had the focus is gone: back to the panel. */
  onGone: () => void;
  /** What can be chosen, between those there are and saving it. */
  children: ReactNode;
}

export function SavedFilters({ saved, failed, reload, onApply, onClear, onGone, children }: SavedFiltersProps) {
  const spaceId = useAppStore((s) => s.activeSpaceId);
  const filters = useAppStore((s) => s.filters);
  const showToast = useAppStore((s) => s.showToast);
  const [naming, setNaming] = useState<{ renaming?: SavedFilter } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const questionId = useId();

  const stopNaming = () => { setNaming(null); onGone(); };
  const stopDeleting = () => { setDeleting(null); onGone(); };

  const save = async (name: string, shared: boolean) => {
    const renaming = naming?.renaming;
    if (renaming) await api.updateSavedFilter(spaceId, renaming.id, renaming.mine ? { name, shared } : { name });
    else await api.createSavedFilter(spaceId, { name, shared, filters });
    stopNaming();
    showToast(renaming ? 'Filter renamed' : 'Filter saved');
    await reload();
  };

  const remove = async (one: SavedFilter) => {
    setBusy(true);
    try {
      await api.deleteSavedFilter(spaceId, one.id);
      showToast('Filter deleted');
      stopDeleting();
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setBusy(false);
      await reload();
    }
  };

  return (
    <>
      {failed && <p role="status" className="text-xs text-text-secondary">Your saved filters could not be loaded.</p>}
      {saved.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="mb-1 text-xs font-medium text-text-secondary">Saved</legend>
          <ul className="max-h-filter-list overflow-y-auto">
            {saved.map((one) => (deleting === one.id ? (
              <li
                key={one.id}
                data-testid="saved-filter-confirm"
                onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); stopDeleting(); } }}
                className="flex items-center gap-1 min-h-9 pointer-coarse:min-h-touch pl-2 text-sm text-text-primary"
              >
                <span id={questionId} className="flex-1 min-w-0">Delete “{one.name}”{one.shared ? ' for the whole team' : ''}?</span>
                <Button autoFocus aria-describedby={questionId} variant="ghost" size="sm" className={THUMB} onClick={stopDeleting}>Keep</Button>
                <Button aria-describedby={questionId} variant="danger" size="sm" className={THUMB} disabled={busy} onClick={() => void remove(one)}>Delete</Button>
              </li>
            ) : (
              <li key={one.id} data-testid="saved-filter" className="flex items-center gap-1">
                <button
                  type="button"
                  aria-current={sameFilters(one.filters, filters)}
                  onClick={() => onApply(one.filters)}
                  className="flex flex-1 min-w-0 items-center gap-2 min-h-9 max-sm:min-h-touch pointer-coarse:min-h-touch px-2 rounded-lg text-sm font-semibold text-left text-text-primary aria-[current=true]:text-on-primary-container hover:bg-surface-variant focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                >
                  <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">bookmark</span>
                  <span className="truncate">{one.name}</span>
                  {one.shared && <span className="flex-shrink-0 text-xs font-normal text-text-secondary">Team</span>}
                </button>
                {one.canChange && (
                  <MoreMenu
                    label={`More for ${one.name}`}
                    items={[
                      { id: 'rename', label: 'Rename', icon: 'edit' },
                      { id: 'delete', label: 'Delete filter', icon: 'delete', danger: true, separated: true },
                    ]}
                    onSelect={(id) => { if (id === 'rename') setNaming({ renaming: one }); else setDeleting(one.id); }}
                  />
                )}
              </li>
            )))}
          </ul>
        </fieldset>
      )}

      {children}

      {naming ? (
        <NameForm key={naming.renaming?.id} renaming={naming.renaming} nothingOn={!hasFilters(filters)} onSave={save} onCancel={stopNaming} />
      ) : hasFilters(filters) && (
        <div className={FOOT}>
          {/* From sm on, Clear is beside what is chosen, in the row above the board. */}
          <Button variant="ghost" size="sm" className="sm:hidden max-sm:touch-hit" data-testid="filter-clear-panel" onClick={onClear}>Clear</Button>
          <Button variant="secondary" size="sm" className={`ml-auto ${THUMB}`} data-testid="save-filter" onClick={() => setNaming({})}>Save this filter</Button>
        </div>
      )}
    </>
  );
}
