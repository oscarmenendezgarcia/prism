/** The answers an agent proposes to its question: one press sends its text. The rest fade while it is sent. */

import { useState } from 'react';

interface AnswerOptionsProps {
  options: string[];
  busy: boolean;
  onPick: (option: string) => void;
  /** The id of the question. */
  describedBy?: string;
}

export function AnswerOptions({ options, busy, onPick, describedBy }: AnswerOptionsProps) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div role="group" aria-label="Proposed answers" aria-describedby={describedBy} className="flex flex-col gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          disabled={busy}
          onClick={() => { setPicked(option); onPick(option); }}
          data-testid="answer-option"
          className={`w-full min-h-12 px-5 py-2.5 rounded-3xl bg-surface shadow-card text-[15px] leading-snug font-semibold text-text-primary break-words hover:bg-primary-container hover:text-on-primary-container focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed press ${busy && option === picked ? '' : 'disabled:opacity-50'}`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
