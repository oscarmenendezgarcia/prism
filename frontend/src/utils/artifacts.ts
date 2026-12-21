/**
 * What the board needs to know of an artifact from its name: how to show it, and its icon.
 * The server decides the same from the same list (src/services/artifacts.js).
 */

import type { ArtifactView } from '@/types';

const VIEWS: Record<string, ArtifactView> = {
  html: 'html', htm: 'html',
  md: 'markdown', markdown: 'markdown',
  txt: 'text', json: 'text', csv: 'text',
  svg: 'image', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image',
  pdf: 'download',
};

/** For the file picker. */
export const ARTIFACT_ACCEPT = Object.keys(VIEWS).map((ext) => `.${ext}`).join(',');

export function viewOf(name: string): ArtifactView | null {
  const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase();
  return (ext && VIEWS[ext]) || null;
}

export function artifactIcon(name: string): string {
  switch (viewOf(name)) {
    case 'html': return 'web';
    case 'markdown': return 'article';
    case 'image': return 'image';
    case 'download': return 'picture_as_pdf';
    default: return 'description';
  }
}

export function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 102.4) / 10} KB`;
  return `${Math.round(size / (1024 * 102.4)) / 10} MB`;
}
