/**
 * Task detail & edit panel — unified right slide-over.
 *
 * All viewports: fixed right-side panel (slide-over), tabbed layout.
 *   - Mobile (<768px): w-full (fullscreen).
 *   - Desktop (≥768px): md:w-[420px] lg:w-[520px].
 *
 * Clicking a .md attachment skips the AttachmentModal preview and opens the
 * MarkdownModal reader directly (one click to read a document).
 *
 * ADR-1 (task-detail-edit):
 *  - App-level render prevents z-index stacking issues with column containers.
 *  - Reuses existing PUT endpoint via store.updateTask — no new backend code.
 *  - ARIA role="dialog" with focus trap and focus-return on close.
 */

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import { LabelsInput } from '@/components/shared/LabelsInput';
import { AssigneeSelect } from '@/components/shared/AssigneeSelect';
import { ChildIssues } from '@/components/board/ChildIssues';
import { IssueHistory } from '@/components/board/IssueHistory';
import { isOverdue, parentIssueOf, PRIORITIES, priorityOf, statusDotClass, TYPES } from '@/utils/issues';
import { BADGE_CLASSES, BADGE_TEXT } from '@/components/shared/Badge';
import { Select } from '@/components/shared/Select';
import { CommentsSection } from '@/components/board/CommentsSection';
import { WorkerPanel } from '@/components/board/WorkerPanel';
import { WaitPanel } from '@/components/board/WaitPanel';
import { ReviewerSelect } from '@/components/board/ReviewerSelect';
import { WorkerMark } from '@/components/shared/WorkerChip';
import { DependsOnSection } from '@/components/board/DependsOnSection';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useVisibleArea } from '@/hooks/useVisibleArea';
import { IssueResults, IssueSource } from '@/components/artifacts/IssueArtifacts';
import { SECTION_LABEL } from '@/components/artifacts/ArtifactProgress';
import { useMediaQuery, WIDE_LAYOUT } from '@/hooks/useMediaQuery';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { duration, ease, prefersReducedMotion } from '@/utils/motion';
import * as api from '@/api/client';
import type { Comment, Priority, Task, TaskType, UpdateTaskPayload } from '@/types';
import { keepFieldFocus } from '@/utils/touch';

// ---------------------------------------------------------------------------
// Shared input style for the details column's editable fields
// so they read as a set. The read-only ID box reuses the same surface tokens
// (bg/border/radius/inset) inline since it's a <span>, not an <input>.
// ---------------------------------------------------------------------------

/** «B · Papel»: the label above its value, two to a row, on a phone and beside the document alike. */
const FIELD = 'flex flex-col gap-[3px] min-w-0';
const SIDE_LABEL = 'text-xs text-text-tertiary';
/** The value and what says it at a glance (a dot, an icon), in one line of 24px. */
const FIELD_VALUE = 'flex items-center gap-[7px] min-h-6 min-w-0';

// A value until pointed at: the column is read far more often than edited.
// The text sits where a plain value would; pointed at, a tint spreads around it without moving it.
const DETAIL_FIELD_BASE =
  'h-6 px-0 rounded-sm bg-transparent border-0 appearance-none text-field font-semibold cursor-pointer ' +
  // The placeholder stays as large as the values beside it: under a finger only what is typed is 16px.
  'placeholder:text-text-tertiary placeholder:text-[13.5px] placeholder:font-medium hover:bg-surface-variant pointer-fine:hover:shadow-[0_0_0_4px_var(--color-surface-variant)] ' +
  'focus:bg-surface pointer-fine:focus:shadow-[0_0_0_4px_var(--color-surface)] focus:cursor-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary pointer-coarse:touch-pad-6 ' +
  'disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-fast';
const DETAIL_FIELD_CLASS = `${DETAIL_FIELD_BASE} text-text-primary`;
// A select of the column: as wide as its value, so that its chevron follows the text. Where the
// browser cannot size a select to its value, it stays as wide as the column.
const DETAIL_SELECT = 'w-full max-w-full field-sizing-content supports-[field-sizing:content]:w-auto';
const DETAIL_INPUT_CLASS = `w-full ${DETAIL_FIELD_CLASS}`;

/** How long a click on the description waits to be sure it is not the start of a double click. */
const DESCRIPTION_CLICK_DELAY_MS = 250;

// ---------------------------------------------------------------------------
// Copy-to-clipboard helper
// ---------------------------------------------------------------------------

async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(text);
  } else {
    // Fallback for non-HTTPS or older browsers.
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  }
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Task detail panel — no props required.
 * Reads detailTask from the store; renders null when the panel is closed.
 */
export function TaskDetailPanel(): React.ReactElement | null {
  const detailTask           = useAppStore((s) => s.detailTask);
  const closeDetailPanel     = useAppStore((s) => s.closeDetailPanel);
  const updateTask           = useAppStore((s) => s.updateTask);
  const addComment           = useAppStore((s) => s.addComment);
  const patchComment         = useAppStore((s) => s.patchComment);
  const detailLoaded         = useAppStore((s) => s.detailLoaded);
  const detailFailed         = useAppStore((s) => s.detailFailed);
  const allEpics             = useAppStore((s) => s.epics);
  const moveTask             = useAppStore((s) => s.moveTask);
  const statuses             = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId)?.statuses) ?? [];
  const openDetailPanel      = useAppStore((s) => s.openDetailPanel);
  const showToast            = useAppStore((s) => s.showToast);
  const openAttachmentModal  = useAppStore((s) => s.openAttachmentModal);
  const canEdit              = useCanEdit();
  const openMarkdownModal    = useAppStore((s) => s.openMarkdownModal);
  const activeSpaceId        = useAppStore((s) => s.activeSpaceId);

  const isOpen = detailTask !== null;
  // A card only has the beginning of the description, and what is on screen until the whole
  // issue arrives must never be saved: it would cut the description short for good.
  const descriptionReady = detailLoaded && !detailTask?.descriptionTruncated;

  // Keeps "Created 5 min ago" true while the panel stays open.
  const [, setClockTick] = useState(0);
  useEffect(() => {
    if (!isOpen) return undefined;
    const id = setInterval(() => setClockTick((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, [isOpen]);

  // ── Local field state ────────────────────────────────────────────────────

  const [localTitle, setLocalTitle]             = useState('');
  const [localAssigned, setLocalAssigned]       = useState('');
  const [localDescription, setLocalDescription] = useState('');
  /** The description shows as Markdown until someone starts editing it. */
  const [editingDescription, setEditingDescription] = useState(false);
  const [localEstimate, setLocalEstimate]       = useState('');
  const [localDueDate, setLocalDueDate]         = useState('');
  const [activityTab, setActivityTab]           = useState<'comments' | 'history'>('comments');
  const [localDependsOn, setLocalDependsOn]     = useState<string[]>([]);
  /** With room for a column beside the main one, the fields go there; on a phone, all is one column. */
  const wide = useMediaQuery(WIDE_LAYOUT);
  const [isCopied, setIsCopied]                 = useState(false);
  /** Index of attachment currently being fetched for direct .md → reader opening. */
  const [loadingAttachmentIndex, setLoadingAttachmentIndex] = useState<number | null>(null);

  // Track initial values to detect actual changes on blur.
  const savedTitle       = useRef('');
  const savedAssigned    = useRef('');
  /** What the description said when this edit of it began. */
  const descriptionBase  = useRef('');

  // ── Refs for focus management ────────────────────────────────────────────

  const panelRef         = useRef<HTMLDivElement | null>(null);
  const titleInputRef    = useRef<HTMLTextAreaElement | null>(null);
  const descTextareaRef  = useRef<HTMLTextAreaElement | null>(null);
  const descViewRef      = useRef<HTMLDivElement | null>(null);
  /** A click on the rendered description waiting to become an edit. */
  const descClickTimer   = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Element that triggered the panel open — focus returns here on close. */
  const triggerRef       = useRef<Element | null>(null);

  // ── Sync local state when detailTask changes ─────────────────────────────

  useEffect(() => {
    if (!detailTask) return;

    setLocalTitle(detailTask.title);
    setLocalAssigned(detailTask.assigned ?? '');
    setLocalDescription(detailTask.description ?? '');
    descriptionBase.current = detailTask.description ?? '';
    setEditingDescription(false);
    clearTimeout(descClickTimer.current);
    setLocalEstimate(detailTask.estimate != null ? String(detailTask.estimate) : '');
    setLocalDueDate(detailTask.dueDate ?? '');
    setActivityTab('comments');
    setLocalDependsOn(detailTask.dependsOn ?? []);

    savedTitle.current    = detailTask.title;
    savedAssigned.current = detailTask.assigned ?? '';

    // Capture the currently focused element as the trigger before the panel
    // steals focus.
    // Not when going from an issue to another: what opened the panel is where focus returns.
    if (!prevDetailTask.current) triggerRef.current = document.activeElement;

    // Focus goes to the panel container (not the title input) so the modal
    // is keyboard-accessible without immediately entering edit mode.
    requestAnimationFrame(() => {
      panelRef.current?.focus();
    });
  }, [detailTask?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Only re-sync when a different task is opened, not on every field update.

  // Auto-grow title textarea. Setting height='0' first forces browsers to
  // recalculate scrollHeight correctly even with overflow-y:hidden.
  useEffect(() => {
    const el = titleInputRef.current;
    if (!el) return;
    el.style.height = '0';
    el.style.height = `${el.scrollHeight}px`;
  }, [localTitle, detailTask?.id, isOpen, wide]);

  // Auto-grow description textarea — runs on every content change and on
  // initial mount (when localDescription is set from detailTask).
  useEffect(() => {
    const el = descTextareaRef.current;
    if (!el) return;
    el.style.height = '0';
    el.style.height = `${el.scrollHeight}px`;
    // Closing unmounts the fields, and a hidden tab measures nothing: measure again on coming back.
  }, [localDescription, detailTask?.id, isOpen, wide, editingDescription]);

  // Starting an edit from the rendered view puts the caret at the end of the text.
  useEffect(() => {
    const el = descTextareaRef.current;
    if (!editingDescription || !el || document.activeElement === el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editingDescription]);

  // A click waiting to become an edit does not outlive the panel.
  useEffect(() => () => clearTimeout(descClickTimer.current), []);

  // ── Return focus on close ────────────────────────────────────────────────

  const prevDetailTask = useRef(detailTask);
  useEffect(() => {
    if (prevDetailTask.current !== null && detailTask === null) {
      // Panel just closed — return focus to trigger, unless the page of an artifact took its place.
      if (triggerRef.current instanceof HTMLElement && !useAppStore.getState().artifactPage) {
        triggerRef.current.focus();
      }
    }
    prevDetailTask.current = detailTask;
  }, [detailTask]);

  // ── Focus trap ───────────────────────────────────────────────────────────

  const shellRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef(false);
  useFocusTrap(panelRef, detailTask !== null);
  useVisibleArea(frameRef, isOpen);

  const closePanelRef = useRef<() => void>(() => {});

  // ── Escape key handler ───────────────────────────────────────────────────

  useEffect(() => {
    if (!detailTask) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // If a foreground modal (MarkdownModal or AttachmentModal) is open,
        // let its own Escape handler fire first. Standard UX: Escape dismisses
        // the topmost layer, not the panel behind it.
        const hasOpenModal = document.querySelector(
          '[id="markdown-modal-title"], [id="attachment-modal-title"], [data-testid="agent-picker-menu"]'
        ) || [...document.querySelectorAll('[aria-modal="true"]')].some((el) => el !== panelRef.current);
        if (hasOpenModal) return;
        // A field that uses Escape to cancel itself gets it first.
        if ((e.target as HTMLElement).closest?.('[data-escape-local]')) return;
        e.stopPropagation();
        // Leaving the field saves what it holds, as clicking outside does.
        closePanelRef.current();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [detailTask]);

  // A save that failed rolled the issue back, and the fields must not keep what was refused.
  const isMutating = useAppStore((s) => (s.detailTask ? s.mutatingTaskIds.has(s.detailTask.id) : false));
  const wasMutating = useRef(false);
  useEffect(() => {
    const finished = wasMutating.current && !isMutating;
    wasMutating.current = isMutating;
    const task = useAppStore.getState().detailTask;
    if (!finished || !task) return;
    const focused = document.activeElement;
    if (focused?.id !== 'detail-assigned') { setLocalAssigned(task.assigned ?? ''); savedAssigned.current = task.assigned ?? ''; }
    if (focused?.id !== 'detail-estimate') setLocalEstimate(task.estimate != null ? String(task.estimate) : '');
    if (focused?.id !== 'detail-due') setLocalDueDate(task.dueDate ?? '');
  }, [isMutating]);

  // The whole issue arrived, and it may say more than what it was opened with.
  useEffect(() => {
    if (!detailLoaded) return;
    const task = useAppStore.getState().detailTask;
    if (!task) return;
    const focused = document.activeElement;
    if (focused?.id !== 'detail-assigned') { setLocalAssigned(task.assigned ?? ''); savedAssigned.current = task.assigned ?? ''; }
    if (focused?.id !== 'detail-estimate') setLocalEstimate(task.estimate != null ? String(task.estimate) : '');
    if (focused?.id !== 'detail-due') setLocalDueDate(task.dueDate ?? '');
  }, [detailLoaded]);

  // Who else it waits for can change from elsewhere, and nothing here edits it as text.
  const liveDependsOn = (detailTask?.dependsOn ?? []).join(',');
  useEffect(() => {
    setLocalDependsOn(liveDependsOn ? liveDependsOn.split(',') : []);
  }, [liveDependsOn]);

  // ── Save helpers ─────────────────────────────────────────────────────────

  // What opened the panel may be a card or just a name, so nothing is editable until the whole
  // issue is here: a field that only looks empty would replace what it really holds.
  const handleTitleBlur = useCallback(() => {
    if (!detailLoaded) return;
    const trimmed = localTitle.trim();
    if (!detailTask || trimmed === savedTitle.current.trim()) return;
    if (!trimmed) {
      // Revert empty title to last saved value (never send blank title).
      setLocalTitle(savedTitle.current);
      return;
    }
    void updateTask(detailTask.id, { title: trimmed, base: { title: savedTitle.current } });
  }, [detailTask, detailLoaded, localTitle, updateTask]);

  const handleAssignedChange = useCallback((assigned: string) => {
    if (!detailTask || !detailLoaded) return;
    setLocalAssigned(assigned);
    if (assigned === savedAssigned.current) return;
    savedAssigned.current = assigned;
    updateTask(detailTask.id, { assigned });
  }, [detailTask, detailLoaded, updateTask]);

  const handleEstimateBlur = useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    if (!detailTask || !detailLoaded) return;
    const saved = useAppStore.getState().detailTask?.estimate ?? null;
    const text = localEstimate.trim();
    const estimate = text === '' ? null : Number(text);
    // A number input reads as empty while it holds something like "5-".
    if (e.target.validity.badInput || (estimate !== null && (!isFinite(estimate) || estimate < 0))) {
      e.target.value = '';
      setLocalEstimate(saved != null ? String(saved) : '');
      return;
    }
    if (estimate !== saved) updateTask(detailTask.id, { estimate });
  }, [detailTask, detailLoaded, localEstimate, updateTask]);

  // On leaving the field: while typing a date, each digit can already make a valid one.
  const handleDueDateBlur = useCallback(() => {
    if (!detailTask || !detailLoaded) return;
    const dueDate = localDueDate || null;
    if (dueDate !== (useAppStore.getState().detailTask?.dueDate ?? null)) updateTask(detailTask.id, { dueDate });
  }, [detailTask, detailLoaded, localDueDate, updateTask]);

  const handleSaveDescription = useCallback(() => {
    if (!detailTask) return;
    if (!descriptionReady) return;
    const description = localDescription.trim();
    // Only what was written counts: what others changed meanwhile must not be undone by leaving.
    if (description === descriptionBase.current.trim()) return;
    void updateTask(detailTask.id, { description, base: { description: descriptionBase.current } });
  }, [detailTask, localDescription, updateTask, descriptionReady]);

  // What someone is writing is theirs until it is saved: nothing that arrives may replace it,
  // and a save that fails leaves it there. Text nobody has touched follows the issue as others
  // change it. While a save is on its way the board already shows it, which proves nothing.
  const liveTitle = detailTask?.title;
  const liveDescription = detailTask?.description ?? '';
  useEffect(() => {
    if (liveTitle === undefined || isMutating) return;
    const untouched = localTitle.trim() === savedTitle.current.trim();
    if (untouched || localTitle.trim() === liveTitle.trim()) {
      savedTitle.current = liveTitle;
      if (localTitle !== liveTitle) setLocalTitle(liveTitle);
    }
  }, [liveTitle, isMutating]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!descriptionReady || isMutating) return;
    const untouched = localDescription.trim() === descriptionBase.current.trim();
    if (untouched || localDescription.trim() === liveDescription.trim()) {
      descriptionBase.current = liveDescription;
      if (localDescription !== liveDescription) setLocalDescription(liveDescription);
    }
  }, [liveDescription, isMutating, descriptionReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // After a conflict: back to the text they chose.
  const resumedEdit = useAppStore((s) => s.resumedEdit);
  useEffect(() => {
    if (!resumedEdit || resumedEdit.taskId !== detailTask?.id) return;
    const isTitle = resumedEdit.field === 'title';
    if (isTitle) {
      savedTitle.current = resumedEdit.base;
      setLocalTitle(resumedEdit.text);
    } else {
      descriptionBase.current = resumedEdit.base;
      setLocalDescription(resumedEdit.text);
    }
    if (resumedEdit.focus) {
      if (!isTitle) setEditingDescription(true);
      requestAnimationFrame(() => (isTitle ? titleInputRef : descTextareaRef).current?.focus());
    }
    useAppStore.setState({ resumedEdit: null });
  }, [resumedEdit, detailTask?.id]);

  // Closing saves what was left unsaved, wherever the focus is: a failed save, say.
  const closePanel = useCallback(() => {
    const active = document.activeElement;
    if (active === titleInputRef.current || active === descTextareaRef.current) (active as HTMLElement).blur();
    else {
      handleTitleBlur();
      handleSaveDescription();
    }
    if (closingRef.current) return;
    const closingId = useAppStore.getState().detailTask?.id;
    // Without a re-render: the panel has nothing left to do but leave.
    // Quicker than it opened. With reduced motion it only fades, as the CSS exits do.
    const leaving = { duration: duration('--duration-exit'), easing: ease('--ease-out'), fill: 'forwards' } as const;
    const exit = shellRef.current?.animate?.(
      prefersReducedMotion()
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.98)' }],
      leaving,
    );
    if (!exit) {
      closeDetailPanel();
      return;
    }
    closingRef.current = true;
    const backdropExit = backdropRef.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], leaving);
    exit.finished.catch(() => {}).finally(() => {
      closingRef.current = false;
      if (useAppStore.getState().detailTask?.id === closingId) {
        closeDetailPanel();
      } else {
        // Another issue opened on the way out: this panel stays, showing it.
        exit.cancel();
        backdropExit?.cancel();
      }
    });
  }, [closeDetailPanel, handleTitleBlur, handleSaveDescription]);

  closePanelRef.current = () => {
    closePanel();
    // Whatever field had focus, leaving saves what it holds, as clicking outside does.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  // Comment handlers — delegate to the store so the board badge refreshes.
  const handleCommentCreated = useCallback(
    async (payload: { author: string; text: string; type: Comment['type']; parentId?: string }) => {
      if (!detailTask) return;
      await addComment(detailTask.id, payload);
    },
    [detailTask, addComment],
  );

  const handleCommentUpdated = useCallback(
    async (commentId: string, patch: { resolved?: boolean; text?: string }) => {
      if (!detailTask) return;
      await patchComment(detailTask.id, commentId, patch);
    },
    [detailTask, patchComment],
  );

  const handleCopyKey = useCallback(async (key: string) => {
    try {
      await copyToClipboard(key);
      setIsCopied(true);
      showToast(`${key} copied to clipboard`, 'success');
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      showToast('Failed to copy', 'error');
    }
  }, [showToast]);

  const handleCopyLink = useCallback(async (key: string) => {
    try {
      await copyToClipboard(`${window.location.origin}${window.location.pathname}?issue=${key}`);
      showToast('Link copied to clipboard', 'success');
    } catch {
      showToast('Failed to copy', 'error');
    }
  }, [showToast]);

  /**
   * Attachment click handler.
   * - .md files: fetch content then open MarkdownModal directly (one click).
   * - Other types: open AttachmentModal as before.
   */
  const handleAttachmentClick = useCallback(async (index: number, name: string) => {
    if (!detailTask) return;
    const att = detailTask.attachments?.[index];
    // Link type — open directly, skip modal
    if (att?.type === 'link') {
      window.open(att!.content, '_blank', 'noopener,noreferrer');
      return;
    }
    if (name.toLowerCase().endsWith('.md')) {
      setLoadingAttachmentIndex(index);
      try {
        const data = await api.getAttachmentContent(activeSpaceId, detailTask.id, index);
        openMarkdownModal(name, data.content, data.source);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Failed to load document';
        showToast(message, 'error');
      } finally {
        setLoadingAttachmentIndex(null);
      }
    } else {
      openAttachmentModal(activeSpaceId, detailTask.id, index, name, detailTask.attachments ?? []);
    }
  }, [detailTask, activeSpaceId, openMarkdownModal, openAttachmentModal, showToast]);

  // ── Render ───────────────────────────────────────────────────────────────

  if (!detailTask) return null;

  // Kept up to date by the store while the panel is open, loaded on the board or not.
  const issue: Task = detailTask;
  const column = issue.category;
  const isEpic = issue.type === 'epic';
  const parentIssue = parentIssueOf(issue);
  const epics = allEpics.filter((epic) => epic.id !== issue.id);
  const comments = detailTask.comments ?? [];
  const saveIssue = (patch: UpdateTaskPayload) => {
    if (detailLoaded) void updateTask(issue.id, patch);
  };

  const refreshIssue = () => { void useAppStore.getState().refreshDetail(); void useAppStore.getState().loadBoard(); };
  // The page of an artifact takes the place of the panel, and its back button brings this issue back.
  const openArtifactPage = (artifactId: string) => {
    const active = document.activeElement;
    if (active === titleInputRef.current || active === descTextareaRef.current) (active as HTMLElement).blur();
    else {
      handleTitleBlur();
      handleSaveDescription();
    }
    useAppStore.getState().openArtifact(artifactId, { kind: 'issue', task: issue });
  };

  // An empty description stays a textarea, so its placeholder invites writing one.
  const showDescriptionEditor = editingDescription || !localDescription.trim();
  const descriptionEditable = canEdit && descriptionReady;
  const startEditingDescription = () => {
    if (descriptionEditable) setEditingDescription(true);
  };
  const handleDescriptionViewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // A link opens, and selecting text to copy it does not start an edit.
    if ((e.target as HTMLElement).closest('a')) return;
    clearTimeout(descClickTimer.current);
    // A second click within the delay is a double click selecting a word: no edit.
    if (e.detail > 1) return;
    descClickTimer.current = setTimeout(() => {
      if (window.getSelection()?.isCollapsed === false) return;
      startEditingDescription();
    }, DESCRIPTION_CLICK_DELAY_MS);
  };
  const handleDescriptionViewKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Only on the block itself: Enter on a link inside follows the link.
    if (e.key !== 'Enter' || e.target !== e.currentTarget) return;
    e.preventDefault();
    startEditingDescription();
  };
  const handleDescriptionBlur = () => {
    // Switching to another window saves too, but the edit is still there on coming back.
    if (document.hasFocus()) setEditingDescription(false);
    handleSaveDescription();
  };
  const handleDescriptionKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // A field that cannot be edited leaves Escape to close the panel.
    if (e.key !== 'Escape' || !descriptionEditable) return;
    e.preventDefault();
    // Leaving saves, as blur does; focus goes back to the rendered text to carry on from there.
    e.currentTarget.blur();
    requestAnimationFrame(() => (descViewRef.current ?? panelRef.current)?.focus());
  };


  // ── The fields, in the column beside on a wide screen, in the one column on a phone ──
  const fieldClass = FIELD;
  const statusNow = statuses.find((st) => st.id === issue.statusId);
  // The agent that holds the issue (or delivered it) for the person it is assigned to.
  const agentOfIssue = detailTask.worker ?? detailTask.lastWorker;
  const holder = agentOfIssue && agentOfIssue.member.name === localAssigned ? agentOfIssue : null;
  const workerPanel = (
              <WorkerPanel
                task={detailTask}
                spaceId={activeSpaceId}
                canEdit={canEdit && detailLoaded}
                onChanged={refreshIssue}
              />
  );
  const keyFields = (
    <>
              {/* Status */}
              <div className={fieldClass}>
                <label htmlFor="detail-status" className={SIDE_LABEL}>Status</label>
                <div className={FIELD_VALUE}>
                  {statusNow && <span className={`w-[9px] h-[9px] rounded-full flex-shrink-0 ${statusDotClass(statusNow, statuses)}`} aria-hidden="true" />}
                  <Select
                    inset={0}
                    id="detail-status"
                    value={issue.statusId ?? ''}
                    onChange={(e) => { if (detailLoaded) void moveTask(issue.id, e.target.value); }}
                    className={`${DETAIL_FIELD_CLASS} ${DETAIL_SELECT}`}
                  >
                    {statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </div>
              </div>

              {/* Priority */}
              <div className={fieldClass}>
                <label htmlFor="detail-priority" className={SIDE_LABEL}>Priority</label>
                <div className={FIELD_VALUE}>
                  <span className="material-symbols-outlined text-lg leading-none flex-shrink-0 text-text-primary" aria-hidden="true">{priorityOf(issue.priority).icon}</span>
                  <Select
                    inset={0}
                    id="detail-priority"
                    value={issue.priority ?? 'medium'}
                    onChange={(e) => saveIssue({ priority: e.target.value as Priority })}
                    className={`${DETAIL_FIELD_CLASS} ${DETAIL_SELECT}`}
                  >
                    {PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </Select>
                </div>
              </div>

              {/* Type */}
              <div className={fieldClass}>
                <label htmlFor="detail-type" className={SIDE_LABEL}>Type</label>
                {/* The type is its pill, as on the card. */}
                <div className={FIELD_VALUE}>
                <Select
                  inset={2}
                  icon="xs"
                  iconClassName={BADGE_TEXT[issue.type]}
                  id="detail-type"
                  value={issue.type}
                  onChange={(e) => saveIssue({ type: e.target.value as TaskType })}
                  className={`h-[21px] pointer-coarse:touch-pad-[21px] pointer-coarse:rounded-touch-pill w-auto field-sizing-content px-2 rounded-full border-0 appearance-none text-[11.5px] font-bold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 disabled:cursor-not-allowed ${BADGE_CLASSES[issue.type]}`}
                >
                  {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </Select>
                </div>
              </div>

              {/* Assignee */}
              <div className={fieldClass}>
                <label htmlFor="detail-assigned" className={SIDE_LABEL}>Assignee</label>
                <div className={FIELD_VALUE}>
                  {holder && <WorkerMark worker={holder} />}
                  <AssigneeSelect
                    id="detail-assigned"
                    value={localAssigned}
                    onChange={handleAssignedChange}
                    inset={0}
                    className={`${DETAIL_FIELD_CLASS} ${DETAIL_SELECT}`}
                    heldBy={holder?.harnessLabel}
                  />
                </div>
              </div>
    </>
  );
  const moreFields = (
    <>
              {/* Who has to approve it */}
              {!isEpic && (
                <div className={fieldClass}>
                  <label htmlFor="detail-reviewer" className={SIDE_LABEL}>Reviewer</label>
                  <ReviewerSelect
                    id="detail-reviewer"
                    task={detailTask}
                    spaceId={activeSpaceId}
                    className={`${DETAIL_FIELD_CLASS} ${DETAIL_SELECT}`}
                    emptyClassName={`${DETAIL_FIELD_BASE} text-text-tertiary font-medium! ${DETAIL_SELECT}`}
                    onChanged={refreshIssue}
                  />
                </div>
              )}

              {/* Epic, or the issue this is a sub-task of */}
              {!isEpic && parentIssue !== undefined && (parentIssue ? (
                <div className={`${fieldClass} ${wide ? '' : 'col-span-2'}`}>
                  <span className={SIDE_LABEL}>Sub-task of</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openDetailPanel({ type: 'chore', createdAt: '', updatedAt: '', ...parentIssue })}
                      data-testid="parent-link"
                      className="flex flex-1 min-w-0 max-sm:touch-hit text-left text-sm text-text-primary hover:text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
                    >
                      {/* Truncated inside, so that the button's zone for the thumb is not cut. */}
                      <span className="min-w-0 truncate">
                        <span className="font-mono text-xs text-text-secondary mr-1">{parentIssue.key}</span>
                        {parentIssue.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="Make it an issue of its own"
                      title="Make it an issue of its own"
                      onClick={() => saveIssue({ parentId: null })}
                      className="flex-shrink-0 max-sm:touch-hit-end max-sm:touch-hit-flat text-text-disabled hover:text-error disabled:opacity-40 transition-colors duration-fast"
                    >
                      <span className="material-symbols-outlined text-[14px] leading-none" aria-hidden="true">close</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className={fieldClass}>
                  <label htmlFor="detail-epic" className={SIDE_LABEL}>Epic</label>
                  <Select
                    inset={0}
                    wrapperClassName="self-start"
                    id="detail-epic"
                    value={issue.parentId ?? ''}
                    onChange={(e) => saveIssue({ parentId: e.target.value || null })}
                    className={`${issue.parentId ? DETAIL_FIELD_CLASS : `${DETAIL_FIELD_BASE} text-text-tertiary font-medium!`} ${DETAIL_SELECT}`}
                  >
                    <option value="">None</option>
                    {epics.map((epic) => <option key={epic.id} value={epic.id}>{epic.title}</option>)}
                  </Select>
                </div>
              ))}

              {/* Labels */}
              <div className={fieldClass}>
                <label htmlFor="detail-labels" className={SIDE_LABEL}>Labels</label>
                <LabelsInput
                  id="detail-labels"
                  labels={issue.labels ?? []}
                  inputClassName={DETAIL_INPUT_CLASS}
                  chipsClassName=""
                  plain
                  onChange={(labels) => saveIssue({ labels })}
                />
              </div>

              {/* Whether agents may take it */}
              <div className={fieldClass}>
                <label htmlFor="detail-agents-allowed" className={SIDE_LABEL}>Agents</label>
                <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer max-sm:touch-hit">
                  <input
                    id="detail-agents-allowed"
                    type="checkbox"
                    data-testid="agents-allowed"
                    checked={detailTask.agentsAllowed !== false}
                    onChange={(e) => { void updateTask(detailTask.id, { agentsAllowed: e.target.checked }); }}
                    className="accent-primary"
                  />
                  Allow agents
                </label>
              </div>

              {/* Due date */}
              <div className={fieldClass}>
                <label htmlFor="detail-due" className={`${SIDE_LABEL} ${isOverdue(issue) ? 'text-error' : ''}`}>
                  Due date{isOverdue(issue) && <span className="sr-only"> (overdue)</span>}
                </label>
                {/* A date takes no placeholder, so None is drawn over it, as Estimate's. With the focus
                    its own format comes back, to type over it; high contrast always shows that one. */}
                <div className={`relative ${FIELD_VALUE}`}>
                  <input
                    id="detail-due"
                    type="date"
                    value={localDueDate}
                    onChange={(e) => setLocalDueDate(e.target.value)}
                    onBlur={handleDueDateBlur}
                    className={`peer w-full ${DETAIL_FIELD_BASE} ${isOverdue(issue) ? 'text-error font-semibold' : 'text-text-primary'} ${localDueDate ? '' : 'not-focus:text-transparent'}`}
                    title={isOverdue(issue) ? 'Overdue' : undefined}
                  />
                  {!localDueDate && (
                    <span aria-hidden="true" className="absolute pointer-events-none text-field font-medium text-text-tertiary peer-focus:hidden peer-disabled:opacity-40 forced-colors:hidden">None</span>
                  )}
                </div>
              </div>

              {/* Estimate */}
              {!isEpic && (
                <div className={fieldClass}>
                  <label htmlFor="detail-estimate" className={SIDE_LABEL} title="In points">Estimate</label>
                  <input
                    id="detail-estimate"
                    type="number"
                    min={0}
                    step="any"
                    value={localEstimate}
                    onChange={(e) => setLocalEstimate(e.target.value)}
                    onBlur={handleEstimateBlur}
                    className={DETAIL_INPUT_CLASS}
                    placeholder="None"
                  />
                </div>
              )}
    </>
  );
  const dependsOnField = (
    <>
              {/* Depends on — QOL-3.
                  Always rendered: the field has its own "No dependencies" empty state.
                  When the issue is done it is read-only — a finished issue is not
                  waiting on anyone, but the record of what it waited for is worth reading. */}
              <div className="mt-3 pt-4 border-t border-border">
                <DependsOnSection
                  spaceId={activeSpaceId}
                  taskId={detailTask.id}
                  dependsOn={localDependsOn}
                  disabled={column === 'done' || !detailLoaded}
                  loading={!detailLoaded}
                  onUpdated={(newDeps) => {
                    setLocalDependsOn(newDeps);
                    // Refresh board so isBlocked is recalculated for all tasks
                    useAppStore.getState().loadBoard();
                  }}
                />
              </div>
    </>
  );
  const attachmentsList = (
    <>
              {/* Attachments */}
              {detailTask.attachments && detailTask.attachments.length > 0 && (
                <div className="flex flex-col gap-2 mt-4 pt-4 border-t border-border" data-testid="attachments-section">
                  <span className={SECTION_LABEL}>Attachments</span>
                  <div className="flex flex-col gap-1.5" aria-label="Task attachments">
                    {detailTask.attachments.map((att, index) => (
                      <React.Fragment key={index}>
                        {att.type === 'link' ? (
                          <a
                            href={att.content}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid="attachment-row"
                            aria-label={`Open link ${att.name} in new tab`}
                            className="flex items-center gap-2.5 max-sm:touch-hit px-3 py-2.5 rounded-xl bg-surface shadow-card hover:bg-surface-variant focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-ui duration-fast ease-default group"
                          >
                            <span className="material-symbols-outlined text-[15px] leading-none text-primary flex-shrink-0" aria-hidden="true">link</span>
                            <span className="font-mono text-xs text-text-primary truncate flex-1">{att.name}</span>
                            <span className="material-symbols-outlined text-[13px] leading-none text-text-disabled group-hover:text-text-secondary flex-shrink-0" aria-hidden="true">open_in_new</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            data-testid="attachment-row"
                            onClick={() => handleAttachmentClick(index, att.name)}
                            disabled={loadingAttachmentIndex === index}
                            aria-label={`Open attachment ${att.name}`}
                            className="flex items-center gap-2.5 max-sm:touch-hit px-3 py-2.5 rounded-xl bg-surface shadow-card hover:bg-surface-variant focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-wait transition-ui duration-fast ease-default text-left group"
                          >
                            <span className={`material-symbols-outlined text-[15px] leading-none flex-shrink-0 ${loadingAttachmentIndex === index ? 'animate-spin text-text-disabled' : att.name.toLowerCase().endsWith('.md') ? 'text-primary' : 'text-text-secondary'}`} aria-hidden="true">
                              {loadingAttachmentIndex === index ? 'progress_activity' : att.name.toLowerCase().endsWith('.md') ? 'description' : att.type === 'file' ? 'folder' : 'attach_file'}
                            </span>
                            <span className="font-mono text-xs text-text-primary truncate flex-1">{att.name}</span>
                            <span className="material-symbols-outlined text-[13px] leading-none text-text-disabled group-hover:text-text-secondary flex-shrink-0" aria-hidden="true">
                              {loadingAttachmentIndex === index ? '' : 'download'}
                            </span>
                          </button>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}
    </>
  );

  // ── Shared sub-elements ──────────────────────────────────────────────────

  const closeButton = (
    <button
      onClick={closePanel}
      aria-label="Close issue detail"
      className="w-9 h-9 max-sm:touch-hit flex items-center justify-center rounded-full text-text-secondary hover:bg-surface-variant hover:text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press flex-shrink-0"
    >
      <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">
        close
      </span>
    </button>
  );

  // ── Two-column centered modal ────────────────────────────────────────────
  // Left (flex-1): title, description, comments.
  // Right (w-[280px], elevated): ID, type, assigned, attachments, timestamps.

  return (
    <>
      {/* Backdrop */}
      <div ref={backdropRef} className="fixed inset-0 z-[105] bg-scrim animate-backdrop-in" aria-hidden="true" onClick={closePanel} />

      {/* Centers it in what is in sight: between the browser's bars, and above the phone's keyboard. */}
      <div ref={frameRef} className="fixed inset-x-0 top-in-sight h-[var(--visible-height,100%)] z-[110] flex items-center justify-center px-4 pointer-events-none">
        {/* ── Outer shell: a sheet of paper with a soft shadow («B · Papel») ── */}
        <div ref={shellRef} className="pointer-events-auto w-full max-w-[1200px] h-[90%] max-h-[840px] flex flex-col rounded-modal shadow-modal animate-scale-in">
          {/* ── Inner content card ─────────────────────────────────────────────────── */}
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Issue detail"
            tabIndex={-1}
            // No overflow-hidden here: a rounded clip around the scrolling column puts it in a layer
            // of its own, where Chrome draws text grey. The body below rounds its own corners.
            className="outline-none flex-1 min-h-0 flex flex-col bg-surface rounded-modal"
          >
          {/* ── Header ────────────────────────────────────────────────── */}
          <div className="flex items-center gap-2 h-14 pl-6 pr-3 border-b border-border-subtle flex-shrink-0">
            {issue.key && (
              <>
                <button
                  type="button"
                  onClick={() => handleCopyKey(issue.key!)}
                  aria-label={`Copy key ${issue.key}`}
                  title="Copy key"
                  data-testid="detail-key"
                  className="inline-flex items-center gap-1 h-7 max-sm:touch-hit px-2.5 rounded-full bg-surface-variant text-[12.5px] font-bold tabular-nums text-text-secondary flex-shrink-0 hover:text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press"
                >
                  {issue.key}
                  <span className="material-symbols-outlined text-[13px] leading-none" aria-hidden="true">{isCopied ? 'check' : 'content_copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyLink(issue.key!)}
                  aria-label="Copy link to this issue"
                  title="Copy link"
                  className="w-9 h-9 max-sm:touch-hit flex items-center justify-center rounded-full text-text-secondary hover:bg-surface-variant hover:text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press flex-shrink-0"
                >
                  <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">link</span>
                </button>
              </>
            )}
            <div className="flex-1" />
            {detailTask.createdAt && (
              <time
                dateTime={detailTask.createdAt}
                title={`Created: ${formatTimestamp(detailTask.createdAt)}${detailTask.updatedAt && detailTask.updatedAt !== detailTask.createdAt ? `\nUpdated: ${formatTimestamp(detailTask.updatedAt)}` : ''}`}
                className="text-xs text-text-tertiary cursor-default hidden sm:block mr-1"
              >
                Created {formatRelativeTime(detailTask.createdAt)}
              </time>
            )}
            {closeButton}
          </div>

          {/* ── Two columns with room for them; one on a phone ────── */}
          <div className="flex min-h-0 flex-1 overflow-hidden rounded-b-modal">

            {/* ── LEFT: title · description · comments ──────────────── */}
            {/* Down only: nothing anyone writes moves it sideways. */}
            <div className={`min-w-0 flex-1 overflow-y-auto overflow-x-hidden pointer-coarse:scroll-pb-8 ${wide ? 'px-14 pt-7' : 'px-4 pt-5'} pb-8 flex flex-col gap-6`}>
              {/* Title — textarea wraps long titles instead of truncating */}
              <div>
              {/* The textarea draws no zone of its own: its label carries the thumb's, which focuses it. */}
              <label className="block max-sm:touch-hit" onMouseDown={keepFieldFocus}>
              <textarea
                id="detail-title"
                ref={titleInputRef}
                value={localTitle}
                onChange={(e) => setLocalTitle(e.target.value)}
                onBlur={handleTitleBlur}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    titleInputRef.current?.blur();
                  }
                }}
                aria-label="Issue title"
                readOnly={!canEdit || !detailLoaded}
                className="max-sm:block w-full bg-transparent border-b border-transparent hover:border-border focus:border-primary/50 text-[22px] font-extrabold tracking-[-0.025em] text-text-primary placeholder:text-text-tertiary/50 focus:outline-none leading-[1.2] [text-wrap:balance] pb-1 min-h-[2rem] resize-none overflow-y-hidden disabled:opacity-40 disabled:cursor-not-allowed transition-[border-color] duration-fast ease-default"
                placeholder="Issue title"
              />
              </label>
              {detailFailed && (
                <p role="alert" className="mt-1 text-xs text-error">
                  This issue could not be loaded, so it cannot be edited yet. Trying again…
                </p>
              )}
              </div>

              {detailTask.waitingFor && (
                <WaitPanel
                  key={`${issue.id}-${detailTask.waitingFor.kind}`}
                  wait={detailTask.waitingFor}
                  spaceId={activeSpaceId}
                  taskId={issue.id}
                  // What had the focus goes with the answer.
                  onAnswered={() => { refreshIssue(); panelRef.current?.focus(); }}
                />
              )}

              {/* Where it came from, above what it says */}
              <IssueSource
                key={`source-${issue.id}`}
                spaceId={activeSpaceId}
                task={issue}
                canEdit={canEdit && detailLoaded}
                onChanged={refreshIssue}
                onOpen={openArtifactPage}
              />

              {/* On a phone the fields come here, the four most used first, as a grid. */}
              {!wide && (
                <section className="flex flex-col gap-3" aria-labelledby="detail-details-label" data-testid="detail-details">
                  <h3 id="detail-details-label" className={SECTION_LABEL}>Details</h3>
                  {workerPanel}
                  <fieldset disabled={!canEdit || !detailLoaded} className="min-w-0 m-0 p-0 border-0 grid grid-cols-2 gap-x-4 gap-y-3.5">
                    {keyFields}
                  </fieldset>
                  <details className="group">
                    <summary className="inline-flex items-center gap-1 min-h-8 pointer-coarse:min-h-6 pointer-coarse:touch-hit pointer-coarse:touch-hit-down pointer-coarse:group-open:touch-hit-flat rounded-xs text-xs font-medium text-text-secondary hover:text-text-primary cursor-pointer list-none [&::-webkit-details-marker]:hidden focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary">
                      <span className="material-symbols-outlined text-[16px] leading-none transition-transform duration-fast group-open:rotate-90" aria-hidden="true">chevron_right</span>
                      More details
                    </summary>
                    <fieldset disabled={!canEdit || !detailLoaded} className="min-w-0 m-0 p-0 border-0 mt-2 grid grid-cols-2 gap-x-4 gap-y-3">
                      {moreFields}
                    </fieldset>
                    <fieldset disabled={!canEdit || !detailLoaded} className="min-w-0 m-0 p-0 border-0">
                      {dependsOnField}
                    </fieldset>
                    {attachmentsList}
                  </details>
                </section>
              )}

              {/* Description */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 min-h-[1.25rem]">
                  <label id="detail-description-label" htmlFor="detail-description" className={SECTION_LABEL}>
                    Description
                  </label>
                  {!showDescriptionEditor && descriptionEditable && (
                    <button
                      type="button"
                      onClick={startEditingDescription}
                      aria-label="Edit description"
                      data-testid="edit-description"
                      className="inline-flex items-center gap-1 h-7 max-sm:touch-hit max-sm:touch-hit-up px-2.5 rounded-full text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-fast"
                    >
                      <span className="material-symbols-outlined text-[13px] leading-none" aria-hidden="true">edit</span>
                      Edit
                    </button>
                  )}
                </div>
                {showDescriptionEditor ? (
                  // The thumb's zone is the label's, which focuses the textarea; the name stays the heading.
                  <label className="flex max-sm:touch-hit" onMouseDown={keepFieldFocus}>
                  <textarea
                    id="detail-description"
                    aria-labelledby="detail-description-label"
                    ref={descTextareaRef}
                    value={localDescription}
                    onChange={(e) => setLocalDescription(e.target.value)}
                    onFocus={() => setEditingDescription(true)}
                    onBlur={handleDescriptionBlur}
                    onKeyDown={handleDescriptionKeyDown}
                    data-escape-local={descriptionEditable || undefined}
                    readOnly={!descriptionEditable}
                    aria-busy={!descriptionReady}
                    rows={1}
                    className={`w-full px-0 py-0 bg-transparent border-b border-transparent hover:border-border/25 focus:border-primary/35 font-sans text-sm text-text-primary leading-[1.55] placeholder:text-text-tertiary/40 focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed resize-none [overflow-y:hidden] min-h-[1.5rem] transition-[border-color] duration-fast ease-default ${descriptionReady ? '' : 'opacity-60 cursor-progress'}`}
                    placeholder={descriptionReady ? 'Add a description…' : 'Loading…'}
                  />
                  </label>
                ) : (
                  <div
                    ref={descViewRef}
                    role="group"
                    aria-labelledby="detail-description-label"
                    aria-busy={!descriptionReady}
                    tabIndex={descriptionEditable ? 0 : undefined}
                    onClick={handleDescriptionViewClick}
                    onKeyDown={handleDescriptionViewKeyDown}
                    data-testid="detail-description-view"
                    className={`w-full min-h-[1.5rem] break-words border-b border-transparent rounded-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 transition-[border-color] duration-fast ease-default ${descriptionEditable ? 'cursor-text hover:border-border/25' : ''} ${descriptionReady ? '' : 'opacity-60 cursor-progress'}`}
                  >
                    <MarkdownViewer content={localDescription} allowImages={false} />
                  </div>
                )}
              </div>

              {/* What it produced */}
              <IssueResults
                key={`results-${issue.id}`}
                spaceId={activeSpaceId}
                task={issue}
                canEdit={canEdit && detailLoaded}
                onChanged={refreshIssue}
                onOpen={openArtifactPage}
              />

              <ChildIssues key={issue.id} task={issue} spaceId={activeSpaceId} readOnly={!detailLoaded} />

              {/* Comments and history */}
              <div className="border-t border-border pt-5">
                <div role="tablist" aria-label="Issue activity" className="flex gap-1 mb-4">
                  {(['comments', 'history'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={activityTab === tab}
                      onClick={() => setActivityTab(tab)}
                      data-testid={`activity-tab-${tab}`}
                      className={`h-8 max-sm:touch-hit px-3.5 rounded-full text-[13.5px] font-semibold capitalize transition-colors duration-fast focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        activityTab === tab
                          ? 'bg-surface-variant text-text-primary'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {tab}
                      {tab === 'comments' && comments.length > 0 && <span className="ml-1.5 text-xs font-bold text-text-tertiary">{comments.length}</span>}
                    </button>
                  ))}
                </div>
                {activityTab === 'history' ? (
                  <IssueHistory spaceId={activeSpaceId} taskId={detailTask.id} version={`${issue.updatedAt}|${issue.category}`} />
                ) : (
              <div data-testid="comments-panel">
                {!detailLoaded ? <p className="text-[12px] text-text-disabled italic">Loading…</p> : <CommentsSection
                  spaceId={activeSpaceId}
                  taskId={detailTask.id}
                  comments={comments}
                  onCommentCreated={handleCommentCreated}
                  onCommentUpdated={handleCommentUpdated}
                />}
              </div>
                )}
              </div>
            </div>

            {/* ── RIGHT: metadata sidebar ────────────────────────────── */}
            {wide && (
              // «B · Papel»: the panel of the prototype, 404px (and its border) with 22px of margin.
              <div className="w-[405px] flex-shrink-0 border-l border-border-subtle bg-background overflow-y-auto px-[22px] pt-5 pb-6 flex flex-col">
                {workerPanel}
                {/* A viewer sees every field and can change none, but can open the attachments below. */}
                <fieldset disabled={!canEdit || !detailLoaded} className={`min-w-0 m-0 p-0 border-0 grid grid-cols-2 gap-x-4 gap-y-3.5 ${detailTask.worker || detailTask.lastWorker ? 'mt-5' : ''}`}>
                  {keyFields}
                  {moreFields}
                </fieldset>
                <fieldset disabled={!canEdit || !detailLoaded} className="min-w-0 m-0 p-0 border-0">
                  {dependsOnField}
                </fieldset>
                {attachmentsList}
              </div>
            )}
          </div>
          </div>
          {/* /inner content card */}
        </div>
        {/* /outer bezel */}
      </div>
    </>
  );
}
