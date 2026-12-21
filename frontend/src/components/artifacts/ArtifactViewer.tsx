/**
 * Shows an artifact where it is, without letting it act as Prism.
 *
 * HTML goes in a frame sandboxed without Prism's origin, and the server serves it with a CSP
 * that cuts it off from the network too: its scripts run, but reach nothing. Markdown and text
 * go through Prism's own renderer, images in an <img>, and the rest (PDF) as a download.
 */

import React, { useEffect, useState } from 'react';
import { artifactContentUrl, getArtifactText } from '@/api/client';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { viewOf } from '@/utils/artifacts';
import type { ArtifactRef } from '@/types';

interface ArtifactViewerProps {
  spaceId: string;
  artifact: ArtifactRef;
}

function Placeholder({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="material-symbols-outlined text-[32px] leading-none text-text-tertiary" aria-hidden="true">{icon}</span>
      <div className="text-sm text-text-secondary max-w-[40ch]">{children}</div>
    </div>
  );
}

function TextArtifact({ spaceId, artifact, markdown }: ArtifactViewerProps & { markdown: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setText(null);
    setFailed(false);
    getArtifactText(spaceId, artifact.id, controller.signal)
      .then(setText)
      .catch((err: unknown) => { if ((err as Error).name !== 'AbortError') setFailed(true); });
    return () => controller.abort();
  }, [spaceId, artifact.id]);

  if (failed) return <Placeholder icon="error">This document could not be loaded.</Placeholder>;
  if (text === null) return <div className="h-full animate-pulse bg-surface-variant/30" aria-busy="true" aria-label="Loading document" />;
  return (
    <div className="h-full overflow-y-auto px-6 md:px-10 py-6">
      {markdown
        ? <div className="max-w-[72ch] mx-auto"><MarkdownViewer content={text} allowImages={false} /></div>
        : <pre className="font-mono text-xs leading-relaxed text-text-primary whitespace-pre-wrap break-words">{text}</pre>}
    </div>
  );
}

function HtmlArtifact({ spaceId, artifact }: ArtifactViewerProps) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => setLoaded(false), [artifact.id]);
  return (
    <div className="relative h-full bg-white">
      {!loaded && <div className="absolute inset-0 animate-pulse bg-surface-variant/30" aria-hidden="true" />}
      <iframe
        key={artifact.id}
        // Scripts may run, but without Prism's origin: no cookies, no API, no top window.
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        src={artifactContentUrl(spaceId, artifact.id)}
        title={artifact.name}
        data-testid="artifact-frame"
        onLoad={() => setLoaded(true)}
        className={`block w-full h-full border-0 transition-opacity duration-base ease-default ${loaded ? 'opacity-100' : 'opacity-0'}`}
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
      <a
        href={artifactContentUrl(spaceId, artifact.id, { download: true })}
        download={artifact.name}
        className="mt-3 inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-medium bg-primary/[0.12] text-primary hover:bg-primary/[0.20] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-ui duration-fast ease-default"
      >
        <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">download</span>
        Download {artifact.name}
      </a>
    </Placeholder>
  );
}
