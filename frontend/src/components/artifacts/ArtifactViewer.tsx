/**
 * Shows an artifact where it is, without letting it act as Prism.
 *
 * HTML goes in a frame sandboxed without Prism's origin, with a policy that cuts it off from the
 * network too: its scripts run, but reach nothing. Prism reads it and hands it to the frame: the
 * server cannot serve it to be shown, because over plain http a browser does not say whether it
 * asks for a frame or for a page of its own. Markdown and text go through Prism's own renderer,
 * images in an <img>, videos in a <video>, and the rest (PDF) as a download.
 */

import React, { memo, useCallback, useEffect, useState } from 'react';
import { artifactContentUrl, getArtifactHtml, getArtifactText, hasArtifactContent, TEXT_RENDER_LIMIT } from '@/api/client';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { formatBytes, viewOf } from '@/utils/artifacts';
import { isolatedDocument } from '@/utils/isolatedDocument';
import type { ArtifactRef } from '@/types';

interface ArtifactViewerProps {
  spaceId: string;
  artifact: ArtifactRef;
}

const TONAL = 'inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-medium bg-primary/[0.12] text-primary hover:bg-primary/[0.20] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary press';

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
    <a href={artifactContentUrl(spaceId, artifact.id)} download={artifact.name} className={TONAL}>
      <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">download</span>
      {label}
    </a>
  );
}

/** Reads what an artifact holds; `retry` starts over after a failure. */
function useArtifactContent<T>(read: (spaceId: string, id: string, signal: AbortSignal) => Promise<T>, spaceId: string, id: string) {
  const [content, setContent] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setContent(null);
    setFailed(false);
    read(spaceId, id, controller.signal)
      .then(setContent)
      .catch((err: unknown) => { if ((err as Error).name !== 'AbortError') setFailed(true); });
    return () => controller.abort();
  }, [read, spaceId, id, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { content, failed, retry };
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <Placeholder icon="error" role="alert">
      <p>This document could not be loaded.</p>
      <button type="button" onClick={onRetry} className={`${TONAL} mt-3`}>
        <span className="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">refresh</span>
        Try again
      </button>
    </Placeholder>
  );
}

function Loading() {
  return <div role="status" className="h-full animate-pulse bg-surface-variant/60"><span className="sr-only">Loading document</span></div>;
}

function TextArtifact({ spaceId, artifact, markdown }: ArtifactViewerProps & { markdown: boolean }) {
  const { content, failed, retry } = useArtifactContent(getArtifactText, spaceId, artifact.id);

  if (failed) return <LoadFailed onRetry={retry} />;
  if (content === null) return <Loading />;
  const { text, truncated } = content;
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
  const { content: html, failed, retry } = useArtifactContent(getArtifactHtml, spaceId, artifact.id);
  const [painted, setPainted] = useState(false);

  if (failed) return <LoadFailed onRetry={retry} />;
  return (
    <div className="relative h-full bg-surface">
      {!painted && <div className="absolute inset-0"><Loading /></div>}
      {html !== null && (
        <iframe
          // Scripts may run, but without Prism's origin: no cookies, no API, no top window.
          // Out of the tab order on purpose — the bar offers reading it as a deliberate step.
          sandbox="allow-scripts"
          tabIndex={-1}
          referrerPolicy="no-referrer"
          srcDoc={isolatedDocument(html)}
          title={artifact.name}
          data-testid="artifact-frame"
          onLoad={() => setPainted(true)}
          className={`block w-full h-full border-0 bg-white transition-opacity duration-base ease-default ${painted ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </div>
  );
}

/**
 * A video with the browser's own controls, stopped at its first frame and in its place until
 * someone says otherwise. Which ones it can play depends on the browser: the others, and those it
 * would only play the sound of, are a download.
 */
function VideoArtifact({ spaceId, artifact }: ArtifactViewerProps) {
  const [problem, setProblem] = useState<'unplayable' | 'failed' | null>(null);

  const onError = async (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const cut = e.currentTarget.error?.code === MediaError.MEDIA_ERR_NETWORK;
    // A browser says the same of what it cannot play and of what never came: the server knows.
    setProblem(!cut && await hasArtifactContent(spaceId, artifact.id) ? 'unplayable' : 'failed');
  };

  if (problem === 'failed') return <LoadFailed onRetry={() => setProblem(null)} />;
  if (problem === 'unplayable') {
    return (
      <Placeholder icon="videocam_off" role="alert">
        <p>This browser cannot play this video. Download it to watch it in another app.</p>
        <div className="mt-3"><DownloadLink spaceId={spaceId} artifact={artifact} label={`Download ${artifact.name}`} /></div>
      </Placeholder>
    );
  }
  return (
    <div className="h-full flex items-center justify-center sm:p-6">
      <video
        // Safari on a phone shows no frame of a video until it plays, unless it is asked for one.
        src={`${artifactContentUrl(spaceId, artifact.id)}#t=0.001`}
        controls
        playsInline
        preload="metadata"
        aria-label={artifact.name}
        data-testid="artifact-video"
        onLoadedMetadata={(e) => { if (e.currentTarget.videoWidth === 0) setProblem('unplayable'); }}
        onError={(e) => { void onError(e); }}
        className="max-w-full max-h-full sm:rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
      />
    </div>
  );
}

/**
 * An artifact never changes. What its page learns while it is open, of its issues or of a new
 * version, must not draw the document again under whoever reads it.
 */
const sameDocument = (before: ArtifactViewerProps, now: ArtifactViewerProps) =>
  before.spaceId === now.spaceId && before.artifact.id === now.artifact.id;

export const ArtifactViewer = memo(function ArtifactViewer({ spaceId, artifact }: ArtifactViewerProps) {
  const view = viewOf(artifact.name);
  if (view === 'html') return <HtmlArtifact key={artifact.id} spaceId={spaceId} artifact={artifact} />;
  if (view === 'markdown' || view === 'text') return <TextArtifact spaceId={spaceId} artifact={artifact} markdown={view === 'markdown'} />;
  if (view === 'image') {
    return (
      <div className="h-full overflow-auto flex items-center justify-center p-6">
        <img src={artifactContentUrl(spaceId, artifact.id)} alt={artifact.name} referrerPolicy="no-referrer" className="max-w-full max-h-full object-contain rounded-lg" />
      </div>
    );
  }
  if (view === 'video') return <VideoArtifact key={artifact.id} spaceId={spaceId} artifact={artifact} />;
  return (
    <Placeholder icon="picture_as_pdf">
      <p>Prism does not open this kind of document here.</p>
      <div className="mt-3"><DownloadLink spaceId={spaceId} artifact={artifact} label={`Download ${artifact.name}`} /></div>
    </Placeholder>
  );
}, sameDocument);
