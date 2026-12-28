/** The answers an agent proposes to its question: one press gives its text. */

interface AnswerOptionsProps {
  options: string[];
  busy?: boolean;
  onPick: (option: string) => void;
  /** The id of the question. */
  describedBy?: string;
  /** After them, such as the way to write another. */
  children?: React.ReactNode;
}

export function AnswerOptions({ options, busy = false, onPick, describedBy, children }: AnswerOptionsProps) {
  return (
    <div role="group" aria-label="Proposed answers" aria-describedby={describedBy} className="flex flex-wrap items-center gap-2">
      {options.map((option) => (
        // A pill with one line, and still round with more.
        <button
          key={option}
          type="button"
          disabled={busy}
          onClick={() => onPick(option)}
          data-testid="answer-option"
          className="max-w-full min-h-8 px-3 py-1.5 pointer-coarse:min-h-control pointer-coarse:px-4 pointer-coarse:touch-hit rounded-doc border border-border text-xs pointer-coarse:text-[13px] leading-[1.35] font-semibold text-left text-text-primary break-words hover:bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed press"
        >
          {option}
        </button>
      ))}
      {children}
    </div>
  );
}
