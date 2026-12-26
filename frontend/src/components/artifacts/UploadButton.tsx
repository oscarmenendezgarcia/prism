/**
 * The button that picks a file to upload as an artifact. While it goes up it says how far it has
 * got: a video takes its time.
 */

import React, { useRef } from 'react';
import { Button } from '@/components/shared/Button';
import { SteadyDigits } from '@/components/shared/SteadyDigits';
import { ARTIFACT_ACCEPT } from '@/utils/artifacts';

interface UploadButtonProps {
  label: string;
  icon?: 'upload' | 'add';
  variant: 'secondary' | 'ghost';
  /** What the file is for, for whoever cannot see where the button is. */
  inputLabel: string;
  inputTestId: string;
  /** Of the upload under way, from 0 to 100, or null when there is none. */
  progress: number | null;
  /** Without it there is no button, but a file that was being chosen still arrives. */
  offered?: boolean;
  /** Something else is going on, and this waits for it. */
  waits?: boolean;
  onFile: (file: File) => void;
  className?: string;
}

export function UploadButton({ label, icon = 'upload', variant, inputLabel, inputTestId, progress, offered = true, waits = false, onFile, className = '' }: UploadButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  const uploading = progress !== null;
  const blocked = uploading || waits;
  return (
    <>
      {offered && (
        <Button
          variant={variant}
          size="sm"
          // Not disabled: a button that disables itself under the keyboard throws the focus away.
          onClick={() => { if (!blocked) input.current?.click(); }}
          aria-busy={uploading || undefined}
          aria-disabled={blocked || undefined}
          className={`max-sm:touch-hit aria-disabled:cursor-wait ${waits ? 'opacity-50' : ''} ${className}`}
        >
          <span className={`material-symbols-outlined text-[16px] leading-none ${uploading ? 'animate-spin' : ''}`} aria-hidden="true">{uploading ? 'progress_activity' : icon}</span>
          {uploading ? <span><SteadyDigits>{`Uploading… ${progress}%`}</SteadyDigits></span> : label}
        </Button>
      )}
      <input
        ref={input}
        type="file"
        accept={ARTIFACT_ACCEPT}
        className="hidden"
        tabIndex={-1}
        aria-label={inputLabel}
        data-testid={inputTestId}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}
