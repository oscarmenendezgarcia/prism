/**
 * Whom the issue of a card waits for, and for what, in a box under its agent: amber when it waits
 * for whoever is looking, grey when it is someone else's turn. It is answered in the issue.
 */

import type { IssueWait } from '@/types';
import { useAuthStore } from '@/stores/useAuthStore';
import { isYours, waitBoxTone, waitLead, waitLeadTone, waitLine, waitPreview } from '@/utils/waits';

export function WaitNote({ wait }: { wait: IssueWait }) {
  const me = useAuthStore((s) => s.status?.user);
  const yours = isYours(wait, me);
  const text = waitPreview(wait, me);
  return (
    <div
      data-testid="wait-note"
      data-yours={yours || undefined}
      title={waitLine(wait, me)}
      className={`mt-[7px] px-2.5 py-[7px] rounded-note ${waitBoxTone(yours)} text-[12.5px] leading-[1.4]`}
    >
      {/* Apart from the padding, where a third line would show. */}
      <p className="line-clamp-2 break-words">
        <b className={`font-bold ${waitLeadTone(yours)}`}>{waitLead(wait, me)}{text ? ':' : ''}</b>
        {text ? ` ${text}` : ''}
      </p>
    </div>
  );
}
