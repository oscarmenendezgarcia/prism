/**
 * Typed HTTP client for the Prism REST API.
 * Mirrors the api object from the legacy app.js exactly.
 * ADR-002: all endpoints unchanged, only typed wrappers added.
 */

import { appendFilters } from '@/utils/issueFilters';
import type { Frame } from '@/utils/videoFrame';
import type { TakenWave } from '@/utils/wave';
import type {
  Artifact,
  ArtifactDetail,
  ArtifactFound,
  ArtifactLink,
  ArtifactListItem,
  ArtifactUpload,
  BarAnswer,
  BulkChanges,
  ChangeAction,
  IssueFilters,
  IssuesPage,
  ListSort,
  SavedFilter,
  Space,
  Task,
  BoardResponse,
  BoardTasks,
  CreateTaskPayload,
  UpdateTaskPayload,
  MoveTaskResponse,
  AttachmentContent,
  Comment,
  SearchResponse,
  ValidationResult,
  HistoryEntry,
  Status,
  AuthStatus,
  AccountLink,
  ApiToken,
  AgentTokenPayload,
  AgentLinkStatus,
  AgentReach,
  WorkerHarnessId,
  Invite,
  Role,
  User,
  WaitingIssue,
  PullRequestDetail,
} from '@/types';

const API_BASE = '/api/v1';

/**
 * Typed HTTP error that preserves the HTTP status code and backend error code.
 * Thrown by apiFetch on non-2xx responses so callers can discriminate by code
 * (e.g. 409 MAX_CONCURRENT_REACHED) without string-matching the message.
 */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
  }
}

let onSignedOut: () => void = () => {};
let onForbidden: () => void = () => {};

/** What to do when the server no longer knows who this is, as when a session expires. */
export function setSignedOutHandler(handler: () => void): void {
  onSignedOut = handler;
}

/** What to do when the server refuses for the role, which may have changed. */
export function setForbiddenHandler(handler: () => void): void {
  onForbidden = handler;
}

/**
 * What Prism answered. When it did not (it is stopped, there is no network, or a proxy answered for it
 * with a page of its own), an error that says so, instead of the browser's «Failed to fetch».
 */
async function answerOf(path: string, options: RequestInit, onResponse?: (res: Response) => void): Promise<{ res: Response; data: unknown }> {
  try {
    const res = await fetch(`${API_BASE}${path}`, options);
    onResponse?.(res);
    return { res, data: res.status === 204 || res.status === 304 ? null : await res.json() };
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new Error('Prism could not be reached.', { cause: err });
  }
}

/**
 * Generic fetch wrapper with typed response and error handling.
 * Throws an ApiError with status + code from the response body on HTTP errors.
 * Returns null for 204 No Content and 304 Not Modified responses.
 *
 * @param onResponse - To read what is in the headers, such as an ETag.
 */
export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  onResponse?: (res: Response) => void,
): Promise<T> {
  const defaultHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const { res, data } = await answerOf(path, {
    ...options,
    headers: { ...defaultHeaders, ...(options.headers as Record<string, string> || {}) },
  }, onResponse);

  if (!res.ok && res.status !== 304) throw refusal(res.status, data);

  return data as T;
}

/** The error of an answer that is not a good one, after telling whoever has to know of it. */
function refusal(status: number, data: unknown): ApiError {
  const { error } = (data ?? {}) as { error?: { message?: string; code?: string } & Record<string, unknown> };
  if (error?.code === 'UNAUTHENTICATED') onSignedOut();
  if (error?.code === 'FORBIDDEN') onForbidden();
  return new ApiError(error?.message || `HTTP ${status}`, status, error?.code, error);
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export const getAuthStatus = (): Promise<AuthStatus> =>
  apiFetch<AuthStatus>('/auth/status');

/** Make the first account, the admin. */
export const setUp = (body: { name: string; email: string; password: string; setupCode?: string }): Promise<{ user: User }> =>
  apiFetch<{ user: User }>('/auth/setup', { method: 'POST', body: JSON.stringify(body) });

export const signIn = (email: string, password: string): Promise<{ user: User }> =>
  apiFetch<{ user: User }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });

export const signOut = (): Promise<{ ok: true }> =>
  apiFetch<{ ok: true }>('/auth/logout', { method: 'POST' });

/** What an invitation or reset link is for. */
export const getAccountLink = (token: string): Promise<AccountLink> =>
  apiFetch<AccountLink>(`/auth/links/${encodeURIComponent(token)}`);

export const redeemAccountLink = (token: string, body: { name?: string; password: string }): Promise<{ user: User }> =>
  apiFetch<{ user: User }>(`/auth/links/${encodeURIComponent(token)}`, { method: 'POST', body: JSON.stringify(body) });

export const getUnlinkedAssignees = (): Promise<string[]> => apiFetch<string[]>('/assignees/unlinked');

export const claimAssignee = (userId: string, name: string): Promise<{ moved: number }> =>
  apiFetch<{ moved: number }>(`/users/${encodeURIComponent(userId)}/claim-assignee`, { method: 'POST', body: JSON.stringify({ name }) });

export const getApiTokens = (): Promise<ApiToken[]> => apiFetch<ApiToken[]>('/tokens');

export const createApiToken = (body: { name: string; access: ApiToken['access']; days: number | null }): Promise<ApiToken & { secret: string }> =>
  apiFetch<ApiToken & { secret: string }>('/tokens', { method: 'POST', body: JSON.stringify(body) });

/** A token for an agent of a harness, which acts as whoever makes it. The secret is shown once. */
export const createAgentToken = (body: AgentTokenPayload): Promise<ApiToken & { secret: string }> =>
  apiFetch<ApiToken & { secret: string }>('/tokens', { method: 'POST', body: JSON.stringify({ kind: 'agent', ...body }) });

/** The harnesses an agent can work from, and what the board calls them; whether this server runs agents itself. */
export const getWorkerHarnesses = (): Promise<{ harnesses: Array<{ id: WorkerHarnessId; label: string }>; executor: boolean }> =>
  apiFetch<{ harnesses: Array<{ id: WorkerHarnessId; label: string }>; executor: boolean }>('/worker-harnesses');

/** Free an issue an agent holds («Liberar»): it goes back to To do. */
export const releaseClaim = (spaceId: string, taskId: string, reason?: string): Promise<Task> =>
  apiFetch<Task>(`/spaces/${spaceId}/tasks/${taskId}/claim`, { method: 'DELETE', body: JSON.stringify(reason ? { reason } : {}) });

/** Ask someone to review an issue no agent holds. It goes to review. */
export const askReview = (spaceId: string, taskId: string, reviewer: string): Promise<Task> =>
  apiFetch<Task>(`/spaces/${spaceId}/tasks/${taskId}/submit`, { method: 'POST', body: JSON.stringify({ reviewer }) });

/** What someone answers: a review, approved or not and why, or a question, with which one it is. */
export interface WaitAnswer { approved?: boolean; text?: string; questionId?: string }

/** Answer what an issue waits for: its review, approved or not, or a question, with a text, and which one. It arrives though Prism is closed meanwhile. */
export const answerWait = (spaceId: string, taskId: string, answer: WaitAnswer): Promise<Task> =>
  apiFetch<Task>(`/spaces/${spaceId}/tasks/${taskId}/answer`, { method: 'POST', keepalive: true, body: JSON.stringify(answer) });

/** All that waits for whoever is signed in, the longest wait first. */
export const getWaiting = (): Promise<{ total: number; waiting: WaitingIssue[] }> => apiFetch('/waiting');

/** What a browser subscribes with, to be told what waits for whoever is signed in. */
export const getPushKey = (): Promise<{ key: string }> => apiFetch('/push');

/** The phone of this session, as its browser gives it. */
export const setPhone = (phone: PushSubscriptionJSON): Promise<{ on: true }> =>
  apiFetch('/push', { method: 'PUT', body: JSON.stringify(phone) });

export const deleteApiToken = (id: string): Promise<{ deleted: true; id: string }> =>
  apiFetch<{ deleted: true; id: string }>(`/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Another name for an agent of whoever is signed in. */
export const renameAgent = (id: string, label: string): Promise<ApiToken> =>
  apiFetch<ApiToken>(`/tokens/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ label }) });

/** A link that connects an agent, for one use. Its code is given this once. */
export const createAgentLink = (reach: AgentReach): Promise<{ id: string; code: string; expiresAt: string }> =>
  apiFetch('/agent-links', { method: 'POST', body: JSON.stringify(reach) });

/** What a link not used yet will give. The line already copied stays good. */
export const changeAgentLink = (id: string, reach: AgentReach): Promise<unknown> =>
  apiFetch(`/agent-links/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(reach) });

/** Ends a link, with every key it gave. */
export const deleteAgentLink = (id: string): Promise<unknown> => apiFetch(`/agent-links/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const getAgentLink = (id: string): Promise<AgentLinkStatus> => apiFetch<AgentLinkStatus>(`/agent-links/${encodeURIComponent(id)}`);

export const getUsers = (): Promise<User[]> => apiFetch<User[]>('/users');

export const updateUser = (id: string, patch: { role?: Role; active?: boolean }): Promise<User> =>
  apiFetch<User>(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const getInvites = (): Promise<Invite[]> => apiFetch<Invite[]>('/invites');

export const createInvite = (email: string, role: Role): Promise<Invite & { path: string }> =>
  apiFetch<Invite & { path: string }>('/invites', { method: 'POST', body: JSON.stringify({ email, role }) });

export const deleteInvite = (id: string): Promise<{ deleted: true; id: string }> =>
  apiFetch<{ deleted: true; id: string }>(`/invites/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const createResetLink = (userId: string): Promise<{ expiresAt: string; path: string }> =>
  apiFetch<{ expiresAt: string; path: string }>(`/users/${encodeURIComponent(userId)}/reset-link`, { method: 'POST' });

// ---------------------------------------------------------------------------
// Space management
// ---------------------------------------------------------------------------

/** List all spaces. */
export const getSpaces = (): Promise<Space[]> =>
  apiFetch<Space[]>('/spaces');

/** Create a new space. */
export const createSpace = (name: string, workingDirectory?: string, key?: string): Promise<Space> =>
  apiFetch<Space>('/spaces', {
    method: 'POST',
    body: JSON.stringify({
      name,
      ...(workingDirectory ? { workingDirectory } : {}),
      ...(key ? { key } : {}),
    }),
  });

/** Update a space's name and working directory. */
export const renameSpace = (id: string, name: string, workingDirectory?: string, key?: string): Promise<Space> =>
  apiFetch<Space>(`/spaces/${id}`, {
    method: 'PUT',
    body: JSON.stringify({
      name,
      ...(workingDirectory !== undefined ? { workingDirectory } : {}),
      ...(key ? { key } : {}),
    }),
  });

/** Delete a space and all its tasks. */
export const deleteSpace = (id: string): Promise<{ deleted: true; id: string }> =>
  apiFetch<{ deleted: true; id: string }>(`/spaces/${id}`, {
    method: 'DELETE',
  });

/**
 * Partial update for a space. Accepts any subset of space fields.
 * used for pin/unpin/reorder operations where only pinned/pinnedRank change.
 */
export const updateSpace = (
  id: string,
  patch: { name?: string; pinned?: boolean; pinnedRank?: number | null },
): Promise<Space> =>
  apiFetch<Space>(`/spaces/${id}`, {
    method: 'PUT',
    body:   JSON.stringify(patch),
  });

// ---------------------------------------------------------------------------
// Task operations (space-scoped)
// ---------------------------------------------------------------------------

/** Fetch all tasks in a space grouped by status. */
export const getTasks = async (spaceId: string): Promise<BoardTasks> => {
  const data = await apiFetch<Record<string, unknown>>(`/spaces/${spaceId}/tasks`);
  // The response also has total and nextCursor, next to the statuses.
  return Object.fromEntries(Object.entries(data).filter(([, value]) => Array.isArray(value))) as BoardTasks;
};

/** What came back from a route that answers 304, or null if it was what the caller already had. */
export type Fresh<T> = { data: T; etag: string | null } | null;

async function getIfChanged<T>(path: string, etag: string | null | undefined): Promise<Fresh<T>> {
  let received: string | null = null;
  const data = await apiFetch<T | null>(
    path,
    etag ? { headers: { 'If-None-Match': etag } } : {},
    (res) => { received = res.headers?.get('ETag') ?? null; },
  );
  return data === null ? null : { data, etag: received };
}

/**
 * What the board shows of a space: the first cards of each column, or the last of a done one.
 *
 * @param query.limits How many cards of a status, where it is not the default.
 * @param query.filters Only what matches.
 * @param query.include Cards to bring even past the limit of their column.
 * @param query.etag   The version the caller has: if it is still current, the answer is null.
 */
export const getBoard = (
  spaceId: string,
  { limits = {}, filters = {}, include = [], etag }: { limits?: Record<string, number>; filters?: IssueFilters; include?: string[]; etag?: string | null } = {},
): Promise<Fresh<BoardResponse>> => {
  const params = new URLSearchParams();
  const overrides = Object.entries(limits).map(([statusId, n]) => `${statusId}:${n}`).join(',');
  if (overrides) params.set('limits', overrides);
  appendFilters(params, filters);
  if (include.length > 0) params.set('include', include.join(','));
  const query = params.size > 0 ? `?${params}` : '';
  return getIfChanged<BoardResponse>(`/spaces/${spaceId}/board${query}`, etag);
};

/** How many cards each status of a space has, without bringing any of them. */
export const getColumnTotals = async (spaceId: string): Promise<Record<string, number>> =>
  (await apiFetch<{ totals: Record<string, number> }>(`/spaces/${spaceId}/board?totals=1`)).totals;

/** An issue in full, for the detail panel: cards only have the beginning of a description. */
export const getTaskForPanel = (spaceId: string, taskId: string, etag?: string | null): Promise<Fresh<Task>> =>
  getIfChanged<Task>(`/spaces/${spaceId}/tasks/${taskId}?view=panel`, etag);

/** The pull request of an issue as GitHub has it. Null if it is still what `etag` says. */
export const getPullRequest = (spaceId: string, taskId: string, etag?: string | null): Promise<Fresh<PullRequestDetail>> =>
  getIfChanged<PullRequestDetail>(`/spaces/${spaceId}/tasks/${taskId}/pull-request`, etag);

/** A page of the issues that match, in this order. Null if it is still what `etag` says. */
export const getIssues = (
  spaceId: string,
  { filters = {}, sort, offset, limit, etag }: { filters?: IssueFilters; sort: ListSort; offset: number; limit: number; etag?: string | null },
): Promise<Fresh<IssuesPage>> => {
  const params = new URLSearchParams({ sort: sort.field, dir: sort.dir, offset: String(offset), limit: String(limit) });
  appendFilters(params, filters);
  return getIfChanged<IssuesPage>(`/spaces/${spaceId}/issues?${params}`, etag);
};

/** The ids of the first issues that match, up to what can be changed at once. */
export const getIssueIds = (spaceId: string, { filters = {}, sort }: { filters?: IssueFilters; sort: ListSort }): Promise<{ ids: string[]; total: number }> => {
  const params = new URLSearchParams({ fields: 'id', sort: sort.field, dir: sort.dir });
  appendFilters(params, filters);
  return apiFetch(`/spaces/${spaceId}/issues?${params}`);
};

/** The labels in use in a space. */
export const getLabels = async (spaceId: string): Promise<string[]> =>
  (await apiFetch<{ labels: string[] }>(`/spaces/${spaceId}/issues/labels`)).labels;

/** Who has issues in a space: assignees as written in them, and the harnesses of agents that work or worked on one. */
export const getIssuePeople = (spaceId: string): Promise<{ assignees: string[]; harnesses: WorkerHarnessId[] }> =>
  apiFetch(`/spaces/${spaceId}/issues/people`);

export const getSavedFilters = async (spaceId: string): Promise<SavedFilter[]> =>
  (await apiFetch<{ filters: SavedFilter[] }>(`/spaces/${spaceId}/filters`)).filters;

export const createSavedFilter = (spaceId: string, fields: { name: string; shared: boolean; filters: IssueFilters }): Promise<SavedFilter> =>
  apiFetch(`/spaces/${spaceId}/filters`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  });

export const updateSavedFilter = (spaceId: string, id: string, fields: { name?: string; shared?: boolean }): Promise<SavedFilter> =>
  apiFetch(`/spaces/${spaceId}/filters/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  });

export const deleteSavedFilter = (spaceId: string, id: string): Promise<{ deleted: true; id: string }> =>
  apiFetch(`/spaces/${spaceId}/filters/${id}`, { method: 'DELETE' });

/** Change several issues: all of them or none. */
export const updateIssues = (spaceId: string, ids: string[], changes: BulkChanges): Promise<{ updated: number }> =>
  apiFetch(`/spaces/${spaceId}/tasks/bulk`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, changes }),
  });

/** The issues under one, without their descriptions, and how many there are and are done. */
export const getChildren = (spaceId: string, parentId: string, limit: number): Promise<{ tasks: Task[]; done: number; total: number }> =>
  apiFetch(`/spaces/${spaceId}/tasks?parent=${encodeURIComponent(parentId)}&limit=${limit}`);

/** Issues by id, wherever they are. Those that do not exist are left out. */
export const getTasksByIds = (spaceId: string, ids: string[]): Promise<{ tasks: Task[]; total: number }> =>
  apiFetch(`/spaces/${spaceId}/tasks?ids=${ids.map(encodeURIComponent).join(',')}`);

/** Find an issue by its key, in any space. */
export const getIssue = (key: string): Promise<Task & { spaceId: string }> =>
  apiFetch<Task & { spaceId: string }>(`/issues/${encodeURIComponent(key)}`);

/** What has changed in an issue, newest first. */
export const getTaskHistory = (spaceId: string, taskId: string): Promise<{ history: HistoryEntry[] }> =>
  apiFetch<{ history: HistoryEntry[] }>(`/spaces/${spaceId}/tasks/${taskId}/history`);

/**
 * Replace a space's statuses. A status without id is new. Issues in a removed status go
 * where `moves` says.
 */
export const updateSpaceStatuses = (
  spaceId: string,
  statuses: Array<Omit<Status, 'id'> & { id?: string }>,
  moves: Record<string, string>,
): Promise<Space> =>
  apiFetch<Space>(`/spaces/${spaceId}/statuses`, {
    method: 'PUT',
    body: JSON.stringify({ statuses, moves }),
  });

/** Create a new task in the todo column of a space. */
export const createTask = (spaceId: string, payload: CreateTaskPayload): Promise<Task> =>
  apiFetch<Task>(`/spaces/${spaceId}/tasks`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

/** Move a task to a different column within a space. */
export const moveTask = (spaceId: string, id: string, to: string): Promise<MoveTaskResponse> =>
  apiFetch<MoveTaskResponse>(`/spaces/${spaceId}/tasks/${id}/move`, {
    method: 'PUT',
    body: JSON.stringify({ to }),
  });


/** Update the positional rank of a task within its column. */
export const reorderTask = (
  spaceId: string,
  taskId: string,
  rank: number,
): Promise<Task> =>
  apiFetch<Task>(`/spaces/${spaceId}/tasks/${taskId}/rank`, {
    method: 'PATCH',
    body: JSON.stringify({ rank }),
  });

/**
 * Place a card next to another and spread out its whole column, which only the server sees.
 * In one transaction: for when there is no room left between two ranks.
 */
export const rebalanceColumn = (
  spaceId: string,
  rebalance: { id: string; overId: string | null; insertBefore: boolean },
): Promise<{ task: Task; count: number }> =>
  apiFetch<{ task: Task; count: number }>(`/spaces/${spaceId}/tasks/rank`, {
    method: 'PATCH',
    body: JSON.stringify({ rebalance }),
  });

/** Delete a task from a space. */
export const deleteTask = (spaceId: string, id: string): Promise<{ deleted: true; id: string }> =>
  apiFetch<{ deleted: true; id: string }>(`/spaces/${spaceId}/tasks/${id}`, {
    method: 'DELETE',
  });

/**
 * Update editable task fields via PUT /spaces/:spaceId/tasks/:taskId.
 * Only the keys present in `patch` are applied by the server.
 * ADR-1 (task-detail-edit): reuses existing partial-update PUT endpoint.
 *
 * @param spaceId - The space ID containing the task.
 * @param taskId  - The task ID to update.
 * @param patch   - Partial task payload — at least one field required.
 * @returns The full updated Task object.
 */
export const updateTask = (
  spaceId: string,
  taskId: string,
  patch: UpdateTaskPayload,
): Promise<Task> =>
  apiFetch<Task>(`/spaces/${spaceId}/tasks/${taskId}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });

/**
 * Fetch the content of a single attachment.
 * @param spaceId - The space ID.
 * @param taskId - The task ID.
 * @param index - Zero-based attachment index.
 */
export const getAttachmentContent = (
  spaceId: string,
  taskId: string,
  index: number
): Promise<AttachmentContent> =>
  apiFetch<AttachmentContent>(`/spaces/${spaceId}/tasks/${taskId}/attachments/${index}`);

// ---------------------------------------------------------------------------
// Task comments (ADR-1: task-comments)
// ---------------------------------------------------------------------------

/** Payload for POST /spaces/:spaceId/tasks/:taskId/comments */
export interface CreateCommentPayload {
  author: string;
  text: string;
  type: 'note' | 'question' | 'answer';
  parentId?: string;
}

/**
 * Create a new comment on a task.
 * POST /api/v1/spaces/:spaceId/tasks/:taskId/comments
 */
export const createComment = (
  spaceId: string,
  taskId: string,
  payload: CreateCommentPayload,
): Promise<Comment> =>
  apiFetch<Comment>(`/spaces/${spaceId}/tasks/${taskId}/comments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

// ---------------------------------------------------------------------------
// Global task search API (ADR-1: global-search)
// ---------------------------------------------------------------------------

/**
 * Search for tasks by title or description across all project spaces.
 * Finds the ones with every word of the query, best match first.
 *
 * GET /api/v1/tasks/search?q=<text>&limit=<n>
 *
 * @param q      - Search query (1–200 chars).
 * @param limit  - Maximum results (1–50, default 20).
 * @param signal - AbortSignal to cancel an in-flight request.
 * @returns Parsed SearchResponse with ranked results across all spaces.
 */
export function searchTasks(q: string, limit = 20, signal?: AbortSignal): Promise<SearchResponse> {
  const qs = new URLSearchParams({ q, limit: String(limit) });
  return apiFetch<SearchResponse>(`/tasks/search?${qs.toString()}`, { signal });
}

/** The documents of every space with all the words, as the library of one finds them: those with them in their name first. */
export function searchArtifacts(q: string, limit: number, signal?: AbortSignal): Promise<{ results: ArtifactFound[] }> {
  const qs = new URLSearchParams({ q, limit: String(limit) });
  return apiFetch<{ results: ArtifactFound[] }>(`/artifacts/search?${qs.toString()}`, { signal });
}

// ---------------------------------------------------------------------------
// The ⌘K bar's model
// ---------------------------------------------------------------------------

/** Whether this server has a model for the bar. */
export const getCommandBar = (): Promise<{ model: boolean }> => apiFetch<{ model: boolean }>('/command-bar');

/** What the model makes of a phrase, in a space. taskId: the issue chosen when the phrase named several. */
export const interpretPhrase = (body: { spaceId: string; text: string; taskId?: string }, signal?: AbortSignal): Promise<BarAnswer> =>
  apiFetch<BarAnswer>('/command-bar/interpret', { method: 'POST', body: JSON.stringify(body), signal });

export const rejectSuggestion = (id: string): Promise<unknown> =>
  apiFetch(`/command-bar/interpret/${id}/verdict`, { method: 'POST', body: JSON.stringify({ verdict: 'rejected' }) });

/**
 * Do what the bar suggested: the usual request, naming the suggestion. The server refuses it if it
 * is something else, if it was already done, or if the issue has changed since.
 *
 * @returns The issue, or the comment.
 */
export function acceptSuggestion(id: string, action: ChangeAction): Promise<Task | MoveTaskResponse | Comment> {
  const send = (method: string, path: string, body: object) => apiFetch<Task | MoveTaskResponse | Comment>(
    `/spaces/${action.args.spaceId}/tasks${path}`,
    { method, body: JSON.stringify(body), headers: { 'X-Prism-Proposal': id } },
  );
  switch (action.tool) {
    case 'kanban_create_task': {
      const { spaceId: _, ...fields } = action.args;
      return send('POST', '', fields);
    }
    case 'kanban_update_task': {
      const { spaceId: _, id: taskId, ...fields } = action.args;
      return send('PUT', `/${taskId}`, fields);
    }
    case 'kanban_move_task':
      return send('PUT', `/${action.args.id}/move`, { to: action.args.to });
    case 'kanban_add_comment':
      return send('POST', `/${action.args.taskId}/comments`, { text: action.args.text, type: action.args.type });
  }
}

// ---------------------------------------------------------------------------
// Working directory check
// ---------------------------------------------------------------------------

/** Validate that a path is an accessible directory. */
export const validateDirectory = (dirPath: string): Promise<ValidationResult> =>
  apiFetch<ValidationResult>('/fs/validate', {
    method: 'POST',
    body: JSON.stringify({ path: dirPath }),
  });

// ---------------------------------------------------------------------------
// Artifacts: documents of a space that tasks come from or produce
// ---------------------------------------------------------------------------

export interface ArtifactList {
  artifacts: ArtifactListItem[];
  used: number;
  quota: number;
  truncated?: boolean;
}

/**
 * The last version of each document, newest first, with how it is linked. With taskId, the results
 * of that task. Null if it is still what `etag` says.
 */
export const listArtifacts = (spaceId: string, taskId?: string, etag?: string | null): Promise<Fresh<ArtifactList>> =>
  getIfChanged<ArtifactList>(`/spaces/${spaceId}/artifacts${taskId ? `?taskId=${encodeURIComponent(taskId)}` : ''}`, etag);

/** An artifact, the issues that came from it and the issue that produced it. Null if it is still what `etag` says. */
export const getArtifact = (spaceId: string, id: string, etag?: string | null): Promise<Fresh<ArtifactDetail>> =>
  getIfChanged<ArtifactDetail>(`/spaces/${encodeURIComponent(spaceId)}/artifacts/${encodeURIComponent(id)}`, etag);

/**
 * Delete a document, with all its versions. Refused while issues come from it, and when `id` is
 * no longer its last version.
 */
export const deleteArtifact = (spaceId: string, id: string): Promise<{ deleted: Artifact; versions: number }> =>
  apiFetch<{ deleted: Artifact; versions: number }>(`/spaces/${encodeURIComponent(spaceId)}/artifacts/${encodeURIComponent(id)}?versions=all`, { method: 'DELETE' });

/**
 * Upload a file, optionally as the source or the result of a task, or as the next version of an
 * artifact. With XMLHttpRequest, because fetch does not say how much has gone up.
 *
 * @param onProgress - How much, from 0 to 100.
 */
export const uploadArtifact = (
  spaceId: string,
  file: File,
  link?: ArtifactLink,
  onProgress?: (percent: number) => void,
): Promise<ArtifactUpload> => new Promise((resolve, reject) => {
  const query = new URLSearchParams({ name: file.name, ...link });
  const request = new XMLHttpRequest();
  request.open('POST', `${API_BASE}/spaces/${spaceId}/artifacts?${query}`);
  request.setRequestHeader('Content-Type', 'application/octet-stream');
  request.responseType = 'json';
  request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
    if (lengthComputable) onProgress?.(Math.floor((loaded / total) * 100));
  };
  request.onload = () => {
    if (request.status < 300 && request.response) resolve(request.response as ArtifactUpload);
    else reject(refusal(request.status, request.response));
  };
  request.onerror = () => reject(new Error(`${file.name} did not finish uploading. Check the connection and try again.`));
  request.send(file);
});

/** Where the bytes of an artifact are: for an <img>, a <video>, an <audio> or a download. Opened as a page, they are a download too. */
export const artifactContentUrl = (spaceId: string, id: string): string =>
  `${API_BASE}/spaces/${encodeURIComponent(spaceId)}/artifacts/${encodeURIComponent(id)}/content`;

/** The frame a video is known by, of one whose `picture` is not null. */
export const artifactPictureUrl = (spaceId: string, id: string): string =>
  `${API_BASE}/spaces/${encodeURIComponent(spaceId)}/artifacts/${encodeURIComponent(id)}/picture`;

/** Give a video its picture. One that has it already keeps it. */
export const keepArtifactPicture = async (spaceId: string, id: string, { jpeg, seconds }: Frame): Promise<void> => {
  const query = seconds === null ? '' : `?seconds=${seconds}`;
  const res = await fetch(`${artifactPictureUrl(spaceId, id)}${query}`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: jpeg });
  if (!res.ok) throw new ApiError(`HTTP ${res.status}`, res.status);
};

/** Give a sound, or a video that has it, its wave. One that has it already keeps it. */
export const keepArtifactWave = async (spaceId: string, id: string, { levels, seconds }: TakenWave): Promise<void> => {
  const url = `${API_BASE}/spaces/${encodeURIComponent(spaceId)}/artifacts/${encodeURIComponent(id)}/wave?seconds=${seconds}`;
  const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: levels });
  if (!res.ok) throw new ApiError(`HTTP ${res.status}`, res.status);
};

/** Whether the server has the bytes of an artifact, and gives them to whoever is signed in. */
export const hasArtifactContent = (spaceId: string, id: string): Promise<boolean> =>
  fetch(artifactContentUrl(spaceId, id), { method: 'HEAD' }).then((res) => res.ok, () => false);

/** An HTML artifact, whole. It is not to be trusted: only ever shown through isolatedDocument. */
export const getArtifactHtml = async (spaceId: string, id: string, signal?: AbortSignal): Promise<string> => {
  const res = await fetch(artifactContentUrl(spaceId, id), { signal });
  if (!res.ok) throw new ApiError(`HTTP ${res.status}`, res.status);
  return res.text();
};

/**
 * What the viewer reads of a text document. A 5 MB CSV rendered whole freezes the tab for
 * seconds, and nobody can tell that from a hang: the rest is offered as a download instead.
 */
export const TEXT_RENDER_LIMIT = 256 * 1024;
const TEXT_PAGE = 128 * 1024;

/**
 * The first characters of a Markdown or plain-text artifact, read by pages from the route made
 * for it: a large document costs what it shows, not what it weighs.
 */
export const getArtifactText = async (
  spaceId: string,
  id: string,
  signal?: AbortSignal,
  limit = TEXT_RENDER_LIMIT,
): Promise<{ text: string; truncated: boolean }> => {
  let text = '';
  let offset = 0;
  for (;;) {
    const query = new URLSearchParams({ offset: String(offset), limit: String(Math.min(TEXT_PAGE, limit - text.length)) });
    const res = await fetch(
      `${API_BASE}/spaces/${encodeURIComponent(spaceId)}/artifacts/${encodeURIComponent(id)}/text?${query}`,
      { signal },
    );
    if (!res.ok) throw new ApiError(`HTTP ${res.status}`, res.status);
    const page = await res.json() as { text: string; nextOffset: number | null };
    text += page.text;
    if (page.nextOffset == null) return { text, truncated: false };
    if (text.length >= limit) return { text, truncated: true };
    offset = page.nextOffset;
  }
};
