/**
 * A space with a design document, the issues that came from it and a report one of them made:
 * what the library, the page of an artifact and the detail of an issue are tested with.
 */

import type { ArtifactCard, ArtifactDetail, ArtifactListItem, Status, Task } from '../../src/types';

/** What a route that answers 304 gives when what it has is new. */
export const fresh = <T>(data: T, etag: string | null = null): { data: T; etag: string | null } => ({ data, etag });

export const STATUSES: Status[] = [
  { id: 'todo', name: 'To do', category: 'todo' },
  { id: 'in-progress', name: 'In progress', category: 'in-progress' },
  { id: 'in-review', name: 'In review', category: 'in-progress' },
  { id: 'done', name: 'Done', category: 'done' },
];

export const SPACE = { id: 'space-1', name: 'Artifacts demo', key: 'ART', statuses: STATUSES, createdAt: '', updatedAt: '' };

const base = { spaceId: 'space-1', sha256: 'x', createdAt: '2026-12-21T10:00:00.000Z', version: 1, replacedBy: null };

/** The versions of a document that has only one. */
const only = ({ id, name, version, createdBy, createdAt, producer }: ArtifactListItem) => ({ versions: [{ id, name, version, createdBy, createdAt, producer }] });

export const PLAN: ArtifactListItem = {
  ...base, id: 'art-plan', documentId: 'art-plan', name: 'Prism · Artifacts por tarea.html', mime: 'text/html', size: 77 * 1024, view: 'html',
  createdBy: 'Iris', resultOf: null,
  cards: {
    done: 1, total: 4,
    statuses: [
      { statusId: 'done', category: 'done', n: 1 }, { statusId: 'in-progress', category: 'in-progress', n: 1 },
      { statusId: 'in-review', category: 'in-progress', n: 1 }, { statusId: 'todo', category: 'todo', n: 1 },
    ],
  },
  producer: null, canDelete: true,
};

export const REPORT: ArtifactListItem = {
  ...base, id: 'art-report', documentId: 'art-report', name: 'informe.md', mime: 'text/markdown', size: 1229, view: 'markdown',
  createdBy: 'Fable', resultOf: 'task-1',
  cards: { done: 0, total: 0, statuses: [] },
  producer: { id: 'task-1', key: 'ART-1', title: 'Base: artifacts del espacio', category: 'done', statusId: 'done' },
  canDelete: true,
};

export const WIREFRAME: ArtifactListItem = {
  ...base, id: 'art-wire', documentId: 'art-wire', name: 'board-wireframe.png', mime: 'image/png', size: 86 * 1024, view: 'image',
  createdBy: 'Oscar', resultOf: null, cards: { done: 0, total: 0, statuses: [] }, producer: null, canDelete: true,
};

export const CARDS: ArtifactCard[] = [
  { id: 'task-1', key: 'ART-1', title: 'Base: artifacts del espacio', category: 'done', statusId: 'done', assigned: 'Fable', results: [{ id: 'art-report', name: 'informe.md' }] },
  { id: 'task-2', key: 'ART-2', title: 'MCP y contrato', category: 'in-progress', statusId: 'in-progress', assigned: 'Iris', results: [] },
  { id: 'task-3', key: 'ART-3', title: 'Los bots suben lo que publican', category: 'in-progress', statusId: 'in-review', assigned: null, results: [] },
  { id: 'task-4', key: 'ART-4', title: 'Servir los bytes', category: 'todo', statusId: 'todo', assigned: null, results: [] },
];

const { cards: _planCards, producer: _planProducer, ...planMeta } = PLAN;
const { cards: _reportCards, producer: _reportProducer, ...reportMeta } = REPORT;
const { cards: _wireCards, producer: _wireProducer, ...wireMeta } = WIREFRAME;

export const PLAN_DETAIL: ArtifactDetail = { ...planMeta, ...only(PLAN), cards: { tasks: CARDS, done: 1, total: 4 }, producer: null };

export const REPORT_DETAIL: ArtifactDetail = {
  ...reportMeta, ...only(REPORT),
  cards: { tasks: [], done: 0, total: 0 },
  producer: { ...CARDS[0], source: { id: PLAN.id, name: PLAN.name, mime: PLAN.mime, size: PLAN.size, done: 1, total: 4 } },
};

export const WIREFRAME_DETAIL: ArtifactDetail = { ...wireMeta, ...only(WIREFRAME), cards: { tasks: [], done: 0, total: 0 }, producer: null };

/** The plan, corrected: its second version, and the first as it reads since. */
export const PLAN_V2: ArtifactListItem = { ...PLAN, id: 'art-plan-2', version: 2, size: 80 * 1024, createdBy: 'Hefesto' };
const planVersions = [...only(PLAN_V2).versions, ...only(PLAN).versions];
export const PLAN_V2_DETAIL: ArtifactDetail = { ...PLAN_DETAIL, id: PLAN_V2.id, version: 2, size: PLAN_V2.size, createdBy: PLAN_V2.createdBy, versions: planVersions };
export const PLAN_V1_DETAIL: ArtifactDetail = {
  ...PLAN_DETAIL, versions: planVersions,
  replacedBy: { ...planVersions[0], mime: PLAN_V2.mime, size: PLAN_V2.size },
};

export const DETAILS: Record<string, ArtifactDetail> = {
  [PLAN.id]: PLAN_DETAIL, [REPORT.id]: REPORT_DETAIL, [WIREFRAME.id]: WIREFRAME_DETAIL,
};

/** ART-1: came from the plan, made the report. */
export const ISSUE: Task = {
  id: 'task-1', key: 'ART-1', statusId: 'done', category: 'done', title: 'Base: artifacts del espacio', type: 'feature',
  sourceArtifactId: PLAN.id, source: { id: PLAN.id, name: PLAN.name, mime: PLAN.mime, size: PLAN.size }, resultCount: 1,
  createdAt: '2026-12-21T10:00:00.000Z', updatedAt: '2026-12-21T10:00:00.000Z',
};
