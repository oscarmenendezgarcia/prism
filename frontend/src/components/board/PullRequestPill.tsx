/** How a pull request is going, in a word and a colour: on the card and in the detail of its issue. */

import type { PullRequestState } from '@/types';
import { pullRequestLook } from '@/utils/pullRequest';

export function PullRequestPill({ pullRequest }: { pullRequest: PullRequestState }) {
  const { label, icon, tone } = pullRequestLook(pullRequest);
  return (
    <span data-testid="pull-request-pill" data-status={pullRequest.status} className={`inline-flex items-center gap-1 h-6 pl-1.5 pr-2.5 rounded-full text-xs font-semibold whitespace-nowrap ${tone}`}>
      <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">{icon}</span>
      {label}
    </span>
  );
}
