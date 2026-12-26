/**
 * Whom the issue of a card waits for, since when and for what, in a box under its agent: amber when
 * it waits for whoever is looking, grey when it is someone else's turn. Over a day of waiting for
 * whoever is looking, it has a clock and an outline too. It is answered in the issue.
 */

import type { IssueWait } from '@/types';
import { useNow } from '@/hooks/useNow';
import { useAuthStore } from '@/stores/useAuthStore';
import { formatWaited } from '@/utils/formatRelativeTime';
import { isLate, isYours, waitBoxTone, waitLead, waitLeadTone, waitLine, waitPreview, waitSince } from '@/utils/waits';

export function WaitNote({ wait }: { wait: IssueWait }) {
  const me = useAuthStore((s) => s.status?.user);
  const now = useNow(60_000);
  const yours = isYours(wait, me);
  const late = isLate(wait, me, now);
  const since = waitSince(wait, me);
  const waited = formatWaited(since, now);
  const text = waitPreview(wait, me);
  return (
    <div
      data-testid="wait-note"
      data-yours={yours || undefined}
      data-late={late || undefined}
      title={waitLine(wait, me)}
      className={`mt-[7px] px-2.5 py-[7px] rounded-note ${waitBoxTone(yours)} ${late ? 'ring-1 ring-inset ring-warning-line' : ''} text-[12.5px] leading-[1.4]`}
    >
      {/* Apart from the padding, where a third line would show. */}
      <p className="line-clamp-2 break-words">
        <b className={`font-bold ${waitLeadTone(yours)}`}>
          {late && <span className="material-symbols-outlined mr-1 text-[15px] leading-none align-[-2.5px]" aria-hidden="true">schedule</span>}
          {waitLead(wait, me)}
          {waited && <>{' · '}<time dateTime={since} className="whitespace-nowrap">{waited}</time></>}
          {text ? ':' : ''}
        </b>
        {text ? ` ${text}` : ''}
      </p>
    </div>
  );
}
