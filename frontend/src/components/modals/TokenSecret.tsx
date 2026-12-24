/**
 * A token just made. Its secret is shown this once, with a way to copy it: it comes into view,
 * wherever the page was, and takes the focus, so that it is selected and said aloud.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/shared/Button';
import { copyText } from '@/utils/clipboard';

export const TOKEN_FIELD = 'bg-surface border border-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50';
/** A small action written as text: Revoke, Done. On a phone it takes a finger's zone. */
export const TOKEN_ACTION = 'max-sm:touch-hit pointer-coarse:touch-hit text-xs font-medium hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm';
/** The tokens of a section. It takes the focus when the button that had it goes: Done, or Revoke with its row. */
export const TOKEN_LIST = 'flex flex-col divide-y divide-border/40 border-y border-border/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export function TokenSecret({ secret, onDone }: { secret: string; onDone: () => void }) {
  const warningId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  // The whole box: the focus alone brings only the field, without the warning above it.
  useEffect(() => { boxRef.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const copy = async () => { if (await copyText(secret)) setCopied(true); };
  return (
    <div ref={boxRef} className="mb-4 p-3 rounded-xl border border-primary/30 bg-primary/[0.06]" data-testid="token-secret">
      <div className="flex items-center gap-2">
        <p id={warningId} className="text-sm font-semibold text-text-primary flex-1">Copy your new token now. You won't see it again.</p>
        <button type="button" className={`${TOKEN_ACTION} touch-hit-up text-primary`} onClick={onDone}>Done</button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input autoFocus readOnly value={secret} aria-label="New token" aria-describedby={warningId} data-testid="token-value" onFocus={(e) => e.target.select()} className={`${TOKEN_FIELD} flex-1 min-w-0 font-mono text-xs`} />
        <Button variant="secondary" size="sm" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
      </div>
    </div>
  );
}
