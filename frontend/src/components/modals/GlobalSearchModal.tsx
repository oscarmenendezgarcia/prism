/**
 * GlobalSearchModal — cross-space task search (⌘K / Ctrl+K).
 *
 * Layout: text input at top (auto-focused), results list below with:
 *   - task title, truncated description preview
 *   - spaceName badge + column badge
 *
 * States: empty, loading, error, results, no-results.
 * Arrow Up/Down moves selection; Enter activates; Escape closes (shared Modal).
 *
 * On a server with a model for the bar, whoever may change issues can also ask it to act: the
 * first option sends the phrase, and only then. Its suggestion, or why there is none, takes the
 * place of the results. Without a model there is only the search.
 *
 * ADR-1 (global-search): uses shared <Modal> for portal, backdrop, Escape, focus trap.
 */

import { useEffect, useMemo, useRef, useState, useCallback, useId, type KeyboardEvent } from 'react';
import { getCommandBar } from '@/api/client';
import { Button } from '@/components/shared/Button';
import { Modal } from '@/components/shared/Modal';
import { Select } from '@/components/shared/Select';
import { useCommandBar, type BarState } from '@/hooks/useCommandBar';
import { useGlobalSearch } from '@/hooks/useGlobalSearch';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import { explainAnswer } from '@/utils/commandBar';
import { plainText } from '@/utils/plainText';
import { IS_MAC, isTouch } from '@/utils/platform';
import type { BarProblem, SearchResult } from '@/types';
import { CommandBarSuggestion } from './CommandBarSuggestion';

// ---------------------------------------------------------------------------
// Column display helpers
// ---------------------------------------------------------------------------

const COLUMN_COLORS: Record<string, string> = {
  'todo':        'text-text-secondary bg-surface-variant',
  'in-progress': 'text-primary bg-primary/10',
  'done':        'text-success bg-success/10',
};

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

interface ResultItemProps {
  result:   SearchResult;
  selected: boolean;
  onSelect: () => void;
  id:       string;
}

function ResultItem({ result, selected, onSelect, id }: ResultItemProps) {
  const { task, spaceId, spaceName, column } = result;
  const colLabel = useAppStore((s) =>
    s.spaces.find((sp) => sp.id === spaceId)?.statuses?.find((st) => st.id === task.statusId)?.name) ?? column;
  const colColor = COLUMN_COLORS[task.category ?? column] ?? 'text-text-secondary bg-surface-variant';
  const description = useMemo(() => plainText(task.description ?? ''), [task.description]);

  return (
    <li
      id={id}
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={`flex flex-col gap-1 px-4 py-3 cursor-pointer transition-ui duration-fast border-b border-border/50 last:border-b-0 ${
        selected ? 'bg-primary/10' : 'hover:bg-surface-variant'
      }`}
    >
      {/* Title row */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-text-primary truncate flex-1">
          {task.key && <span className="font-mono text-xs text-text-secondary mr-2">{task.key}</span>}
          {task.title}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs px-1.5 py-0.5 rounded-full bg-surface-elevated border border-border text-text-secondary font-medium">
            {spaceName}
          </span>
          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${colColor}`}>
            {colLabel}
          </span>
        </div>
      </div>
      {/* Description preview */}
      {description && (
        <p className="text-xs text-text-secondary line-clamp-1">
          {description}
        </p>
      )}
    </li>
  );
}

/** The option that sends the phrase to the model. */
function AskItem({ id, phrase, spaceName, selected, onSelect }: { id: string; phrase: string; spaceName: string | undefined; selected: boolean; onSelect: () => void }) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={`flex items-center gap-3 min-h-touch px-4 py-2 cursor-pointer transition-ui duration-fast border-b border-border/50 last:border-b-0 ${
        selected ? 'bg-primary/10' : 'hover:bg-surface-variant'
      }`}
    >
      <span className="material-symbols-outlined text-[20px] leading-none text-primary shrink-0" aria-hidden="true">bolt</span>
      <span className="flex-1 min-w-0 truncate text-sm text-text-primary">
        <b className="font-semibold">Ask Prism</b> <span className="text-text-secondary">“{phrase}”</span>
      </span>
      {spaceName && (
        <span className="max-w-[40%] truncate text-xs px-1.5 py-0.5 rounded-full bg-surface-elevated border border-border text-text-secondary font-medium shrink-0">
          {spaceName}
        </span>
      )}
    </li>
  );
}

/** Why there is nothing to accept. Null while there is, or while nothing was asked. */
function explain(state: BarState): { title: string; hint: string } | null {
  if (state.step === 'failed') return { title: state.message, hint: 'Nothing was changed. You can still search.' };
  return state.step === 'unclear' ? explainAnswer(state.answer) : null;
}

interface NoSuggestionProps {
  title: string;
  hint: string;
  /** The ones to choose from, when the phrase matches several. */
  issues: NonNullable<BarProblem['issues']>;
  canRetry: boolean;
  onAsk: (taskId?: string) => void;
  onLeave: () => void;
}

/** Why there is no suggestion, and what to do: choose, say it another way, or try again. */
function NoSuggestion({ title, hint, issues, canRetry, onAsk, onLeave }: NoSuggestionProps) {
  const titleRef = useRef<HTMLParagraphElement>(null);
  // With a keyboard the focus stays in the phrase, to correct it. Under a finger the phrase let it go.
  useEffect(() => { if (isTouch()) titleRef.current?.focus(); }, [title]);
  return (
    <div className="flex flex-col min-h-0">
      <div className="flex flex-col gap-1 px-4 pt-3 pb-3">
        <p ref={titleRef} tabIndex={-1} className="outline-none text-base font-bold text-text-primary tracking-tight break-words">{title}</p>
        <p className="text-sm text-text-secondary">{hint}</p>
      </div>
      {issues.length > 0 && (
        <ul aria-label="Issues to choose from" className="overflow-y-auto border-t border-border-subtle">
          {issues.map(({ id, key, title: issueTitle }) => (
            <li key={id} className="border-b border-border/50 last:border-b-0">
              <button
                type="button"
                onClick={() => onAsk(id)}
                className="w-full min-h-touch px-4 py-2.5 text-left text-sm text-text-primary break-words hover:bg-surface-variant focus:outline-none focus-visible:bg-primary/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              >
                {key && <span className="font-mono text-xs text-text-secondary mr-2">{key}</span>}
                {issueTitle}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end gap-2 px-4 py-3 border-t border-border-subtle">
        <Button type="button" variant="ghost" className="pointer-coarse:h-touch" onClick={onLeave}>Back to search</Button>
        {canRetry && <Button type="button" className="pointer-coarse:h-touch" onClick={() => onAsk()}>Try again</Button>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// GlobalSearchModal
// ---------------------------------------------------------------------------

interface GlobalSearchModalProps {
  open:    boolean;
  onClose: () => void;
}

/** Whether to offer the model: this server has one, and this person may change issues. */
function useModel(open: boolean): boolean {
  const canEdit = useCanEdit();
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!open || !canEdit) return;
    let current = true;
    // Asked on every opening: it can be turned on and off without reloading the page.
    getCommandBar().then(({ model }) => { if (current) setOn(model); }).catch(() => { if (current) setOn(false); });
    return () => { current = false; };
  }, [open, canEdit]);
  return on && canEdit;
}

export function GlobalSearchModal({ open, onClose }: GlobalSearchModalProps) {
  const { query, setQuery, results, status, error, settled } = useGlobalSearch();
  const hasModel = useModel(open);
  const { state, ask, accept, leave } = useCommandBar(onClose);
  /** The option chosen with the arrows. Null: the one that Enter is most likely for. */
  const [chosen, setChosen] = useState<number | null>(null);
  /** Enter was pressed before the search answered: it acts when it does. */
  const [enterWaits, setEnterWaits] = useState(false);

  const setActiveSpace    = useAppStore((s) => s.setActiveSpace);
  const openDetailPanel   = useAppStore((s) => s.openDetailPanel);
  const loadBoard         = useAppStore((s) => s.loadBoard);
  const spaces            = useAppStore((s) => s.spaces);
  const openSpace         = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId));

  const inputRef    = useRef<HTMLInputElement>(null);
  const listRef     = useRef<HTMLUListElement>(null);
  const titleId     = useId();
  const spaceSelectId = useId();

  const phrase = query.trim();
  const searching = state.step === 'idle';
  /** What the model said, or is asked, is about the phrase as it is now. */
  const answered = !searching && state.phrase === phrase;
  const canAsk = hasModel && phrase.length > 0 && !answered;
  const found = searching ? results : [];
  const firstResult = canAsk ? 1 : 0;
  const optionCount = firstResult + found.length;
  const selectedIndex = chosen ?? (found.length > 0 ? firstResult : 0);
  const why = explain(state);
  const choices = state.step === 'unclear' ? state.answer.problem?.issues ?? [] : [];
  /** The space the phrase is for: once asked, the one it was asked in. */
  const askedSpaceId = 'spaceId' in state ? state.spaceId : openSpace?.id;

  // Auto-focus input and reset state when modal opens; let go of the suggestion when it closes.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setChosen(null);
    setEnterWaits(false);
    // At once: it opens with no animation, and the first key typed must land in the field.
    inputRef.current?.focus();
    return leave;
  }, [open, setQuery, leave]);

  // Reset selection when results change.
  useEffect(() => { setChosen(null); }, [results]);

  // Scroll selected item into view.
  useEffect(() => {
    if (!listRef.current) return;
    const selected = listRef.current.querySelector('[aria-selected="true"]');
    selected?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const activateResult = useCallback(
    async (result: SearchResult) => {
      onClose();
      // Switch to the result's space if needed, then load board + open detail.
      setActiveSpace(result.spaceId);
      await loadBoard();
      openDetailPanel(result.task);
    },
    [onClose, setActiveSpace, loadBoard, openDetailPanel]
  );

  const askPrism = (spaceId = askedSpaceId, taskId?: string) => {
    // On a phone the keyboard goes, and leaves the room to what Prism answers.
    if (isTouch()) inputRef.current?.blur();
    void ask(phrase, spaceId, taskId);
  };

  const backToSearch = () => {
    leave();
    inputRef.current?.focus();
  };

  const changeQuery = (next: string) => {
    setQuery(next);
    setEnterWaits(false);
    setChosen(null);
    // A suggestion is for the phrase it came from. A question stays in sight while it is answered.
    // But the issues to choose from were for the phrase as it was.
    if (!next.trim() || !why || choices.length > 0) leave();
  };

  const activateSelected = () => {
    if (canAsk && selectedIndex === 0) askPrism();
    else if (found[selectedIndex - firstResult]) void activateResult(found[selectedIndex - firstResult]);
  };

  // activateSelected is left out on purpose: the one of the render where the search settles is right.
  useEffect(() => {
    if (!enterWaits || !settled) return;
    setEnterWaits(false);
    activateSelected();
  }, [enterWaits, settled]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setChosen(Math.max(0, Math.min(selectedIndex + 1, optionCount - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setChosen(Math.max(selectedIndex - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat || !phrase) return;
      if (canAsk && (e.metaKey || e.ctrlKey || !searching)) askPrism();
      else if (why) askPrism();
      else if (!searching) return;
      else if (settled || chosen !== null) activateSelected();
      else setEnterWaits(true);
    }
  };

  const listboxId = `${titleId}-listbox`;

  // Render
  const showResults  = found.length > 0;
  const showNoMatch  = searching && status === 'idle' && phrase.length > 0 && results.length === 0;
  const showLoading  = (searching && status === 'loading') || state.step === 'thinking';
  const showError    = searching && status === 'error';
  const showList     = searching || canAsk;
  /** For whoever does not see it: a suggestion is not here, since it takes the focus. */
  const spoken = state.step === 'thinking' ? 'Prism is thinking…'
    : state.step === 'space' ? 'Choose which space it is for.'
    : why ? `${why.title} ${why.hint}`
      : showNoMatch ? `No matches for “${phrase}”` : '';
  const label        = hasModel ? 'Search issues in every space, or say what to do' : 'Search tasks across all spaces';

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelId={titleId}
      className="max-w-[560px]"
      instant
      atTop
    >
      {/* Search input — no ModalHeader so the input IS the header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
        <span
          className="material-symbols-outlined text-text-secondary text-[20px] leading-none shrink-0"
          aria-hidden="true"
        >
          search
        </span>
        <input
          ref={inputRef}
          id={titleId}
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder={hasModel ? 'Search, or say what to do…' : 'Search tasks…'}
          value={query}
          onChange={(e) => changeQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label={label}
          aria-controls={showList ? listboxId : undefined}
          aria-activedescendant={
            optionCount > 0 ? `${listboxId}-item-${selectedIndex}` : undefined
          }
          aria-autocomplete="list"
          role="combobox"
          aria-expanded={optionCount > 0}
          className="flex-1 min-w-0 bg-transparent text-text-primary placeholder:text-text-tertiary text-sm focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {showLoading && (
          <span
            className="inline-block w-4 h-4 rounded-full border-2 border-text-disabled border-t-primary animate-spin shrink-0"
            aria-label={state.step === 'thinking' ? 'Prism is thinking…' : 'Loading results…'}
            role="img"
          />
        )}
        {query && (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => { changeQuery(''); inputRef.current?.focus(); }}
            className="inline-flex items-center justify-center w-6 h-6 touch-hit rounded-full text-text-secondary hover:bg-surface-variant hover:text-text-primary shrink-0 press focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">close</span>
          </button>
        )}
        <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-text-disabled border border-border rounded shrink-0">
          ESC
        </kbd>
      </div>

      <p role="status" className="sr-only">{spoken}</p>

      {/* Which space the phrase is for: always in sight, and changing it asks again there. */}
      {!searching && (
        <div className="flex items-center gap-1 px-4 pt-3 text-sm text-text-secondary">
          <label htmlFor={spaceSelectId}>{state.step === 'space' ? 'Which space is it for?' : 'Space'}</label>
          <Select
            id={spaceSelectId}
            inset={2}
            wrapperClassName="pointer-coarse:min-h-touch"
            className="max-w-full h-8 pointer-coarse:h-touch rounded-full bg-transparent font-semibold text-text-primary text-sm truncate cursor-pointer hover:bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            value={askedSpaceId ?? ''}
            onChange={(e) => askPrism(e.target.value)}
          >
            {!askedSpaceId && <option value="" disabled>Choose a space</option>}
            {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </div>
      )}

      {state.step === 'thinking' && <p className="px-4 pt-1 pb-5 text-sm text-text-secondary">Thinking…</p>}
      {state.step === 'space' && <p className="px-4 pt-1 pb-5 text-sm text-text-secondary">Nothing is done until you see it and accept it.</p>}
      {state.step === 'suggested' && (
        <CommandBarSuggestion key={state.suggestion.id} state={state} onAccept={accept} onAskAgain={() => askPrism()} onCancel={backToSearch} />
      )}
      {why && (
        <NoSuggestion {...why} issues={choices} canRetry={state.step === 'failed'} onAsk={(taskId) => askPrism(undefined, taskId)} onLeave={backToSearch} />
      )}

      {/* Results list */}
      {showList && <ul
        ref={listRef}
        id={listboxId}
        role="listbox"
        aria-label="Search results"
        className="overflow-y-auto max-h-[360px]"
      >
        {canAsk && (
          <AskItem id={`${listboxId}-item-0`} phrase={phrase} spaceName={openSpace?.name} selected={selectedIndex === 0} onSelect={() => askPrism()} />
        )}

        {found.map((result, i) => (
          <ResultItem
            key={result.task.id}
            id={`${listboxId}-item-${firstResult + i}`}
            result={result}
            selected={firstResult + i === selectedIndex}
            onSelect={() => activateResult(result)}
          />
        ))}
      </ul>}

      {showNoMatch && (
        <p className="px-4 py-8 text-center text-sm text-text-secondary">
          No matches for{' '}
          <span className="font-medium text-text-primary">"{phrase}"</span>
        </p>
      )}

      {showError && (
        <p className="px-4 py-8 text-center text-sm text-error" role="alert">
          {error?.message ?? 'Search failed. Please try again.'}
        </p>
      )}

      {!phrase && (
        <p className="px-4 py-6 text-center text-xs text-text-tertiary">
          {hasModel ? 'Type to search every space, or say what to do: “move WEB-12 to Done”' : 'Type to search across all spaces'}
        </p>
      )}

      {/* Footer hint */}
      {(showResults || canAsk) && (
        <div className="pointer-coarse:hidden flex items-center gap-3 px-4 py-2 border-t border-border text-[11px] text-text-tertiary">
          <span><kbd className="font-mono">↑↓</kbd> navigate</span>
          <span><kbd className="font-mono">↵</kbd> {canAsk && selectedIndex === 0 ? 'ask' : 'open'}</span>
          {canAsk && <span><kbd className="font-mono">{IS_MAC ? '⌘↵' : 'Ctrl ↵'}</kbd> ask Prism</span>}
          <span><kbd className="font-mono">esc</kbd> close</span>
        </div>
      )}
    </Modal>
  );
}
