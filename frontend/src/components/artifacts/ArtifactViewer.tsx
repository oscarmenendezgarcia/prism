/**
 * Shows an artifact where it is, without letting it act as Prism.
 *
 * HTML goes in a frame sandboxed without Prism's origin, and the server serves it with a CSP
 * that cuts it off from the network too: its scripts run, but reach nothing. Markdown and text
 * go through Prism's own renderer, images in an <img>, and the rest (PDF) as a download.
 */

import React, { useEffect, useRef, useState } from 'react';
import { artifactContentUrl, getArtifactText, TEXT_RENDER_LIMIT } from '@/api/client';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { formatBytes, viewOf } from '@/utils/artifacts';
import type { ArtifactRef } from '@/types';

interface ArtifactViewerProps {
  spaceId: string;
  artifact: ArtifactRef;
}

/** A frame that never answers (offline, a server restarted, an artifact deleted) is an error, not a pulse forever. */
const FRAME_TIMEOUT_MS = 10_000;

const TONAL = 'inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-medium bg-primary/[0.12] text-primary hover:bg-primary/[0.20] active:scale-[0.97] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-ui duration-fast ease-default';

function Placeholder({ icon, children, role }: { icon: string; children: React.ReactNode; role?: 'status' | 'alert' }) {
  return (
    <div role={role} className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="material-symbols-outlined text-[32px] leading-none text-text-tertiary" aria-hidden="true">{icon}</span>
      <div className="text-sm text-text-secondary max-w-[40ch]">{children}</div>
    </div>
  );
}

function DownloadLink({ spaceId, artifact, label }: { spaceId: string; artifact: ArtifactRef; label: string }) {
  return (
    <a href={artifactContentUrl(spaceId, artifact.id, { download: true })} download={artifact.name} className={TONAL}>
      <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">download</span>
      {label}
    </a>
  );
}

function TextArtifact({ spaceId, artifact, markdown }: ArtifactViewerProps & { markdown: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setText(null);
    setFailed(false);
    getArtifactText(spaceId, artifact.id, controller.signal)
      .then((page) => { setText(page.text); setTruncated(page.truncated); })
      .catch((err: unknown) => { if ((err as Error).name !== 'AbortError') setFailed(true); });
    return () => controller.abort();
  }, [spaceId, artifact.id, attempt]);

  if (failed) {
    return (
      <Placeholder icon="error" role="alert">
        <p>This document could not be loaded.</p>
        <button type="button" onClick={() => setAttempt((n) => n + 1)} className={`${TONAL} mt-3`}>
          <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">refresh</span>
          Try again
        </button>
      </Placeholder>
    );
  }
  if (text === null) {
    return <div role="status" className="h-full animate-pulse bg-surface-variant/60"><span className="sr-only">Loading document</span></div>;
  }
  return (
    <div className="h-full overflow-y-auto px-6 md:px-10 py-6">
      {markdown
        ? <div className="max-w-[72ch] mx-auto"><MarkdownViewer content={text} variant="prose" allowImages={false} /></div>
        : <pre className="font-mono text-xs leading-relaxed text-text-primary whitespace-pre-wrap break-words">{text}</pre>}
      {truncated && (
        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <p className="text-xs text-text-secondary">
            The first {formatBytes(TEXT_RENDER_LIMIT)} of {formatBytes(artifact.size ?? text.length)}.
          </p>
          <DownloadLink spaceId={spaceId} artifact={artifact} label={`Download all of ${artifact.name}`} />
        </div>
      )}
    </div>
  );
}

function HtmlArtifact({ spaceId, artifact }: ArtifactViewerProps) {
  const [loaded, setLoaded] = useState(false);
  const [stalled, setStalled] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    setLoaded(false);
    setStalled(false);
    const timer = setTimeout(() => setStalled(true), FRAME_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [artifact.id, spaceId]);

  if (stalled && !loaded) {
    return (
      <Placeholder icon="error" role="alert">
        <p>This document is taking too long to open.</p>
        <DownloadLink spaceId={spaceId} artifact={artifact} label={`Download ${artifact.name}`} />
      </Placeholder>
    );
  }

  return (
    <div className="relative h-full bg-surface">
      {!loaded && <div role="status" className="absolute inset-0 animate-pulse bg-surface-variant/60"><span className="sr-only">Loading document</span></div>}
      <iframe
        ref={frame}
        key={artifact.id}
        // Scripts may run, but without Prism's origin: no cookies, no API, no top window.
        // Out of the tab order on purpose — the bar offers reading it as a deliberate step.
        sandbox="allow-scripts"
        tabIndex={-1}
        referrerPolicy="no-referrer"
        src={artifactContentUrl(spaceId, artifact.id)}
        title={artifact.name}
        data-testid="artifact-frame"
        onLoad={() => setLoaded(true)}
        className={`block w-full h-full border-0 bg-white transition-opacity duration-base ease-default ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}

export function ArtifactViewer({ spaceId, artifact }: ArtifactViewerProps) {
  const view = viewOf(artifact.name);
  if (view === 'html') return <HtmlArtifact spaceId={spaceId} artifact={artifact} />;
  if (view === 'markdown' || view === 'text') return <TextArtifact spaceId={spaceId} artifact={artifact} markdown={view === 'markdown'} />;
  if (view === 'image') {
    return (
      <div className="h-full overflow-auto flex items-center justify-center p-6">
        <img src={artifactContentUrl(spaceId, artifact.id)} alt={artifact.name} referrerPolicy="no-referrer" className="max-w-full max-h-full object-contain rounded-lg" />
      </div>
    );
  }
  return (
    <Placeholder icon="picture_as_pdf">
      <p>Prism does not open this kind of document here.</p>
      <div className="mt-3"><DownloadLink spaceId={spaceId} artifact={artifact} label={`Download ${artifact.name}`} /></div>
    </Placeholder>
  );
}
