/**
 * Where the answer to a question, or what has to change in some work, is written and sent.
 */

import { useId, useState } from 'react';
import { Button } from '@/components/shared/Button';
import { NOTE_FIELD } from '@/components/shared/fieldClasses';
import { unsent } from '@/utils/unsent';

const TEXT_MAX = 5000;

interface AnswerFormProps {
  label: string;
  /** The word of the button that sends it. */
  action: string;
  busy: boolean;
  onSend: (text: string) => void;
  /** What was written before it was cancelled. */
  draft?: string;
  /** Shows Cancel, which Escape does too, and gives what was written. Without it, Escape leaves the field. */
  onCancel?: (draft: string) => void;
  autoFocus?: boolean;
  /** The id of what is answered, to tell this apart from others like it. */
  describedBy?: string;
  /** Beside the buttons. */
  children?: React.ReactNode;
}

export function AnswerForm({ label, action, busy, onSend, draft = '', onCancel, autoFocus, describedBy, children }: AnswerFormProps) {
  const [text, setText] = useState(draft);
  const fieldId = useId();
  return (
    <form {...unsent(text.trim() !== '' && !busy)} className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSend(text.trim()); }}>
      <label htmlFor={fieldId} className="flex flex-col gap-1.5 text-xs font-semibold">
        {label}
        <textarea
          id={fieldId}
          aria-describedby={describedBy}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            if (onCancel) onCancel(text); else e.currentTarget.blur();
          }}
          data-escape-local
          rows={3}
          maxLength={TEXT_MAX}
          className={`w-full font-normal ${NOTE_FIELD}`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" className="max-sm:touch-hit" aria-describedby={describedBy} disabled={busy || !text.trim()}>{action}</Button>
        {onCancel && <Button type="button" variant="ghost" className="max-sm:touch-hit" disabled={busy} onClick={() => onCancel(text)}>Cancel</Button>}
        {children}
      </div>
    </form>
  );
}
