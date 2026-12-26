import { clock } from '@/utils/clock';

/**
 * Text whose digits change in sight, such as the time of a video: every digit takes the room of the
 * widest, the 0, so that what is beside it stays where it is. DM Sans has no digits of one width, and
 * without them `tabular-nums` does nothing.
 */
export function SteadyDigits({ children }: { children: string }) {
  return (
    <>
      {/* In one piece: a screen reader would say the boxes one by one. */}
      <span className="sr-only">{children}</span>
      <span aria-hidden="true" className="whitespace-nowrap">
        {[...children].map((character, i) => (/\d/.test(character) ? <span key={i} className="inline-block w-[1ch] text-center">{character}</span> : character))}
      </span>
    </>
  );
}

/**
 * The second something is at, in the room of the last one: from 9:59 to 10:00 there is a digit more.
 * @param large - The gaps of a digit in the room of another would show: only what is beside it stays still.
 */
export function SteadyTime({ second, duration, large = false }: { second: number; duration: number | null; large?: boolean }) {
  return (
    <span className="inline-grid">
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 h-0">{clock(duration ?? 0).replace(/\d/g, '0')}</span>
      <span className="col-start-1 row-start-1">{large ? clock(second) : <SteadyDigits>{clock(second)}</SteadyDigits>}</span>
    </span>
  );
}
