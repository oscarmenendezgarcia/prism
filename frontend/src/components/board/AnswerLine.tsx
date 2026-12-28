/**
 * An answer written where there is little room: one line that grows with it, and its button inside.
 */

import { useLayoutEffect, useRef } from 'react';
import { ANSWER_MAX } from '@/components/board/AnswerForm';
import { Button } from '@/components/shared/Button';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { keepFieldFocus } from '@/utils/touch';

interface AnswerLineProps {
  label: string;
  /** The word of the button that sends it. */
  action: string;
  text: string;
  onChange: (text: string) => void;
  onSend: (text: string) => void;
  /** Shows Cancel, which Escape does too. Without it, Escape leaves the field. */
  onCancel?: () => void;
  /** The id of what is answered. */
  describedBy: string;
}

export function AnswerLine({ label, action, text, onChange, onSend, onCancel, describedBy }: AnswerLineProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // On a phone, Enter is the only way to a new line.
  const entersToSend = useMediaQuery('(pointer: fine)');
  useLayoutEffect(() => {
    const field = ref.current!;
    field.style.height = '0';
    field.style.height = `${field.scrollHeight}px`;
    if (document.activeElement === field) field.scrollIntoView?.({ block: 'nearest' });
  }, [text]);

  const answer = text.trim();
  const send = () => { if (answer) onSend(answer); };
  return (
    <form className="flex items-end gap-1 w-full" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <div className="relative flex-1 min-w-0">
        <label className="flex pointer-coarse:touch-hit" onMouseDown={keepFieldFocus}>
          <textarea
            ref={ref}
            rows={1}
            value={text}
            placeholder={label}
            aria-label={label}
            aria-describedby={describedBy}
            // With Cancel, it was asked for.
            autoFocus={onCancel !== undefined}
            maxLength={ANSWER_MAX}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && entersToSend && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
              if (e.key !== 'Escape') return;
              // The first Escape is for the field, not for the list.
              e.stopPropagation();
              if (onCancel) onCancel(); else e.currentTarget.blur();
            }}
            className="w-full min-h-control max-h-33 scroll-my-3.5 py-2 pl-3.5 pr-11 rounded-doc bg-transparent shadow-[inset_0_0_0_1px_var(--color-border)] focus:shadow-[inset_0_0_0_2px_var(--color-primary)] text-field leading-5 text-text-primary placeholder:text-text-secondary resize-none outline-none transition-ui"
          />
        </label>
        {answer && (
          <span className="absolute right-1 bottom-1">
            <button type="submit" aria-label={action} className="grid place-items-center w-7 h-7 pointer-coarse:touch-hit rounded-full bg-primary text-on-primary hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-elevated press">
              <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">arrow_upward</span>
            </button>
          </span>
        )}
      </div>
      {onCancel && <Button type="button" variant="ghost" size="sm" className="h-control pointer-coarse:text-[13px] pointer-coarse:touch-hit text-text-secondary" onClick={onCancel}>Cancel</Button>}
    </form>
  );
}
