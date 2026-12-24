/**
 * What whoever is signed in chooses for themselves, in this browser: the theme, applied at once.
 */

import { useId } from 'react';
import { Modal, ModalBody, ModalHeader, ModalTitle } from '@/components/shared/Modal';
import { SEGMENTS, segment } from '@/components/shared/segment';
import { THEMES, useTheme } from '@/hooks/useTheme';

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const { theme, setTheme } = useTheme();
  const titleId = useId();
  const themeId = useId();

  return (
    <Modal open onClose={onClose} labelId={titleId} maxWidth="max-w-sm">
      <ModalHeader>
        <ModalTitle id={titleId}>Settings</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <h3 id={themeId} className="mb-2 text-sm font-semibold text-text-primary">Theme</h3>
        <div role="group" aria-labelledby={themeId} className={`grid grid-cols-3 ${SEGMENTS}`}>
          {THEMES.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={theme === id}
              onClick={() => setTheme(id)}
              className={`${segment(theme === id)} justify-center`}
            >
              <span className="material-symbols-outlined text-base leading-none" aria-hidden="true">{icon}</span>
              {label}
            </button>
          ))}
        </div>
      </ModalBody>
    </Modal>
  );
}
