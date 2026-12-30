/**
 * What the board needs to know of an artifact from its name: how to show it, and its icon.
 * The server decides the same from the same list (src/services/artifacts.js).
 */

import type { ArtifactCard, ArtifactStatusCount, ArtifactView, ArtifactWave, Status, StatusCategory, Task, VideoPicture } from '@/types';
import { clock } from '@/utils/clock';
import { formatRelativeTime } from '@/utils/formatRelativeTime';

const VIEWS: Record<string, ArtifactView> = {
  html: 'html', htm: 'html',
  md: 'markdown', markdown: 'markdown',
  txt: 'text', json: 'text', csv: 'text', vtt: 'text',
  svg: 'image', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image',
  pdf: 'download',
  mp4: 'video', mov: 'video', webm: 'video',
  mp3: 'audio', m4a: 'audio', wav: 'audio',
};

/** For the file picker. */
export const ARTIFACT_ACCEPT = Object.keys(VIEWS).map((ext) => `.${ext}`).join(',');

export function viewOf(name: string): ArtifactView | null {
  const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase();
  return (ext && VIEWS[ext]) || null;
}

const MB = 1024 * 1024;

/** Why a file is too large for its kind, or null when it is not. */
export function tooLarge(file: { name: string; size: number }): string | null {
  const view = viewOf(file.name);
  const [what, most] = view === 'video' ? ['A video', 200] : view === 'audio' ? ['An audio', 200] : ['An artifact', 5];
  return file.size > most * MB ? `${file.name} is ${formatBytes(file.size)}. ${what} can be ${most} MB at most.` : null;
}

/**
 * A name to show where room is short: without the extension of a kind Prism knows, which the icon
 * and the kind beside it already say. «Prism · Artifacts por tarea.html» → «Prism · Artifacts por tarea».
 */
export function artifactDisplayName(name: string): string {
  const match = /^(.+)\.([A-Za-z0-9]+)$/.exec(name);
  return match && Object.hasOwn(VIEWS, match[2].toLowerCase()) && match[1].trim() ? match[1] : name;
}

/** The subtitles of a video among what its issue made: the .vtt with its name, as launch.vtt is of launch.mp4. */
export function subtitlesOf<T extends { name: string }>(video: string, results: T[]): T | undefined {
  const wanted = `${artifactDisplayName(video)}.vtt`.toLowerCase();
  return results.find(({ name }) => name.toLowerCase() === wanted);
}

export function artifactIcon(name: string): string {
  switch (viewOf(name)) {
    case 'html': return 'web';
    case 'markdown': return 'article';
    case 'image': return 'image';
    case 'video': return 'movie';
    case 'audio': return 'graphic_eq';
    case 'download': return 'picture_as_pdf';
    default: return 'description';
  }
}

export function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < MB) return `${Math.round(size / 102.4) / 10} KB`;
  return `${Math.round(size / (1024 * 102.4)) / 10} MB`;
}

const TYPE_LABELS: Record<string, string> = {
  html: 'HTML', htm: 'HTML', md: 'Markdown', markdown: 'Markdown', txt: 'Text', json: 'JSON', csv: 'CSV', vtt: 'Subtitles',
  svg: 'SVG', png: 'PNG', jpg: 'JPEG', jpeg: 'JPEG', gif: 'GIF', webp: 'WebP', pdf: 'PDF',
  mp4: 'MP4 video', mov: 'MOV video', webm: 'WebM video',
  mp3: 'MP3 audio', m4a: 'M4A audio', wav: 'WAV audio',
};

/** What kind of document it is, as a person says it: HTML, Markdown, PDF. */
export function artifactTypeLabel(name: string): string {
  const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase();
  return (ext && TYPE_LABELS[ext]) || 'File';
}

/** «v3 · HTML · 77 KB», «MP4 video · 0:16 · 4 MB»: the version when there are several, and how long and how large when it is known. */
export function artifactKind(artifact: { name: string; size?: number; version?: number; replacedBy?: unknown; picture?: VideoPicture | null; wave?: ArtifactWave | null }): string {
  const seconds = artifact.picture?.seconds ?? artifact.wave?.seconds;
  return [
    ((artifact.version ?? 1) > 1 || artifact.replacedBy != null) && `v${artifact.version ?? 1}`,
    artifactTypeLabel(artifact.name),
    seconds != null && clock(seconds),
    artifact.size != null && formatBytes(artifact.size),
  ].filter(Boolean).join(' · ');
}

/** «HTML · 77 KB · published by Iris, 3d ago», as much of it as is known. */
export function publishedLine(artifact: { name: string; size?: number; version?: number; replacedBy?: unknown; picture?: VideoPicture | null; wave?: ArtifactWave | null; createdBy?: string; createdAt?: string }): string {
  const by = artifact.createdBy ? ` · published by ${artifact.createdBy}${artifact.createdAt ? `, ${formatRelativeTime(artifact.createdAt)}` : ''}` : '';
  return `${artifactKind(artifact)}${by}`;
}

const STATUS_FALLBACK_NAMES: Record<StatusCategory, string> = { todo: 'To do', 'in-progress': 'In progress', done: 'Done' };

/** A status of the space, or what is known of one that is gone: its category. */
export function statusOf(statusId: string, category: StatusCategory, statuses: Status[]): Status {
  return statuses.find((s) => s.id === statusId) ?? { id: statusId, name: STATUS_FALLBACK_NAMES[category], category };
}

/**
 * Where a status goes in the progress of a document: what is done first, then what is under way
 * (the furthest along first), then what is to do.
 */
function progressRank(status: Status, statuses: Status[]): number {
  const position = statuses.findIndex((s) => s.id === status.id);
  if (status.category === 'done') return position;
  if (status.category === 'in-progress') return 1000 - position;
  return 2000 + position;
}

/** The statuses of a document's issues, in the order its progress bar shows them. */
export function inProgressOrder<T extends { statusId: string; category: StatusCategory }>(items: T[], statuses: Status[]): T[] {
  return [...items].sort((a, b) =>
    progressRank(statusOf(a.statusId, a.category, statuses), statuses) - progressRank(statusOf(b.statusId, b.category, statuses), statuses));
}

/**
 * The issues of a document by status, in the order of the column of its page: what is under way,
 * then what is to do, then what is done. Each in the order of the board.
 */
export function groupByStatus<T extends { statusId: string; category: StatusCategory }>(items: T[], statuses: Status[]): Array<{ status: Status; items: T[] }> {
  const groups = new Map<string, { status: Status; items: T[] }>();
  for (const item of items) {
    const status = statusOf(item.statusId, item.category, statuses);
    if (!groups.has(status.id)) groups.set(status.id, { status, items: [] });
    groups.get(status.id)!.items.push(item);
  }
  const order: Record<StatusCategory, number> = { 'in-progress': 0, todo: 1, done: 2 };
  const position = (s: Status) => { const i = statuses.findIndex((x) => x.id === s.id); return i < 0 ? statuses.length : i; };
  return [...groups.values()].sort((a, b) =>
    order[a.status.category] - order[b.status.category] || position(a.status) - position(b.status));
}

/** How many issues are in each status, from the issues themselves. */
export function countByStatus(items: Array<{ statusId: string; category: StatusCategory }>): ArtifactStatusCount[] {
  const counts = new Map<string, ArtifactStatusCount>();
  for (const { statusId, category } of items) {
    const count = counts.get(statusId) ?? { statusId, category, n: 0 };
    count.n += 1;
    counts.set(statusId, count);
  }
  return [...counts.values()];
}

/** An issue of a document, as much of it as its detail needs to open while it is read. */
export function taskOfCard(card: ArtifactCard): Task {
  return { id: card.id, key: card.key ?? undefined, title: card.title, statusId: card.statusId, category: card.category, type: 'chore', createdAt: '', updatedAt: '' };
}
