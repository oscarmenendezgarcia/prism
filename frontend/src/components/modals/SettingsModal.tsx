/**
 * What whoever is signed in sets up for themselves: the theme of this browser, applied at once,
 * and their API tokens. One page and no tabs: a token just made stays in sight until they say Done.
 */

import { useId } from 'react';
import { Modal, ModalBody, ModalHeader, ModalTitle } from '@/components/shared/Modal';
import { SEGMENTS, segment } from '@/components/shared/segment';
import { THEMES, useTheme } from '@/hooks/useTheme';
import { ApiTokens } from './ApiTokens';

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const { theme, setTheme } = useTheme();
  const titleId = useId();
  const themeId = useId();

  return (
    <Modal open onClose={onClose} labelId={titleId} maxWidth="max-w-2xl">
      <ModalHeader>
        <ModalTitle id={titleId}>Settings</ModalTitle>
      </ModalHeader>
      <ModalBody className="flex flex-col gap-8">
        <section aria-labelledby={themeId} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h3 id={themeId} className="text-sm font-semibold text-text-primary">Theme</h3>
          <div role="group" aria-labelledby={themeId} className={`flex ${SEGMENTS}`}>
            {THEMES.map(({ id, label, icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={theme === id}
                onClick={() => setTheme(id)}
                className={`${segment(theme === id)} flex-auto justify-center sm:px-3.5`}
              >
                <span className="material-symbols-outlined text-base leading-none" aria-hidden="true">{icon}</span>
                {label}
              </button>
            ))}
          </div>
        </section>
        <ApiTokens />
      </ModalBody>
    </Modal>
  );
}
