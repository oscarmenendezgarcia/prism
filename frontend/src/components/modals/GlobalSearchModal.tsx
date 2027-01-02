/**
 * GlobalSearchModal — search across spaces (⌘K / Ctrl+K), of issues and of documents: one kind at
 * a time, the one being looked at first.
 *
 * Layout: text input at top (auto-focused), results list below with:
 *   - an issue: title, truncated description preview, spaceName badge + column badge
 *   - a document: name, the issue that made it, who added it and when, spaceName badge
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
import { ArtifactIconTile } from '@/components/artifacts/ArtifactProgress';
import { Marked } from '@/components/artifacts/Marked';
import { Button } from '@/components/shared/Button';
import { Modal } from '@/components/shared/Modal';
import { Select } from '@/components/shared/Select';
import { SEGMENTS, segment } from '@/components/shared/segment';
import { useCommandBar, type BarState } from '@/hooks/useCommandBar';
import { MOST_SHOWN, useGlobalSearch } from '@/hooks/useGlobalSearch';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import { artifactTypeLabel } from '@/utils/artifacts';
import { explainAnswer } from '@/utils/commandBar';
import { wordsOf } from '@/utils/findArtifacts';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { plainText } from '@/utils/plainText';
import { IS_MAC, isTouch } from '@/utils/platform';
import type { ArtifactFound, BarProblem, SearchResult } from '@/types';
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

/** How many were found, as it is said. */
const countOf = (found: unknown[]) => (found.length > MOST_SHOWN ? `${MOST_SHOWN}+` : `${found.length}`);

/**
 * The look of an option. The arrows move through them, so the chosen one changes at once. Going to
 * the last one also brings into view the line that may follow it.
 */
const option = (selected: boolean) =>
  `px-4 last:scroll-mb-12 cursor-pointer border-b border-border/50 last:border-b-0 ${selected ? 'bg-primary/10' : 'hover:bg-surface-variant'}`;

const SPACE_BADGE = 'text-xs px-1.5 py-0.5 rounded-full bg-surface-elevated border border-border text-text-secondary font-medium';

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
      className={`flex flex-col gap-1 py-3 ${option(selected)}`}
    >
      {/* Title row */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-text-primary truncate flex-1">
          {task.key && <span className="font-mono text-xs text-text-secondary mr-2">{task.key}</span>}
          {task.title}
        </span>
        {/* At most half of the row, so that the title can be read: a long space name is what gives way. */}
        <div className="flex items-center gap-1.5 shrink-0 max-w-1/2">
          <span className={`truncate ${SPACE_BADGE}`}>
            {spaceName}
          </span>
          <span className={`shrink-0 max-w-full truncate text-xs px-1.5 py-0.5 rounded-full font-medium ${colColor}`}>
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

interface ArtifactItemProps {
  result:   ArtifactFound;
  words:    string[];
  selected: boolean;
  onSelect: () => void;
  id:       string;
}

/** A document: what it is, the issue that made it, who added it and when, and its space. */
function ArtifactItem({ result: { artifact, spaceName }, words, selected, onSelect, id }: ArtifactItemProps) {
  const { name, producer, createdBy, createdAt } = artifact;
  return (
    <li id={id} role="option" aria-selected={selected} onClick={onSelect} className={`flex items-center gap-3 py-2.5 ${option(selected)}`}>
      <ArtifactIconTile name={name} />
      <span className="flex-1 min-w-0">
        <span className="block truncate text-sm font-medium text-text-primary"><Marked text={name} words={words} /></span>
        <span className="block truncate text-xs text-text-secondary">
          {producer ? <Marked text={[producer.key, producer.title].filter(Boolean).join(' ')} words={words} /> : artifactTypeLabel(name)}
          {' · '}<Marked text={createdBy} words={words} />, {formatRelativeTime(createdAt)}
        </span>
      </span>
      <span className={`max-w-[40%] truncate shrink-0 ${SPACE_BADGE}`}>{spaceName}</span>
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
      className={`flex items-center gap-3 min-h-touch py-2 ${option(selected)}`}
    >
      <span className="material-symbols-outlined text-[20px] leading-none text-primary shrink-0" aria-hidden="true">bolt</span>
      <span className="flex-1 min-w-0 truncate text-sm text-text-primary">
        <b className="font-semibold">Ask Prism</b> <span className="text-text-secondary">“{phrase}”</span>
      </span>
      {spaceName && (
        <span className={`max-w-[40%] truncate shrink-0 ${SPACE_BADGE}`}>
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
  const { query, setQuery, results, artifacts, status, error, searched, settled } = useGlobalSearch();
  const hasModel = useModel(open);
  const { state, ask, accept, leave } = useCommandBar(onClose);
  /** The option chosen with the arrows. Null: the one that Enter is most likely for. */
  const [chosen, setChosen] = useState<number | null>(null);
  /** Enter was pressed before the search answered: it acts when it does. */
  const [enterWaits, setEnterWaits] = useState(false);

  /** Issues or artifacts, once chosen. */
  const [kind, setKind] = useState<'issues' | 'artifacts' | null>(null);

  const inLibrary         = useAppStore((s) => s.view === 'artifacts');
  const setView           = useAppStore((s) => s.setView);
  const openArtifact      = useAppStore((s) => s.openArtifact);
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
  // First the kind being looked at, unless there is none of it.
  const preferred = kind ?? (inLibrary || results.length === 0 ? 'artifacts' : 'issues');
  const kindShown = artifacts.length > 0 ? preferred : 'issues';
  const ofKind: Array<SearchResult | ArtifactFound> = kindShown === 'artifacts' ? artifacts : results;
  const found = searching && phrase ? ofKind.slice(0, MOST_SHOWN) : [];
  const words = wordsOf(searched);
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
    setQuery(useAppStore.getState().globalSearchStart);
    setKind(null);
    setChosen(null);
    setEnterWaits(false);
    // At once: it opens with no animation, and the first key typed must land in the field.
    inputRef.current?.focus();
    // Emptied, so that it does not open again with what was found before.
    return () => { setQuery(''); leave(); };
  }, [open, setQuery, leave]);

  // Reset selection when results change.
  useEffect(() => { setChosen(null); }, [results, artifacts, kindShown]);

  // Scroll selected item into view.
  useEffect(() => {
    if (!listRef.current) return;
    const selected = listRef.current.querySelector('[aria-selected="true"]');
    selected?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, kindShown]);

  const activateResult = useCallback(
    async (result: SearchResult | ArtifactFound) => {
      onClose();
      // Switch to the result's space if needed, then load board + open detail.
      setActiveSpace(result.spaceId);
      if ('artifact' in result) {
        // Its page, over the library it is in.
        setView('artifacts');
        openArtifact(result.artifact.id, { kind: 'artifacts' });
        return loadBoard();
      }
      await loadBoard();
      openDetailPanel(result.task);
    },
    [onClose, setActiveSpace, setView, openArtifact, loadBoard, openDetailPanel]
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
    if (!next.trim()) setKind(null);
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
  const showNoMatch  = searching && !error && phrase.length > 0 && searched.length > 0 && found.length === 0;
  const noMatch      = artifacts.length > 0 ? 'No issues match' : 'No matches for';
  const showLoading  = (searching && status === 'loading') || state.step === 'thinking';
  const showError    = searching && error !== null && phrase.length > 0;
  const showList     = searching || canAsk;
  /** For whoever does not see it: a suggestion is not here, since it takes the focus. */
  const spoken = state.step === 'thinking' ? 'Prism is thinking…'
    : state.step === 'space' ? 'Choose which space it is for.'
    : why ? `${why.title} ${why.hint}`
      : showNoMatch ? `${noMatch} “${searched}”`
        : showResults && artifacts.length > 0 ? `Issues: ${countOf(results)}. Artifacts: ${countOf(artifacts)}. Showing ${kindShown}.` : '';
  const label        = hasModel ? 'Search issues and artifacts in every space, or say what to do' : 'Search issues and artifacts in every space';

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelId={titleId}
      className="max-w-[560px] overflow-hidden"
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
          placeholder={hasModel ? 'Search, or say what to do…' : 'Search issues and artifacts…'}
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
        <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-text-tertiary border border-border rounded shrink-0">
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

      {searching && phrase && artifacts.length > 0 && (
        <div className="px-4 pt-3 pb-1">
          <div role="group" aria-label="Show" className={`inline-flex ${SEGMENTS}`}>
            {([['issues', 'Issues', results], ['artifacts', 'Artifacts', artifacts]] as const).map(([id, name, all]) => (
              <button
                key={id}
                type="button"
                aria-pressed={kindShown === id}
                // The arrows go on from the field. Under a finger it would bring the keyboard over the list.
                onClick={() => { setKind(id); if (!isTouch()) inputRef.current?.focus(); }}
                className={`${segment(kindShown === id)} px-3`}
              >
                {name} <span className="text-xs font-bold text-text-tertiary tabular-nums">{countOf(all)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results list */}
      {showList && <div className="overflow-y-auto max-h-[360px]">
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-label="Search results"
        >
          {canAsk && (
            <AskItem id={`${listboxId}-item-0`} phrase={phrase} spaceName={openSpace?.name} selected={selectedIndex === 0} onSelect={() => askPrism()} />
          )}

          {found.map((result, i) => ('artifact' in result ? (
            <ArtifactItem
              key={result.artifact.id}
              id={`${listboxId}-item-${firstResult + i}`}
              result={result}
              words={words}
              selected={firstResult + i === selectedIndex}
              onSelect={() => activateResult(result)}
            />
          ) : (
            <ResultItem
              key={result.task.id}
              id={`${listboxId}-item-${firstResult + i}`}
              result={result}
              selected={firstResult + i === selectedIndex}
              onSelect={() => activateResult(result)}
            />
          )))}
        </ul>
        {showResults && ofKind.length > MOST_SHOWN && (
          <p className="px-4 py-3 border-t border-border/50 text-xs text-text-secondary">The first {MOST_SHOWN}. Add a word to find the others.</p>
        )}
      </div>}

      {showNoMatch && (
        <p className="px-4 py-8 text-center text-sm text-text-secondary">
          {noMatch}{' '}
          <span className="font-medium text-text-primary">"{searched}"</span>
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

      {/* Footer hint, where there is room for it and the list */}
      {(showResults || canAsk) && (
        <div className="pointer-coarse:hidden not-tall:hidden flex items-center gap-3 px-4 py-2 border-t border-border text-[11px] text-text-tertiary">
          <span><kbd className="font-mono">↑↓</kbd> navigate</span>
          <span><kbd className="font-mono">↵</kbd> {canAsk && selectedIndex === 0 ? 'ask' : 'open'}</span>
          {canAsk && <span><kbd className="font-mono">{IS_MAC ? '⌘↵' : 'Ctrl ↵'}</kbd> ask Prism</span>}
          <span><kbd className="font-mono">esc</kbd> close</span>
        </div>
      )}
    </Modal>
  );
}
