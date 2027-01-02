import type { WorkerHarnessId } from '@/types';
import { HARNESS_TONES, MARK_INK } from '@/utils/workers';

/** The sign of an agent's harness, square as on the board: a circle is a person. */
export function AgentMark({ harness = 'other' }: { harness?: WorkerHarnessId }) {
  const tone = HARNESS_TONES[harness] ?? HARNESS_TONES.other;
  return (
    <span aria-hidden="true" className={`w-6 h-6 grid place-items-center rounded-[7px] text-xs font-bold leading-none ${MARK_INK} flex-shrink-0 ${tone.className}`}>
      {tone.mark}
    </span>
  );
}
