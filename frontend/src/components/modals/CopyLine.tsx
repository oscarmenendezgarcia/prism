/** A line to copy and paste somewhere else, whole in sight, and its button. */

import { useEffect, useState } from 'react';
import { BAR_ICON } from '@/components/shared/barButton';
import { Button } from '@/components/shared/Button';
import { copyText } from '@/utils/clipboard';

const SAID_MS = 2000;

interface CopyLineProps {
  text: string;
  /** What its button copies, for a screen reader. */
  label: string;
  /** A command, and the main thing of its screen; if not, words to say to an agent. */
  command?: boolean;
}

export function CopyLine({ text, label, command = false }: CopyLineProps) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), SAID_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => { if (await copyText(text)) setCopied(true); };

  return (
    <div className="rounded-xl bg-surface-sunken border border-border p-3 flex flex-col gap-3 sm:flex-row sm:items-center">
      <p className={`flex-1 min-w-0 text-[13px] leading-relaxed text-text-primary break-words select-all ${command ? 'font-mono [overflow-wrap:anywhere]' : ''}`}>{text}</p>
      <Button
        variant={command ? 'primary' : 'outlined'}
        aria-label={label}
        onClick={() => void copy()}
        className="flex-shrink-0 sm:min-w-28 max-sm:touch-hit pointer-coarse:touch-hit"
      >
        <span className={BAR_ICON} aria-hidden="true">{copied ? 'check' : 'content_copy'}</span>
        {copied ? 'Copied' : 'Copy'}
      </Button>
      <span role="status" className="sr-only">{copied && 'Copied'}</span>
    </div>
  );
}
