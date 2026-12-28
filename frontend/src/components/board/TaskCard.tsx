/**
 * Kanban task card — redesigned with three-zone progressive disclosure layout.
 *
 * Zone A (always visible): Badge + title + optional active-run dot + more_vert button.
 * Zone B (always visible, conditional content): assigned avatar + attachment count + description preview.
 * Hover overlay: CardActionMenu (move ← →, run agent, delete) — revealed via CSS group-hover.
 *
 * ADR-1 (redesign-cards): replaces monolithic flat-list layout with progressive disclosure.
 * ADR-002: replaces buildCard() in legacy app.js.
 * Moving between places is up to useCardMotion: the card has no entrance of its own,
 * since it mounts again each time it changes column.
 */

import React, { memo, useMemo } from 'react';
import type { Task, Column } from '@/types';
import { CardActionMenu } from '@/components/board/CardActionMenu';
import { useAppStore } from '@/stores/useAppStore';
import { useAuthStore, useCanDelete, useCanEdit } from '@/stores/useAuthStore';
import { useDragStore } from '@/stores/useDragStore';
import { Badge } from '@/components/shared/Badge';
import { IDLE_SIGNAL_DAYS, daysIdle, formatDueDate, isOverdue, priorityOf, typeOf } from '@/utils/issues';
import { plainText } from '@/utils/plainText';
import { filesText } from '@/utils/pullRequest';
import { getGradient, getInitial } from '@/utils/avatar';
import { agentOf, assigneeLabel } from '@/utils/agents';
import { HarnessIcon } from '@/components/runs/HarnessIcon';
import { HarnessMark } from '@/components/shared/WorkerChip';
import { KNOWN_HARNESSES, harnessNamed } from '@/utils/harnessList';
import { WorkerLine } from '@/components/board/WorkerLine';
import { WaitNote } from '@/components/board/WaitNote';
import { WaveStill } from '@/components/artifacts/Wave';
import { VideoStill } from '@/components/artifacts/VideoStill';
import { workerView } from '@/utils/workers';
import { isYours } from '@/utils/waits';
import { useNow } from '@/hooks/useNow';
import { artifactDisplayName } from '@/utils/artifacts';
import * as api from '@/api/client';

// 24px in a dense row with a mouse, 44px under a finger.
// Under a finger the link reaches 44px with an invisible margin, without making the foot taller.
const FOOTER_LINK = 'relative inline-flex items-center min-h-6 [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-y-2.5 [@media(pointer:coarse)]:after:inset-x-0 rounded-xs text-xs text-text-secondary hover:text-text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-fast';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface TaskCardProps {
  task: Task;
  column: Column;
  onDragStart?: (e: React.DragEvent, taskId: string, sourceColumn: Column) => void;
  onDragEnd?: () => void;
  onDragOverTask?: (taskId: string | null, insertBefore: boolean) => void;
  /**
   * Keyboard/button reorder within the column (Alt+Arrow shortcut, and the
   * CardActionMenu move-up/move-down buttons — shared by the keyboard and
   * touch-reorder features). See ADR-1 keyboard-card-reorder + ADR-1 touch-reorder.
   */
  onKeyboardReorder?: (taskId: string, column: Column, direction: 'up' | 'down') => void;
  /** True when this card is the first in its visible group — disables move-up. */
  isFirstInList?: boolean;
  /** True when this card is the last in its visible group — disables move-down. */
  isLastInList?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

// PERF: memo prevents re-renders when the parent Column re-renders (e.g. on
// task list changes). Drag state is now read directly from useDragStore with
// per-card boolean selectors — only this specific card re-renders when its own
// drag state changes, giving O(1) re-renders per drag event.
export const TaskCard = memo(function TaskCard({ task, column, onDragStart, onDragEnd, onDragOverTask, onKeyboardReorder, isFirstInList = false, isLastInList = false }: TaskCardProps) {
  const moveTask          = useAppStore((s) => s.moveTask);
  const openDeleteTaskDialog = useAppStore((s) => s.openDeleteTaskDialog);
  const openAttachmentModal = useAppStore((s) => s.openAttachmentModal);
  const activeSpaceId     = useAppStore((s) => s.activeSpaceId);
  // Per-task mutation flag — only this card's actions get disabled while its
  // own move/delete is in flight; the rest of the board stays interactive.
  const isMutating        = useAppStore((s) => s.mutatingTaskIds.has(task.id));
  const openDetailPanel   = useAppStore((s) => s.openDetailPanel);
  const canEdit           = useCanEdit();
  const canDelete         = useCanDelete(task);
  const statuses          = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId)?.statuses);
  // The server works these out: the issues they depend on may not be loaded.
  const epicTitle         = task.epic?.title;
  const parentKey         = task.parentKey ?? undefined;
  const doneChildren      = task.progress?.done ?? 0;
  const totalChildren     = task.progress?.total ?? 0;

  const isDragging = useDragStore((s) => s.draggedTaskId === task.id);
  const isDragOverThis = useDragStore((s) => s.dragOverTaskId === task.id);
  const insertBeforeThis = useDragStore((s) => s.insertBefore);

  // A card that did not change must still turn red, or say how long it has been idle, when the day does.
  useAppStore((s) => s.today);

  const isDone = task.category === 'done';
  const isEpic = task.type === 'epic';

  const idx = statuses?.findIndex((s) => s.id === column) ?? -1;
  const leftStatus = idx > 0 ? statuses![idx - 1] : undefined;
  const rightStatus = idx >= 0 && idx < statuses!.length - 1 ? statuses![idx + 1] : undefined;

  const priority = priorityOf(task.priority);
  const type = typeOf(task.type);
  const overdue = isOverdue(task);
  // Whoever filters by fewer days sees how long each one has been idle.
  const signalFrom = useAppStore((s) => Math.min(s.filters.idleDays ?? IDLE_SIGNAL_DAYS, IDLE_SIGNAL_DAYS));
  const idleDays = daysIdle(task);
  const isIdle = idleDays >= signalFrom;
  // An issue for any agent of a harness shows its monogram, as the chip does.
  const assignedHarness = harnessNamed(KNOWN_HARNESSES, task.assigned);
  const agent = assignedHarness ? null : agentOf(task.assigned);
  const hasWorker = Boolean(task.worker || task.lastWorker);
  // The line around the card follows the agent's state, which goes quiet with time alone.
  const now = useNow(60_000, Boolean(task.worker));
  // Whoever delivered stands for the assignee only while the issue is still theirs: once it went
  // to someone else, or back to do, the assignee shows too.
  const workerReplacesAssignee = Boolean(task.worker) || Boolean(
    task.lastWorker && task.assigned === task.lastWorker.member.name && task.category !== 'todo',
  );
  const description = useMemo(() => plainText(task.description ?? ''), [task.description]);
  const openArtifact = useAppStore((s) => s.openArtifact);
  // The document it came from, as it is now.
  const source = task.source?.replacedBy ?? task.source;
  const resultCount = task.resultCount ?? 0;
  // A card knows how many results it has, not which. One opens its page; several, the issue,
  // whose Results lists them all.
  const openResults = async () => {
    if (resultCount > 1) {
      openDetailPanel(task);
      return;
    }
    const spaceId = activeSpaceId;
    try {
      const result = (await api.listArtifacts(spaceId, task.id))?.data.artifacts[0];
      // The space changed while it was asked for: that result is not of what is on screen.
      if (useAppStore.getState().activeSpaceId !== spaceId) return;
      if (result) openArtifact((result.replacedBy ?? result).id, { kind: 'board', taskId: task.id });
      else useAppStore.getState().showToast('That result is no longer there.', 'error');
    } catch (err) {
      useAppStore.getState().showToast(err instanceof Error ? err.message : 'Could not open the result.', 'error');
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const { draggedTaskId } = useDragStore.getState();
    if (!draggedTaskId || draggedTaskId === task.id) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relY = e.clientY - rect.top;
    const insertBefore = relY < rect.height / 2;
    onDragOverTask?.(task.id, insertBefore);
  };

  // Alt+ArrowUp/Down keyboard reorder (ADR-1 keyboard-card-reorder).
  // Only intercepts that exact combo — Tab, Enter, Space, Escape, plain
  // arrows all pass through unchanged so we never trap the keyboard.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' && e.target === e.currentTarget) {
      openDetailPanel(task);
      return;
    }
    if (!onKeyboardReorder || !canEdit) return;
    if (!e.altKey) return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (isMutating) {
      // Silent no-op — matches disabled button behaviour; do not spam SR.
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    onKeyboardReorder(task.id, column, e.key === 'ArrowUp' ? 'up' : 'down');
  };

  const canMoveUp   = !!onKeyboardReorder && !isFirstInList;
  const canMoveDown = !!onKeyboardReorder && !isLastInList;
  const handleMoveUp   = canMoveUp   ? () => onKeyboardReorder!(task.id, column, 'up')   : undefined;
  const handleMoveDown = canMoveDown ? () => onKeyboardReorder!(task.id, column, 'down') : undefined;

  // Amber while it waits for whoever is looking, green while an agent works.
  const me = useAuthStore((s) => s.status?.user);
  const wait = task.waitingFor;
  const tone = wait && isYours(wait, me) ? 'waiting' : task.worker && workerView(task.worker, wait, now) === 'working' ? 'working' : null;
  // What the foot of the card says of the assignee: a round avatar for a person, nothing for
  // nobody («Unassigned» is not written). A harness alone gets its own row, as an agent would.
  const harnessOnly = !workerReplacesAssignee && assignedHarness;
  const firstLabel = task.labels?.[0];
  const moreLabels = (task.labels?.length ?? 0) - 1;
  const hasExtras = Boolean(epicTitle || parentKey || task.dueDate || (task.attachments?.length ?? 0) > 0 || (!isEpic && totalChildren > 0) || (task.isBlocked && !isDone) || isIdle);

  return (
    <article
      role="listitem"
      draggable={canEdit}
      tabIndex={0}
      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
      data-id={task.id}
      data-column={column}
      data-testid="task-card"
      data-agent={tone ?? undefined}
      className={[
        // «B · Papel»: white paper with a soft shadow. Colour only where something happens:
        // a whole line, green while an agent works, amber while it waits for you.
        // Over its neighbours while hovered or focused: its action bar hangs into the gap below.
        // Still under the column's name (z-10), which stays at the top of the board on sm+.
        'group relative flex flex-col rounded-card px-card-x py-card-y cursor-pointer min-w-0 hover:z-[5] focus-within:z-[5]',
        'shrink-0',
        isDone ? 'bg-transparent shadow-card-done' : 'bg-surface',
        !isDone && (tone === 'working' ? 'shadow-card-working' : tone === 'waiting' ? 'shadow-card-waiting' : 'shadow-card'),
        // Animate only what changes, and give a subtle lift and press — the card opens the panel.
        // Tailwind v4 lifts with `translate` and presses with `scale`, not `transform`: those are
        // what must transition, or the lift and the press jump. Opacity, for the card being dragged.
        // At rest none of them is set: no layer of its own, and the text keeps its subpixel.
        'transition-[translate,scale,box-shadow,opacity] duration-fast ease-out',
        'hover:-translate-y-px motion-reduce:hover:translate-y-0',
        'active:scale-[0.99] motion-reduce:active:scale-100',
        // 2.4.7 Focus Visible — :focus-visible so mouse clicks don't show a ring, only real keyboard focus does.
        'focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        isDragging ? 'opacity-40' : '',
        // A line in the middle of the gap, so that marking it moves nothing around it.
        isDragOverThis && insertBeforeThis  ? 'before:absolute before:inset-x-3 before:-top-[calc(var(--spacing-card-stack)/2+1px)] before:h-0.5 before:rounded-full before:bg-primary' : '',
        isDragOverThis && !insertBeforeThis ? 'after:absolute after:inset-x-3 after:-bottom-[calc(var(--spacing-card-stack)/2+1px)] after:h-0.5 after:rounded-full after:bg-primary' : '',
      ].filter(Boolean).join(' ')}
      aria-grabbed={isDragging}
      onClick={() => openDetailPanel(task)}
      onKeyDown={handleKeyDown}
      onDragStart={(e) => onDragStart?.(e, task.id, column)}
      onDragEnd={onDragEnd}
      onDragOver={handleDragOver}
    >
        {task.cover && (
          <VideoStill spaceId={activeSpaceId} artifactId={task.cover.artifactId} picture={task.cover} className="-mx-card-x -mt-card-y mb-3.5 w-[calc(100%+2*var(--spacing-card-x))] aspect-video rounded-t-card" />
        )}
        {!task.cover && task.wave && <WaveStill levels={task.wave.levels} seconds={task.wave.seconds} className="-mx-card-x -mt-card-y mb-3.5 h-[76px] px-card-x py-4 rounded-t-card" />}

        {/* Drag handle — visible on hover only, in the left padding of the card.
            ADR-1 (touch-reorder): coarse-pointer affordance removed — the
            HTML5 drag it hints at does not fire on touch, so showing a grab
            handle there is misleading. Touch/keyboard users get the ↑ / ↓
            step controls in CardActionMenu instead. */}
        <div
          className="absolute left-0 w-4 top-1/2 -translate-y-1/2 flex justify-center opacity-0 group-hover:opacity-40 transition-opacity duration-fast text-text-secondary cursor-grab active:cursor-grabbing [@media(pointer:coarse)]:hidden"
          aria-hidden="true"
          data-testid="drag-handle"
        >
          <span className="material-symbols-outlined text-sm leading-none select-none">drag_indicator</span>
        </div>

        {/* ── Title and one line of description ── */}
        <p className="text-[14.5px] font-bold leading-[1.35] tracking-[-0.01em] text-text-primary line-clamp-2 [text-wrap:pretty] break-words">
          {task.title}
        </p>
        {description && (
          <p className="mt-1.5 text-[13px] leading-[1.4] text-text-secondary truncate" data-testid="desc-preview">
            {description}
          </p>
        )}

        {/* ── Epic progress ── */}
        {isEpic && totalChildren > 0 && (
          <div className="mt-2.5" data-testid="epic-progress">
            <div className="h-1.5 rounded-full bg-surface-variant overflow-hidden">
              <progress
                className="block w-full h-1.5 appearance-none [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-col-done [&::-moz-progress-bar]:bg-col-done"
                max={totalChildren}
                value={doneChildren}
                aria-label="Issues done"
              />
            </div>
            <p className="mt-1 text-xs text-text-secondary">{Math.round((doneChildren / totalChildren) * 100)}% · {doneChildren} of {totalChildren} done</p>
          </div>
        )}

        {/* ── The agent: «Codex · Pam», its state and its last note ── */}
        {(hasWorker || wait) && (
          <div className="mt-3 min-w-0">
            <WorkerLine task={task} />
            {wait && <WaitNote wait={wait} />}
          </div>
        )}
        {harnessOnly && (
          <div className="mt-3 flex items-center gap-[7px] min-w-0" data-testid="harness-assignee">
            <span data-testid="harness-avatar"><HarnessMark harness={assignedHarness.id} /></span>
            <span className="text-[13px] font-semibold text-text-secondary truncate" data-testid="assigned-name">
              {assigneeLabel(task.assigned!)}
            </span>
          </div>
        )}

        {/* ── What only some issues have: epic, parent, due date, attachments, sub-tasks, blocked, idle ── */}
        {hasExtras && (
          <div className="flex items-center gap-x-2.5 gap-y-1 mt-2.5 flex-wrap text-xs text-text-secondary min-w-0" data-testid="issue-tags">
            {epicTitle && (
              <span className="inline-flex items-center h-[21px] px-2 rounded-full bg-primary-container text-on-primary-container text-[11.5px] font-semibold truncate max-w-full" data-testid="epic-tag">{epicTitle}</span>
            )}
            {parentKey && (
              <span className="text-text-tertiary tabular-nums" data-testid="parent-tag">↳ {parentKey}</span>
            )}
            {task.dueDate && (
              <span
                className={`inline-flex items-center gap-0.5 ${overdue ? 'text-error font-semibold' : ''}`}
                title={overdue ? 'Overdue' : 'Due date'}
                data-testid="due-date"
              >
                <span className="material-symbols-outlined text-sm leading-none" aria-hidden="true">event</span>
                {formatDueDate(task.dueDate)}
              </span>
            )}
            {task.attachments && task.attachments.length > 0 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); openAttachmentModal(activeSpaceId, task.id, 0, task.attachments![0].name, task.attachments!); }}
                aria-label={`${task.attachments.length} attachment${task.attachments.length !== 1 ? 's' : ''}`}
                title={`${task.attachments.length} attachment${task.attachments.length !== 1 ? 's' : ''}`}
                data-testid="attachment-pill"
                className={`${FOOTER_LINK} gap-0.5`}
              >
                <span className="material-symbols-outlined text-sm leading-none" aria-hidden="true">attachment</span>
                {task.attachments.length}
              </button>
            )}
            {!isEpic && totalChildren > 0 && (
              <span className="inline-flex items-center gap-0.5" data-testid="subtask-count" title="Sub-tasks done">
                <span className="material-symbols-outlined text-sm leading-none" aria-hidden="true">checklist</span>
                {doneChildren}/{totalChildren}
              </span>
            )}
            {task.isBlocked && !isDone && (
              <span
                className="inline-flex items-center gap-0.5 h-[21px] px-2 rounded-full text-[11.5px] font-bold bg-error-container text-error"
                data-testid="blocked-badge"
                aria-label={`Blocked by ${task.blockedByCount} ${task.blockedByCount === 1 ? 'issue' : 'issues'}`}
              >
                <span className="material-symbols-outlined text-[13px] leading-none" aria-hidden="true">lock</span>
                blocked by {task.blockedByCount}
              </span>
            )}
            {isIdle && (
              <span className="inline-flex items-center gap-0.5 tabular-nums" title="Time without a change, progress or a comment" data-testid="idle-days">
                <span className="material-symbols-outlined text-sm leading-none" aria-hidden="true">schedule</span>
                <span aria-hidden="true">Idle {idleDays}d</span>
                <span className="sr-only">Idle for {idleDays} {idleDays === 1 ? 'day' : 'days'}</span>
              </span>
            )}
          </div>
        )}

        {/* ── Foot: type, priority, key, label, where it came from, what it produced, who ── */}
        <div className="flex items-center gap-[7px] mt-3.5 min-h-6 min-w-0" data-testid="zone-b">
          <span className="flex flex-shrink-0" data-testid="type-badge">
            <Badge type={task.type} label={type.label} />
          </span>
          {/* Medium says nothing: only what differs from it is shown. */}
          {task.priority === 'urgent' ? (
            <span className="inline-flex items-center h-[21px] px-2 rounded-full bg-urgent text-white text-[11.5px] font-bold flex-shrink-0" data-testid="priority-icon" role="img" aria-label="Urgent priority" title="Urgent priority">Urgent</span>
          ) : priority.id !== 'medium' ? (
            <span
              className="material-symbols-outlined text-base leading-none -mx-[3px] flex-shrink-0 text-text-secondary"
              title={`${priority.label} priority`}
              role="img"
              aria-label={`${priority.label} priority`}
              data-testid="priority-icon"
            >
              {priority.icon}
            </span>
          ) : <span className="sr-only">Medium priority</span>}
          <span className="text-xs text-text-tertiary tabular-nums whitespace-nowrap flex-shrink-0" data-testid="issue-key">{task.key}</span>
          {task.pullRequest && <span className="text-xs text-text-tertiary truncate min-w-0" data-testid="pull-request-files">· {filesText(task.pullRequest.files)}<span className="sr-only"> changed</span></span>}
          {firstLabel && (
            <span className="text-xs text-text-tertiary truncate min-w-0 max-w-[8rem]" data-testid="card-label" title={task.labels!.join(', ')}>
              {firstLabel}{moreLabels > 0 ? ` +${moreLabels}` : ''}
            </span>
          )}
          {(source || resultCount > 0) && (
            <span className="contents" data-testid="card-artifacts">
              {source && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); openArtifact(source.id, { kind: 'board', taskId: task.id }); }}
                  title={`From ${source.name}`}
                  aria-label={`From ${artifactDisplayName(source.name)}`}
                  data-testid="card-source"
                  // The first to give way, down to its icon: its whole name is one click away. By so much
                  // that the label beside it gives nothing meanwhile: a tenth of a pixel less, and it is cut.
                  className={`${FOOTER_LINK} shrink-[99999] min-w-3.5 pointer-coarse:min-w-6`}
                >
                  {/* One line in sight: without room for a few letters, the name wraps out of it, whole. */}
                  <span className="flex flex-wrap items-center gap-x-[3px] min-w-0 h-4 overflow-hidden">
                    <span className="material-symbols-outlined text-sm leading-4 flex-shrink-0 text-text-tertiary" aria-hidden="true">description</span>
                    <span className="flex-1 basis-8 min-w-0 truncate">{artifactDisplayName(source.name)}</span>
                  </span>
                </button>
              )}
              {resultCount > 0 && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); void openResults(); }}
                  aria-label={`${resultCount} ${resultCount === 1 ? 'result' : 'results'}`}
                  title={`${resultCount} ${resultCount === 1 ? 'result' : 'results'}`}
                  data-testid="card-results"
                  className={`${FOOTER_LINK} gap-0.5 flex-shrink-0`}
                >
                  <span className="material-symbols-outlined text-sm leading-none text-text-tertiary" aria-hidden="true">article</span>
                  {resultCount}
                </button>
              )}
            </span>
          )}
          {!workerReplacesAssignee && task.assigned && !assignedHarness && (
            agent ? (
              <span className="ml-auto w-6 h-6 rounded-[7px] bg-surface-variant flex items-center justify-center flex-shrink-0" data-testid="agent-avatar" title={assigneeLabel(task.assigned)}>
                <HarnessIcon cliTool={agent} />
                <span className="sr-only" data-testid="assigned-name">{assigneeLabel(task.assigned)}</span>
              </span>
            ) : (
              <span
                className={`ml-auto w-6 h-6 rounded-full ${getGradient(task.assigned)} flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0`}
                title={task.assigned}
                data-testid="avatar"
              >
                <span aria-hidden="true">{getInitial(task.assigned)}</span>
                <span className="sr-only" data-testid="assigned-name">{assigneeLabel(task.assigned)}</span>
              </span>
            )
          )}
          {!workerReplacesAssignee && !task.assigned && <span className="sr-only">Unassigned</span>}
        </div>

        {/* With touch there is no hover: the actions are a row of plain icons at the end of the card.
            With a mouse they float on the card's bottom edge. */}
        {canEdit && <div
          data-testid="hover-overlay"
          // With a mouse: on the card's bottom edge, over its 18px padding, the padding and the gap between
          // cards: never over the title (which opens the card) nor the foot's links. Hidden, it takes
          // no clicks. The column keeps 24px below its last card, so the bar is never cut. Placed with
          // a negative offset, not a transform: a transform gives it a layer of its own and Chrome
          // then draws the text around it grey instead of in colour.
          className="absolute -bottom-[18px] right-2.5 z-10 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto focus-within:opacity-100 [@media(pointer:coarse)]:opacity-100 [@media(pointer:coarse)]:pointer-events-auto [@media(pointer:coarse)]:static [@media(pointer:coarse)]:flex [@media(pointer:coarse)]:justify-end [@media(pointer:coarse)]:mt-1.5 [@media(pointer:coarse)]:-mr-2 [@media(pointer:coarse)]:-mb-2 transition-opacity duration-fast"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="bg-surface-elevated rounded-full shadow-md [@media(pointer:coarse)]:bg-transparent [@media(pointer:coarse)]:shadow-none">
            <CardActionMenu
              leftLabel={leftStatus?.name}
              rightLabel={rightStatus?.name}
              isMutating={isMutating}
              onMoveUp={handleMoveUp}
              onMoveDown={handleMoveDown}
              canMoveUp={canMoveUp}
              canMoveDown={canMoveDown}
              onMoveLeft={leftStatus ? () => moveTask(task.id, leftStatus.id) : undefined}
              onMoveRight={rightStatus ? () => moveTask(task.id, rightStatus.id) : undefined}
              onDelete={canDelete ? () => openDeleteTaskDialog(task) : undefined}
            />
          </div>
        </div>}
    </article>
  );
});
