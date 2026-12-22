/**
 * End of the spaces row: open the space's settings.
 */

import { useAppStore } from '@/stores/useAppStore';
import { useIsAdmin } from '@/stores/useAuthStore';

export function SpaceSettingsButton() {
  const openSpaceModal = useAppStore((s) => s.openSpaceModal);
  const isAdmin = useIsAdmin();
  const space = useAppStore((s) => s.spaces.find((sp) => sp.id === s.activeSpaceId));

  if (!space || !isAdmin) return <div className="pr-3.5 sm:pr-8 flex-shrink-0" />;

  return (
    <div className="flex items-end h-13 sm:h-15 sm:pb-1.5 pl-1.5 pr-3.5 sm:pr-8 flex-shrink-0">
      <button
        type="button"
        onClick={() => openSpaceModal('rename', space)}
        aria-label="Space settings"
        title="Space settings"
        data-testid="space-settings-button"
        className="flex items-center justify-center w-9 h-9 -mb-0.5 rounded-full text-text-secondary hover:bg-surface-variant hover:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-fast"
      >
        <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">settings</span>
      </button>
    </div>
  );
}
