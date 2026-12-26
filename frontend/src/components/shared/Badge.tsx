/**
 * Task type badge — renders feature, bug, tech-debt, chore, or done variants.
 * ADR-002: replaces .badge .badge-task .badge-research etc.
 * «B · Papel»: solid token tints, 11.5px bold, no capitals.
 */

import React from 'react';
import type { TaskType } from '@/types';

type BadgeType = TaskType | 'done';

interface BadgeProps {
  type: BadgeType;
  /** Shown instead of the type's own name, as written. */
  label?: string;
  className?: string;
}

/** «B · Papel»: a solid tint of its own token and the text of that tint, in both themes. */
export const BADGE_CLASSES: Record<BadgeType, string> = {
  feature:     'bg-badge-feature-bg text-badge-feature-text',
  bug:         'bg-badge-bug-bg text-badge-bug-text',
  'tech-debt': 'bg-badge-tech-debt-bg text-badge-tech-debt-text',
  chore:       'bg-badge-chore-bg text-badge-chore-text',
  epic:        'bg-badge-epic-bg text-white',
  done:        'bg-badge-done-bg text-badge-done-text',
};

/** Only the text colour of each badge: for what is drawn over one, like a select's chevron. */
export const BADGE_TEXT: Record<BadgeType, string> = {
  feature:     'text-badge-feature-text',
  bug:         'text-badge-bug-text',
  'tech-debt': 'text-badge-tech-debt-text',
  chore:       'text-badge-chore-text',
  epic:        'text-white',
  done:        'text-badge-done-text',
};

/** Human-readable label shown inside the badge. */
const badgeLabel: Record<BadgeType, string> = {
  feature:     'Feature',
  bug:         'Bug',
  'tech-debt': 'Tech debt',
  chore:       'Chore',
  epic:        'Epic',
  done:        'Done',
};

export function Badge({ type, label, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center h-[21px] px-2 rounded-full text-[11.5px] font-bold whitespace-nowrap flex-shrink-0 ${BADGE_CLASSES[type]} ${className}`}
    >
      {label ?? badgeLabel[type]}
    </span>
  );
}
