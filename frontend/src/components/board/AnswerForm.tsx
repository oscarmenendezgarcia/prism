/**
 * Where the answer to a question, or what has to change in some work, is written and sent.
 */

import { useId, useState } from 'react';
import { Button, type ButtonSize } from '@/components/shared/Button';
import { NOTE_FIELD } from '@/components/shared/fieldClasses';
import { unsent } from '@/utils/unsent';

/** The server takes no more. */
export const ANSWER_MAX = 5000;

interface AnswerFormProps {
  label: string;
  /** The word of the button that sends it. */
  action: string;
  busy: boolean;
  onSend: (text: string) => void;
  /** What was written before, when this was cancelled or shown somewhere else. */
  draft?: string;
  /** What is written, for whoever keeps it. */
  onDraft?: (text: string) => void;
  /** Whoever keeps it does so for good: closing this loses nothing, and does not ask. */
  isKept?: boolean;
  /** Shows Cancel, which Escape does too. Without it, Escape leaves the field. */
  onCancel?: () => void;
  /** The longest it may be, with less room when something else goes with it. */
  max?: number;
  autoFocus?: boolean;
  /** The id of what is answered, to tell this apart from others like it. */
  describedBy?: string;
  /** Of its buttons: the large ones share the width. */
  size?: ButtonSize;
  /** Beside the buttons. */
  children?: React.ReactNode;
}

export function AnswerForm({ label, action, busy, onSend, draft = '', onDraft, isKept = false, onCancel, max = ANSWER_MAX, autoFocus, describedBy, size, children }: AnswerFormProps) {
  const [text, setText] = useState(draft);
  const fieldId = useId();
  const buttonClass = `max-sm:touch-hit ${size === 'lg' ? 'flex-1' : ''}`;
  const over = text.trim().length - max;
  return (
    <form {...unsent(text.trim() !== '' && !busy && !isKept)} className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSend(text.trim()); }}>
      <label htmlFor={fieldId} className="flex flex-col gap-1.5 text-xs font-semibold">
        {label}
        <textarea
          id={fieldId}
          aria-describedby={describedBy}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => { setText(e.target.value); onDraft?.(e.target.value); }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            if (onCancel) onCancel(); else e.currentTarget.blur();
          }}
          data-escape-local
          rows={3}
          maxLength={max}
          // Brought into sight as it gets the focus, or as a phone's keyboard opens, with its buttons under it.
          className={`w-full font-normal scroll-mb-20 ${NOTE_FIELD}`}
        />
      </label>
      {/* Written before there was less room. */}
      <p role="status" className="text-[13px] leading-[1.4] empty:sr-only">{over > 0 && `${over} characters too long to send with your notes.`}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" size={size} className={buttonClass} aria-describedby={describedBy} disabled={busy || !text.trim() || over > 0}>{action}</Button>
        {onCancel && <Button type="button" variant="ghost" size={size} className={buttonClass} disabled={busy} onClick={onCancel}>Cancel</Button>}
        {children}
      </div>
    </form>
  );
}
