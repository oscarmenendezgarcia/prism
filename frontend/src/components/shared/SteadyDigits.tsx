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
