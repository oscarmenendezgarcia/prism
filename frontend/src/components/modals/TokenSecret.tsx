/**
 * A token just made. Its secret is shown this once, with a way to copy it: it comes into view,
 * wherever the page was, and takes the focus, so that it is selected and said aloud.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { DONE_ACTION } from '@/components/shared/actionList';
import { Button } from '@/components/shared/Button';
import { copyText } from '@/utils/clipboard';

export const TOKEN_FIELD = 'bg-surface border border-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50';

/** How long a token is good for. */
export const AGENT_DAYS = [{ days: 30, label: '30 days' }, { days: 90, label: '90 days' }, { days: 365, label: 'a year' }] as const;

export function TokenSecret({ secret, onDone }: { secret: string; onDone: () => void }) {
  const warningId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  // The whole box: the focus alone brings only the field, without the warning above it.
  useEffect(() => { boxRef.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const copy = async () => { if (await copyText(secret)) setCopied(true); };
  return (
    <div ref={boxRef} className="p-3 rounded-xl border border-primary/30 bg-primary/[0.06]" data-testid="token-secret">
      <div className="flex items-center gap-2">
        <p id={warningId} className="text-sm font-semibold text-text-primary flex-1">Copy your new token now. You won't see it again.</p>
        <button type="button" className={DONE_ACTION} onClick={onDone}>Done</button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input autoFocus readOnly value={secret} aria-label="New token" aria-describedby={warningId} data-testid="token-value" onFocus={(e) => e.target.select()} className={`${TOKEN_FIELD} flex-1 min-w-0 font-mono text-xs`} />
        <Button variant="secondary" size="sm" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
      </div>
    </div>
  );
}
