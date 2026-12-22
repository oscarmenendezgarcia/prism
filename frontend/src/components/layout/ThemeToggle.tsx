/**
 * ThemeToggle — cycles through light -> dark -> system -> light.
 * Light is the default («B · Papel»); dark is the same design with other values.
 *
 * Icons (Material Symbols):
 *   system  → brightness_auto
 *   light   → light_mode
 *   dark    → dark_mode
 *
 * Pure UI component — all theme logic is delegated to useTheme hook.
 */

import React from 'react';
import { useTheme } from '@/hooks/useTheme';
import type { ThemePreference } from '@/hooks/useTheme';
import { Tooltip } from '@/components/shared/Tooltip';

const CYCLE: ThemePreference[] = ['light', 'dark', 'system'];

const ICON: Record<ThemePreference, string> = {
  system: 'brightness_auto',
  light: 'light_mode',
  dark: 'dark_mode',
};

const LABEL: Record<ThemePreference, string> = {
  light: 'Switch to dark mode',
  dark: 'Switch to system mode',
  system: 'Switch to light mode',
};

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  function handleClick() {
    const currentIndex = CYCLE.indexOf(theme);
    const nextIndex = (currentIndex + 1) % CYCLE.length;
    setTheme(CYCLE[nextIndex]);
  }

  return (
    <Tooltip label={LABEL[theme]} className="flex-shrink-0">
    <button
      type="button"
      onClick={handleClick}
      aria-label={LABEL[theme]}
      className="inline-flex items-center justify-center w-9 h-9 max-sm:touch-hit rounded-full flex-shrink-0 text-text-secondary hover:bg-surface-variant hover:text-text-primary press leading-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span
        className="material-symbols-outlined text-lg leading-none"
        aria-hidden="true"
      >
        {ICON[theme]}
      </span>
    </button>
    </Tooltip>
  );
}
