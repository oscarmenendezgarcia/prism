/**
 * ThemeToggle — goes from each theme to the next: light -> dark -> system -> light.
 * For the pages before the app; once in, the theme is in the account menu.
 *
 * Pure UI component — all theme logic is delegated to useTheme hook.
 */

import { THEMES, useTheme } from '@/hooks/useTheme';
import { Tooltip } from '@/components/shared/Tooltip';

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const at = THEMES.findIndex(({ id }) => id === theme);
  const next = THEMES[(at + 1) % THEMES.length];
  const label = `Switch to ${next.label.toLowerCase()} mode`;

  return (
    <Tooltip label={label} className="flex-shrink-0">
    <button
      type="button"
      onClick={() => setTheme(next.id)}
      aria-label={label}
      className="inline-flex items-center justify-center w-9 h-9 max-sm:touch-hit rounded-full flex-shrink-0 text-text-secondary hover:bg-surface-variant hover:text-text-primary press leading-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span
        className="material-symbols-outlined text-lg leading-none"
        aria-hidden="true"
      >
        {THEMES[at].icon}
      </span>
    </button>
    </Tooltip>
  );
}
