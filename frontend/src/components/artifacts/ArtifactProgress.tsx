/**
 * How the issues that came from a document are going: a bar with a segment per issue, coloured
 * as the dots of their statuses, and the words for it.
 */

import React from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { statusDotClass } from '@/utils/issues';
import { artifactIcon, inProgressOrder, statusOf } from '@/utils/artifacts';
import type { ArtifactStatusCount, Status, StatusCategory } from '@/types';

const NO_STATUSES: Status[] = [];

/** The small capitals over a section: Source, Results, a group of issues, the head of a table. */
export const SECTION_LABEL = 'text-[10px] font-semibold text-text-tertiary uppercase tracking-[0.10em]';

/** A bar holds a segment per issue up to this many; past it, each segment stands for several. */
const MAX_SEGMENTS = 24;

export function useSpaceStatuses(): Status[] {
  return useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId)?.statuses) ?? NO_STATUSES;
}

export function StatusDot({ statusId, category, className = 'w-2 h-2' }: { statusId: string; category: StatusCategory; className?: string }) {
  const statuses = useSpaceStatuses();
  const status = statusOf(statusId, category, statuses);
  return <span className={`${className} rounded-full flex-shrink-0 ${statusDotClass(status, statuses)}`} aria-hidden="true" />;
}

/**
 * The colour of each segment, in the order of progress. Over MAX_SEGMENTS issues, the segments
 * are shared out by largest remainder, so a status with any issue keeps at least its share.
 */
function segmentsOf(counts: ArtifactStatusCount[], statuses: Status[]): string[] {
  const ordered = inProgressOrder(counts.filter((c) => c.n > 0), statuses);
  const total = ordered.reduce((sum, c) => sum + c.n, 0);
  const colour = (c: ArtifactStatusCount) => statusDotClass(statusOf(c.statusId, c.category, statuses), statuses);
  if (total <= MAX_SEGMENTS) return ordered.flatMap((c) => Array<string>(c.n).fill(colour(c)));
  const exact = ordered.map((c) => (c.n * MAX_SEGMENTS) / total);
  const slots = exact.map(Math.floor);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0, left = MAX_SEGMENTS - slots.reduce((a, b) => a + b, 0); k < left; k += 1) slots[order[k][1]] += 1;
  return ordered.flatMap((c, i) => Array<string>(slots[i]).fill(colour(c)));
}

interface ProgressBarProps {
  counts: ArtifactStatusCount[];
  /** 'mini' in a row or a card, 'full' on the page of the document. */
  size?: 'mini' | 'full';
  /** The width of a mini bar. */
  width?: string;
}

/** Decorative: the words next to it say the same. */
export function ProgressBar({ counts, size = 'mini', width = 'w-[120px]' }: ProgressBarProps) {
  const statuses = useSpaceStatuses();
  const segments = segmentsOf(counts, statuses);
  if (segments.length === 0) return null;
  return (
    <span
      aria-hidden="true"
      data-testid="progress-bar"
      className={`flex items-center ${size === 'full' ? 'gap-1 h-1.5 w-full' : `gap-0.5 h-1 ${width}`} flex-shrink-0`}
    >
      {segments.map((colour, i) => <span key={i} className={`h-full flex-1 min-w-px rounded-full ${colour}`} />)}
    </span>
  );
}

/** «3 of 10 done». */
export function doneLabel(done: number, total: number): string {
  return `${done} of ${total} done`;
}

/** «2 in progress · 1 in review · 4 to do»: what is not done yet, in the order of the bar. */
export function ProgressLegend({ counts }: { counts: ArtifactStatusCount[] }) {
  const statuses = useSpaceStatuses();
  const open = inProgressOrder(counts.filter((c) => c.n > 0 && c.category !== 'done'), statuses);
  if (open.length === 0) return null;
  return (
    <p className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-text-secondary" data-testid="progress-legend">
      {open.map((c) => (
        <span key={c.statusId} className="inline-flex items-center gap-1.5">
          <StatusDot statusId={c.statusId} category={c.category} className="w-1.5 h-1.5" />
          {c.n} {statusOf(c.statusId, c.category, statuses).name.toLowerCase()}
        </span>
      ))}
    </p>
  );
}

/** The square with the icon of a document, as rows and cards show it. */
export function ArtifactIconTile({ name, className = 'w-8 h-8' }: { name: string; className?: string }) {
  return (
    <span className={`${className} rounded-sm bg-surface-variant border border-border/40 flex items-center justify-center flex-shrink-0`} aria-hidden="true">
      <span className="material-symbols-outlined text-[16px] leading-none text-text-secondary">{artifactIcon(name)}</span>
    </span>
  );
}
