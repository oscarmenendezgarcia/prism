/**
 * App header — brand, search, theme, New issue, what waits for you, and your account.
 */

import { Button } from '@/components/shared/Button';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Notifications } from '@/components/layout/Notifications';
import { UserMenu } from '@/components/layout/UserMenu';
import { useAppStore } from '@/stores/useAppStore';
import { IS_MAC } from '@/utils/platform';
import { useCanEdit } from '@/stores/useAuthStore';

// The global-search shortcut binds metaKey || ctrlKey (App.tsx), so it fires on both
// platforms. Show the matching modifier label: ⌘K on macOS, Ctrl K elsewhere.
const SEARCH_HINT = IS_MAC ? '⌘K' : 'Ctrl K';
const SEARCH_LABEL = `Search tasks (${SEARCH_HINT})`;

export function Header() {
  const openCreateModal = useAppStore((s) => s.openCreateModal);
  const openGlobalSearch = useAppStore((s) => s.openGlobalSearch);
  const canEdit = useCanEdit();

  return (
    // «B · Papel»: no border, no glass; the header sits on the page.
    <header className="flex items-center gap-2.5 h-header px-page bg-background sticky top-0 z-[100]">
      {/* Brand */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <span className="w-[22px] h-[22px] rounded-[7px] bg-primary" aria-hidden="true" />
        <h1 className="text-[21px] font-extrabold leading-none tracking-[-0.03em] text-text-primary">prism</h1>
      </div>

      {/* Centre: the search pill on md+; on a phone, an icon at the right */}
      <div className="flex flex-1 min-w-0 items-center justify-end md:justify-center">
        <button
          type="button"
          onClick={openGlobalSearch}
          aria-label={SEARCH_LABEL}
          className="md:hidden w-9 h-9 max-sm:touch-hit flex items-center justify-center rounded-full flex-shrink-0
            text-text-secondary hover:text-text-primary hover:bg-surface-variant
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary press"
        >
          <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">search</span>
        </button>
        <button
          type="button"
          onClick={openGlobalSearch}
          aria-label={SEARCH_LABEL}
          className="hidden md:flex w-full max-w-[380px] items-center gap-2 h-9 pl-3 pr-1.5
            bg-surface-variant rounded-full
            hover:bg-border
            active:scale-[0.99] motion-reduce:active:scale-100
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary
            transition-[background-color,scale] duration-fast ease-out cursor-pointer group"
        >
          <span className="material-symbols-outlined text-lg leading-none text-text-secondary shrink-0" aria-hidden="true">
            search
          </span>
          <span className="flex-1 text-[13.5px] text-text-tertiary text-left select-none">
            Search…
          </span>
          <kbd
            className="inline-flex items-center px-[7px] py-[3px] font-mono text-[11px] font-medium leading-normal
              text-text-secondary bg-surface-elevated rounded-full shrink-0"
            aria-hidden="true"
          >
            {SEARCH_HINT}
          </kbd>
        </button>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <ThemeToggle />
        {canEdit && (
          <Button
            variant="primary"
            onClick={openCreateModal}
            aria-label="Add new issue"
            className="w-11 px-0! sm:w-auto sm:pl-3! sm:pr-4! max-sm:touch-hit"
          >
            <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">
              add
            </span>
            <span className="hidden sm:inline">New issue</span>
          </Button>
        )}
        <Notifications />
        <UserMenu />
      </div>
    </header>
  );
}
