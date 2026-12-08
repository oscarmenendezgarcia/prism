/**
 * Typed HTTP client for the Prism REST API.
 * Mirrors the api object from the legacy app.js exactly.
 * ADR-002: all endpoints unchanged, only typed wrappers added.
 */
import { appendFilters } from '@/utils/issueFilters';
const API_BASE = '/api/v1';
/**
 * Typed HTTP error that preserves the HTTP status code and backend error code.
 * Thrown by apiFetch on non-2xx responses so callers can discriminate by code
 * (e.g. 409 MAX_CONCURRENT_REACHED) without string-matching the message.
 */
export class ApiError extends Error {
    status;
    code;
    details;
    constructor(message, status, code, details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
        this.name = 'ApiError';
    }
}
let onSignedOut = () => { };
let onForbidden = () => { };
/** What to do when the server no longer knows who this is, as when a session expires. */
export function setSignedOutHandler(handler) {
    onSignedOut = handler;
}
/** What to do when the server refuses for the role, which may have changed. */
export function setForbiddenHandler(handler) {
    onForbidden = handler;
}
/**
 * Generic fetch wrapper with typed response and error handling.
 * Throws an ApiError with status + code from the response body on HTTP errors.
 * Returns null for 204 No Content and 304 Not Modified responses.
 *
 * @param onResponse - To read what is in the headers, such as an ETag.
 */
export async function apiFetch(path, options = {}, onResponse) {
    const defaultHeaders = {
        'Content-Type': 'application/json',
    };
    const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: { ...defaultHeaders, ...(options.headers || {}) },
    });
    onResponse?.(res);
    if (res.status === 204 || res.status === 304)
        return null;
    const data = await res.json();
    if (!res.ok) {
        const errorBody = data;
        const message = errorBody?.error?.message || `HTTP ${res.status}`;
        const code = errorBody?.error?.code;
        if (code === 'UNAUTHENTICATED')
            onSignedOut();
        if (code === 'FORBIDDEN')
            onForbidden();
        throw new ApiError(message, res.status, code, errorBody?.error);
    }
    return data;
}
// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
export const getAuthStatus = () => apiFetch('/auth/status');
/** Make the first account, the admin. */
export const setUp = (body) => apiFetch('/auth/setup', { method: 'POST', body: JSON.stringify(body) });
export const signIn = (email, password) => apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
export const signOut = () => apiFetch('/auth/logout', { method: 'POST' });
/** What an invitation or reset link is for. */
export const getAccountLink = (token) => apiFetch(`/auth/links/${encodeURIComponent(token)}`);
export const redeemAccountLink = (token, body) => apiFetch(`/auth/links/${encodeURIComponent(token)}`, { method: 'POST', body: JSON.stringify(body) });
export const updateSpaceAgents = (spaceId, agents) => apiFetch(`/spaces/${spaceId}/agents`, { method: 'PUT', body: JSON.stringify(agents) });
export const getUnlinkedAssignees = () => apiFetch('/assignees/unlinked');
export const claimAssignee = (userId, name) => apiFetch(`/users/${encodeURIComponent(userId)}/claim-assignee`, { method: 'POST', body: JSON.stringify({ name }) });
export const getApiTokens = () => apiFetch('/tokens');
export const createApiToken = (body) => apiFetch('/tokens', { method: 'POST', body: JSON.stringify(body) });
/** A token for an agent of a harness, which acts as whoever makes it. The secret is shown once. */
export const createAgentToken = (body) => apiFetch('/tokens', { method: 'POST', body: JSON.stringify({ kind: 'agent', ...body }) });
/** The harnesses an agent token can be made for, and what the board calls them. */
export const getWorkerHarnesses = async () => (await apiFetch('/worker-harnesses')).harnesses;
/** Free an issue an agent holds («Liberar»): it goes back to To do. */
export const releaseClaim = (spaceId, taskId, reason) => apiFetch(`/spaces/${spaceId}/tasks/${taskId}/claim`, { method: 'DELETE', body: JSON.stringify(reason ? { reason } : {}) });
export const deleteApiToken = (id) => apiFetch(`/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const getUsers = () => apiFetch('/users');
export const updateUser = (id, patch) => apiFetch(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
export const getInvites = () => apiFetch('/invites');
export const createInvite = (email, role) => apiFetch('/invites', { method: 'POST', body: JSON.stringify({ email, role }) });
export const deleteInvite = (id) => apiFetch(`/invites/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const createResetLink = (userId) => apiFetch(`/users/${encodeURIComponent(userId)}/reset-link`, { method: 'POST' });
// ---------------------------------------------------------------------------
// Space management
// ---------------------------------------------------------------------------
/** List all spaces. */
export const getSpaces = () => apiFetch('/spaces');
/** Create a new space. */
export const createSpace = (name, workingDirectory, key) => apiFetch('/spaces', {
    method: 'POST',
    body: JSON.stringify({
        name,
        ...(workingDirectory ? { workingDirectory } : {}),
        ...(key ? { key } : {}),
    }),
});
/** Update a space's name and working directory. */
export const renameSpace = (id, name, workingDirectory, key) => apiFetch(`/spaces/${id}`, {
    method: 'PUT',
    body: JSON.stringify({
        name,
        ...(workingDirectory !== undefined ? { workingDirectory } : {}),
        ...(key ? { key } : {}),
    }),
});
/** Delete a space and all its tasks. */
export const deleteSpace = (id) => apiFetch(`/spaces/${id}`, {
    method: 'DELETE',
});
/**
 * Partial update for a space. Accepts any subset of space fields.
 * used for pin/unpin/reorder operations where only pinned/pinnedRank change.
 */
export const updateSpace = (id, patch) => apiFetch(`/spaces/${id}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
});
// ---------------------------------------------------------------------------
// Task operations (space-scoped)
// ---------------------------------------------------------------------------
/** Fetch all tasks in a space grouped by status. */
export const getTasks = async (spaceId) => {
    const data = await apiFetch(`/spaces/${spaceId}/tasks`);
    // The response also has total and nextCursor, next to the statuses.
    return Object.fromEntries(Object.entries(data).filter(([, value]) => Array.isArray(value)));
};
async function getIfChanged(path, etag) {
    let received = null;
    const data = await apiFetch(path, etag ? { headers: { 'If-None-Match': etag } } : {}, (res) => { received = res.headers?.get('ETag') ?? null; });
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
export const getBoard = (spaceId, { limits = {}, filters = {}, include = [], etag } = {}) => {
    const params = new URLSearchParams();
    const overrides = Object.entries(limits).map(([statusId, n]) => `${statusId}:${n}`).join(',');
    if (overrides)
        params.set('limits', overrides);
    appendFilters(params, filters);
    if (include.length > 0)
        params.set('include', include.join(','));
    const query = params.size > 0 ? `?${params}` : '';
    return getIfChanged(`/spaces/${spaceId}/board${query}`, etag);
};
/** How many cards each status of a space has, without bringing any of them. */
export const getColumnTotals = async (spaceId) => (await apiFetch(`/spaces/${spaceId}/board?totals=1`)).totals;
/** An issue in full, for the detail panel: cards only have the beginning of a description. */
export const getTaskForPanel = (spaceId, taskId, etag) => getIfChanged(`/spaces/${spaceId}/tasks/${taskId}?view=panel`, etag);
/** A page of the issues that match, in this order. Null if it is still what `etag` says. */
export const getIssues = (spaceId, { filters = {}, sort, offset, limit, etag }) => {
    const params = new URLSearchParams({ sort: sort.field, dir: sort.dir, offset: String(offset), limit: String(limit) });
    appendFilters(params, filters);
    return getIfChanged(`/spaces/${spaceId}/issues?${params}`, etag);
};
/** The ids of the first issues that match, up to what can be changed at once. */
export const getIssueIds = (spaceId, { filters = {}, sort }) => {
    const params = new URLSearchParams({ fields: 'id', sort: sort.field, dir: sort.dir });
    appendFilters(params, filters);
    return apiFetch(`/spaces/${spaceId}/issues?${params}`);
};
/** The labels in use in a space. */
export const getLabels = async (spaceId) => (await apiFetch(`/spaces/${spaceId}/issues/labels`)).labels;
export const getSavedFilters = async (spaceId) => (await apiFetch(`/spaces/${spaceId}/filters`)).filters;
export const createSavedFilter = (spaceId, fields) => apiFetch(`/spaces/${spaceId}/filters`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
});
export const updateSavedFilter = (spaceId, id, fields) => apiFetch(`/spaces/${spaceId}/filters/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
});
export const deleteSavedFilter = (spaceId, id) => apiFetch(`/spaces/${spaceId}/filters/${id}`, { method: 'DELETE' });
/** Change several issues: all of them or none. */
export const updateIssues = (spaceId, ids, changes) => apiFetch(`/spaces/${spaceId}/tasks/bulk`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, changes }),
});
/** The issues under one, without their descriptions, and how many there are and are done. */
export const getChildren = (spaceId, parentId, limit) => apiFetch(`/spaces/${spaceId}/tasks?parent=${encodeURIComponent(parentId)}&limit=${limit}`);
/** Issues by id, wherever they are. Those that do not exist are left out. */
export const getTasksByIds = (spaceId, ids) => apiFetch(`/spaces/${spaceId}/tasks?ids=${ids.map(encodeURIComponent).join(',')}`);
/** Find an issue by its key, in any space. */
export const getIssue = (key) => apiFetch(`/issues/${encodeURIComponent(key)}`);
/** What has changed in an issue, newest first. */
export const getTaskHistory = (spaceId, taskId) => apiFetch(`/spaces/${spaceId}/tasks/${taskId}/history`);
/**
 * Replace a space's statuses. A status without id is new. Issues in a removed status go
 * where `moves` says.
 */
export const updateSpaceStatuses = (spaceId, statuses, moves) => apiFetch(`/spaces/${spaceId}/statuses`, {
    method: 'PUT',
    body: JSON.stringify({ statuses, moves }),
});
/** Create a new task in the todo column of a space. */
export const createTask = (spaceId, payload) => apiFetch(`/spaces/${spaceId}/tasks`, {
    method: 'POST',
    body: JSON.stringify(payload),
});
/** Move a task to a different column within a space. */
export const moveTask = (spaceId, id, to) => apiFetch(`/spaces/${spaceId}/tasks/${id}/move`, {
    method: 'PUT',
    body: JSON.stringify({ to }),
});
/** Update the positional rank of a task within its column. */
export const reorderTask = (spaceId, taskId, rank) => apiFetch(`/spaces/${spaceId}/tasks/${taskId}/rank`, {
    method: 'PATCH',
    body: JSON.stringify({ rank }),
});
/**
 * Place a card next to another and spread out its whole column, which only the server sees.
 * In one transaction: for when there is no room left between two ranks.
 */
export const rebalanceColumn = (spaceId, rebalance) => apiFetch(`/spaces/${spaceId}/tasks/rank`, {
    method: 'PATCH',
    body: JSON.stringify({ rebalance }),
});
/** Delete a task from a space. */
export const deleteTask = (spaceId, id) => apiFetch(`/spaces/${spaceId}/tasks/${id}`, {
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
export const updateTask = (spaceId, taskId, patch) => apiFetch(`/spaces/${spaceId}/tasks/${taskId}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
});
/**
 * Fetch the content of a single attachment.
 * @param spaceId - The space ID.
 * @param taskId - The task ID.
 * @param index - Zero-based attachment index.
 */
export const getAttachmentContent = (spaceId, taskId, index) => apiFetch(`/spaces/${spaceId}/tasks/${taskId}/attachments/${index}`);
/**
 * Create a new comment on a task.
 * POST /api/v1/spaces/:spaceId/tasks/:taskId/comments
 */
export const createComment = (spaceId, taskId, payload) => apiFetch(`/spaces/${spaceId}/tasks/${taskId}/comments`, {
    method: 'POST',
    body: JSON.stringify(payload),
});
/**
 * Update an existing comment (resolve, edit text, or change type).
 * PATCH /api/v1/spaces/:spaceId/tasks/:taskId/comments/:commentId
 */
export const updateComment = (spaceId, taskId, commentId, payload) => apiFetch(`/spaces/${spaceId}/tasks/${taskId}/comments/${commentId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
});
/**
 * Answer an open question of a run of the executor: post the answer comment
 * (type 'answer', linked via parentId) and then mark the question as resolved.
 * The server unblocks the run when that was its last open question.
 */
export const answerQuestion = async (spaceId, taskId, questionCommentId, text, author = 'user') => {
    const answer = await createComment(spaceId, taskId, {
        author,
        text,
        type: 'answer',
        parentId: questionCommentId,
    });
    const question = await updateComment(spaceId, taskId, questionCommentId, { resolved: true });
    return { question, answer };
};
// ---------------------------------------------------------------------------
// Task runs
// ---------------------------------------------------------------------------
/**
 * Discover installed CLI harnesses and their availability.
 */
export const getHarnesses = () => apiFetch('/harnesses');
const postJson = (path, body) => apiFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
});
/** Latest run of each task in a space, by task ID. */
export const getTaskRuns = (spaceId) => apiFetch(`/spaces/${spaceId}/task-runs`);
export const startTaskRun = (spaceId, taskId) => postJson(`/spaces/${spaceId}/tasks/${taskId}/run`, {});
export const requestTaskChanges = (spaceId, taskId, text) => postJson(`/spaces/${spaceId}/tasks/${taskId}/request-changes`, { text });
export const closeTaskRun = (spaceId, taskId) => postJson(`/spaces/${spaceId}/tasks/${taskId}/close`, {});
export const getRunFiles = (runId) => apiFetch(`/runs/${runId}/diff`);
export const getRunFilePatch = (runId, filePath) => apiFetch(`/runs/${runId}/diff?path=${encodeURIComponent(filePath)}`);
export const stopRun = (runId) => postJson(`/runs/${runId}/stop`, {});
export const createTaskPullRequest = (spaceId, taskId) => postJson(`/spaces/${spaceId}/tasks/${taskId}/pr`, {});
export const updateSpaceHooks = (spaceId, hooks) => apiFetch(`/spaces/${spaceId}/hooks`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(hooks),
});
/** Try a stopped or failed run again. */
export const resumeRun = (runId) => apiFetch(`/runs/${runId}/resume`, { method: 'POST' });
/** The output of the run's latest agent turn. */
export const getRunLog = async (runId) => (await apiFetch(`/runs/${runId}/log`)).log;
// ---------------------------------------------------------------------------
// Global task search API (ADR-1: global-search)
// ---------------------------------------------------------------------------
/**
 * Search for tasks by title or description across all project spaces.
 * Uses FTS5 full-text search; results ranked by BM25 relevance.
 *
 * GET /api/v1/tasks/search?q=<text>&limit=<n>
 *
 * @param q      - Search query (1–200 chars).
 * @param limit  - Maximum results (1–50, default 20).
 * @param signal - AbortSignal to cancel an in-flight request.
 * @returns Parsed SearchResponse with ranked results across all spaces.
 */
export function searchTasks(q, limit = 20, signal) {
    const qs = new URLSearchParams({ q, limit: String(limit) });
    return apiFetch(`/tasks/search?${qs.toString()}`, { signal });
}
// ---------------------------------------------------------------------------
// Working directory check
// ---------------------------------------------------------------------------
/** Validate that a path is an accessible directory. */
export const validateDirectory = (dirPath) => apiFetch('/fs/validate', {
    method: 'POST',
    body: JSON.stringify({ path: dirPath }),
});
