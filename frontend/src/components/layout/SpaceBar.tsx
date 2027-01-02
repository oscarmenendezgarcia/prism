/**
 * The row of the spaces. The one on screen is the title of the page and its own menu: every space and, for
 * an admin, a new one and the settings of this one. Beside it, the others, one press away while they fit.
 */

import { useRef } from 'react';
import { MenuButton } from '@/components/shared/MoreMenu';
import { useAppStore } from '@/stores/useAppStore';
import { useIsAdmin } from '@/stores/useAuthStore';

const NEW = ':new';
const SETTINGS = ':settings';

export function SpaceBar() {
  const spaces = useAppStore((s) => s.spaces);
  const activeSpaceId = useAppStore((s) => s.activeSpaceId);
  const setActiveSpace = useAppStore((s) => s.setActiveSpace);
  const loadBoard = useAppStore((s) => s.loadBoard);
  const openSpaceModal = useAppStore((s) => s.openSpaceModal);
  const isAdmin = useIsAdmin();
  const title = useRef<HTMLButtonElement>(null);
  const active = spaces.find((space) => space.id === activeSpaceId);

  const go = (spaceId: string) => {
    if (spaceId === activeSpaceId) return;
    setActiveSpace(spaceId);
    void loadBoard();
  };

  const onSelect = (id: string) => {
    if (id === NEW) openSpaceModal('create');
    else if (id === SETTINGS) openSpaceModal('rename', active);
    else go(id);
  };

  return (
    <nav aria-label="Spaces" className="flex flex-shrink-0 items-end gap-6 h-14 sm:h-16 pb-1 px-page">
      {spaces.length > 0 && (
        <MenuButton
          ref={title}
          label={active ? `Space: ${active.name}` : 'Spaces'}
          alignEnd={false}
          items={[
            ...spaces.map(({ id, name }, i) => ({ id, label: name, checked: id === activeSpaceId, group: i === 0 ? 'Spaces' : undefined })),
            ...(isAdmin ? [{ id: NEW, label: 'New space', icon: 'add', separated: true }] : []),
            ...(isAdmin && active ? [{ id: SETTINGS, label: 'Space settings', icon: 'settings' }] : []),
          ]}
          onSelect={onSelect}
          testId="space-menu"
          className="flex items-center gap-1 min-w-0 min-h-control max-sm:touch-hit pointer-coarse:touch-hit rounded-sm text-[24px] sm:text-[28px] leading-[1.2] font-extrabold tracking-[-0.035em] text-text-primary press focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
        >
          {/* One made elsewhere may be on screen before it is among them. */}
          <span title={active?.name} className="truncate max-w-[26rem]">{active?.name ?? 'Spaces'}</span>
          <span className="material-symbols-outlined text-[24px] leading-none tracking-normal font-normal text-text-tertiary flex-shrink-0" aria-hidden="true">expand_more</span>
        </MenuButton>
      )}
      {/* For the pointer: the keyboard and screen readers have them in the menu. What does not fit wraps out of
          sight; the empty ::before lets the first one wrap too. Each line is as tall as the zone of a finger. */}
      <div aria-hidden="true" className="flex flex-1 flex-wrap content-start min-w-0 h-touch -my-1 -mx-[11px] overflow-clip before:h-touch">
        {spaces.filter((space) => space !== active).map(({ id, name }) => (
          <button
            key={id}
            type="button"
            tabIndex={-1}
            title={name}
            // It goes from here to the title, and the keyboard with it: it never stays in what is hidden from it.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { go(id); title.current?.focus(); }}
            className="flex-shrink-0 my-1 h-control max-sm:touch-hit pointer-coarse:touch-hit px-[11px] text-[15px] font-semibold text-text-tertiary hover:text-text-primary press focus:outline-hidden"
          >
            <span className="block max-w-[160px] truncate">{name}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
