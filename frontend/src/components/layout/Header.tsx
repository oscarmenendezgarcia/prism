/**
 * App header — brand, search, New issue, what waits for you, and your account.
 */

import { Button } from '@/components/shared/Button';
import { Notifications } from '@/components/layout/Notifications';
import { UserMenu } from '@/components/layout/UserMenu';
import { BAR_BUTTON, BAR_BUTTON_FILLED, BAR_BUTTON_ROUND, BAR_ICON } from '@/components/shared/barButton';
import { useAppStore } from '@/stores/useAppStore';
import { IS_MAC } from '@/utils/platform';
import { useCanEdit } from '@/stores/useAuthStore';

// The global-search shortcut binds metaKey || ctrlKey (App.tsx), so it fires on both
// platforms. Show the matching modifier label: ⌘K on macOS, Ctrl K elsewhere.
const SEARCH_HINT = IS_MAC ? '⌘K' : 'Ctrl K';
const SEARCH_LABEL = `Search issues and artifacts (${SEARCH_HINT})`;

export function Header() {
  const openCreateModal = useAppStore((s) => s.openCreateModal);
  const openGlobalSearch = useAppStore((s) => s.openGlobalSearch);
  const canEdit = useCanEdit();

  return (
    // «B · Papel»: no border, no glass; the header sits on the page.
    <header className="flex items-center gap-2 h-header px-page bg-background sticky top-0 z-[100]">
      {/* Brand */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <span className="w-[22px] h-[22px] rounded-[7px] bg-primary" aria-hidden="true" />
        <h1 className="text-[21px] font-extrabold leading-none tracking-[-0.03em] text-text-primary">prism</h1>
      </div>

      {/* Centre: the search pill, from md. On a phone it is an icon at the right, before the bell. */}
      <div className="flex flex-1 min-w-0 items-center justify-center">
        <button
          type="button"
          onClick={openGlobalSearch}
          aria-label={SEARCH_LABEL}
          className={`hidden md:flex ${BAR_BUTTON_FILLED} rounded-full w-full max-w-[380px] items-center gap-2 h-control pointer-coarse:touch-hit pl-3 pr-1.5
            active:scale-[0.99] motion-reduce:active:scale-100
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary
            transition-[background-color,scale] duration-fast ease-out cursor-pointer group`}
        >
          <span className={`${BAR_ICON} text-text-secondary shrink-0`} aria-hidden="true">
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

      {/* The main action first, then what you look up or look at, and your account last. */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {canEdit && (
          <Button
            variant="primary"
            onClick={openCreateModal}
            aria-label="Add new issue"
            className="max-sm:w-control max-sm:px-0 sm:pl-3 max-sm:touch-hit pointer-coarse:touch-hit"
          >
            <span className={BAR_ICON} aria-hidden="true">
              add
            </span>
            <span className="hidden sm:inline">New issue</span>
          </Button>
        )}
        <button
          type="button"
          onClick={openGlobalSearch}
          aria-label={SEARCH_LABEL}
          className={`md:hidden ${BAR_BUTTON} ${BAR_BUTTON_ROUND} ${BAR_BUTTON_FILLED} text-text-secondary`}
        >
          <span className={BAR_ICON} aria-hidden="true">search</span>
        </button>
        <Notifications />
        <UserMenu />
      </div>
    </header>
  );
}
