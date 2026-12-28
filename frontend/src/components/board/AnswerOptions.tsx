/** The answers an agent proposes to its question: one press sends its text. */

interface AnswerOptionsProps {
  options: string[];
  busy: boolean;
  onPick: (option: string) => void;
  /** The id of the question. */
  describedBy?: string;
}

export function AnswerOptions({ options, busy, onPick, describedBy }: AnswerOptionsProps) {
  return (
    <div role="group" aria-label="Proposed answers" aria-describedby={describedBy} className="flex flex-col gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          disabled={busy}
          onClick={() => onPick(option)}
          data-testid="answer-option"
          className="w-full min-h-12 px-5 py-2.5 rounded-3xl bg-surface shadow-card text-[15px] leading-snug font-semibold text-text-primary break-words hover:bg-primary-container hover:text-on-primary-container focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed press"
        >
          {option}
        </button>
      ))}
    </div>
  );
}
