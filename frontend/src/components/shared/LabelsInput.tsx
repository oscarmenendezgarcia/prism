/**
 * Labels as chips: type one and press Enter or a comma, remove with its ×.
 */

import React, { useState } from 'react';

const LABEL_MAX = 40;
const LABELS_MAX = 20;

interface LabelsInputProps {
  labels: string[];
  onChange: (labels: string[]) => void;
  disabled?: boolean;
  inputClassName?: string;
  chipsClassName?: string;
  id?: string;
  /** What the field is called, where it is not for adding. */
  label?: string;
  /** «B · Papel» in a detail: the labels are plain values; each one's × shows when pointed at or focused. */
  plain?: boolean;
}

export function LabelsInput({ labels, onChange, disabled, inputClassName = '', chipsClassName = '', id, label = 'Add a label', plain = false }: LabelsInputProps) {
  const [draft, setDraft] = useState('');

  const commit = () => {
    const typed = draft.split(',').map((l) => l.trim().slice(0, LABEL_MAX)).filter(Boolean);
    setDraft('');
    const next = [...new Set([...labels, ...typed])].slice(0, LABELS_MAX);
    if (next.length !== labels.length) onChange(next);
  };

  return (
    <div className={`flex flex-col ${plain ? 'gap-0' : 'gap-1.5'}`} data-testid="labels-input">
      {labels.length > 0 && (
        <div className={`flex flex-wrap ${plain ? 'gap-x-2' : 'gap-1.5'} ${chipsClassName}`}>
          {labels.map((label) => (
            <span key={label} className={plain
              ? 'group/label inline-flex items-center gap-0.5 min-h-6 text-[13.5px] font-semibold text-text-primary'
              : 'inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-surface-variant text-text-secondary'}>
              {label}
              <button
                type="button"
                disabled={disabled}
                aria-label={`Remove label ${label}`}
                onClick={() => onChange(labels.filter((l) => l !== label))}
                className={plain
                  // In the flow, so no label covers the next one's ×; a finger sees it and gets 24px.
                  ? 'relative inline-flex text-text-tertiary hover:text-error opacity-0 group-hover/label:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 after:absolute after:-inset-1.5 disabled:hidden transition-[color,opacity] duration-fast'
                  : 'relative inline-flex text-text-tertiary hover:text-error after:absolute after:-inset-1.5 disabled:opacity-40 transition-colors duration-fast'}
              >
                <span className="material-symbols-outlined text-xs leading-none" aria-hidden="true">close</span>
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        id={id}
        type="text"
        value={draft}
        disabled={disabled}
        maxLength={LABEL_MAX}
        placeholder={`${label}…`}
        aria-label={label}
        className={inputClassName}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            commit();
          }
        }}
      />
    </div>
  );
}
