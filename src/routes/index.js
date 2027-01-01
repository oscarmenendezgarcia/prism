/**
 * Prism — Main Router
 *
 * All URL pattern matching and handler dispatch lives here.
 *
 * Usage:
 *   const { createRouter } = require('./src/routes');
 *   const mainRouter = createRouter({ dataDir, spaceManager, getApp, evictApp });
 */

'use strict';

const { sendJSON, sendError, parseBody } = require('../utils/http');
const { createApp }                      = require('../handlers/tasks');
const { handleUpdateStatuses }           = require('../handlers/statuses');
const { handleSavedFilters }             = require('../handlers/savedFilters');
const taskRunner                         = require('../services/taskRunner');
const { handleStatic }                   = require('../handlers/static');
const { handleGetHarnesses }             = require('../handlers/harnesses');
const { workerHarnesses }               = require('../utils/workerHarnesses');
const { agentInstructions }             = require('../utils/agentInstructions');
const { onlySpaceId, spaceRequired }    = require('../utils/missingSpace');
const { commandBarTools }                = require('../services/commandBarTools');
const { handleAccept, handleInterpret, handleStatus, handleVerdict } = require('../handlers/commandBar');
const { handleCreateComment, handleUpdateComment } = require('../handlers/comments');
const { handleValidate }                 = require('../handlers/fs');
const { handleSearchArtifacts, handleSearchTasks } = require('../handlers/search');
const { handleArtifacts }                = require('../handlers/artifacts');
const { handleGetWaiting }               = require('../handlers/waiting');
const {
  handleStartTaskRun,
  handleListTaskRuns,
  handleRequestChanges,
  handleCloseTaskRun,
  handleCreatePullRequest,
  handleGetRunDiff,
  handleGetRunLog,
  handleStopRun,
  handleResumeRun,
  handleUpdateHooks,
  handleUpdateAgents,
} = require('../handlers/taskRuns');

// ---------------------------------------------------------------------------
// Route patterns
// ---------------------------------------------------------------------------

const TASK_RUN_ACTION_ROUTE = /^\/api\/v1\/spaces\/([^/]+)\/tasks\/([^/]+)\/(run|request-changes|close|pr)$/;
const SPACE_TASK_RUNS_ROUTE = /^\/api\/v1\/spaces\/([^/]+)\/task-runs$/;
const SPACE_HOOKS_ROUTE     = /^\/api\/v1\/spaces\/([^/]+)\/hooks$/;
const SPACE_AGENTS_ROUTE    = /^\/api\/v1\/spaces\/([^/]+)\/agents$/;
const RUN_ACTION_ROUTE      = /^\/api\/v1\/runs\/([^/]+)\/(diff|log|stop|resume)$/;
const COMMENTS_LIST_ROUTE   = /^\/api\/v1\/spaces\/([^/]+)\/tasks\/([^/]+)\/comments$/;
const COMMENTS_SINGLE_ROUTE = /^\/api\/v1\/spaces\/([^/]+)\/tasks\/([^/]+)\/comments\/([^/]+)$/;
const FS_VALIDATE_ROUTE     = /^\/api\/v1\/fs\/validate$/;
// With a space, or the legacy form for the default space.
const ISSUE_KEY_IN_PATH     = /^\/api\/v1(?:\/spaces\/([^/]+))?\/tasks\/([A-Za-z][A-Za-z0-9]{1,9}-\d+)(?=\/|$)/;
const ISSUE_ROUTE           = /^\/api\/v1\/issues\/([^/]+)$/;
const SPACE_STATUSES_ROUTE  = /^\/api\/v1\/spaces\/([^/]+)\/statuses$/;
const SAVED_FILTERS_ROUTE   = /^\/api\/v1\/spaces\/([^/]+)\/filters(?:\/([^/]+))?$/;
const ARTIFACTS_ROUTE       = /^\/api\/v1\/spaces\/([^/]+)\/artifacts(?:\/([^/]+)(?:\/([^/]+))?)?$/;
const SPACE_BOARD_ROUTE     = /^\/api\/v1\/spaces\/([^/]+)\/board$/;
const SPACE_ISSUES_ROUTE    = /^\/api\/v1\/spaces\/([^/]+)\/issues(\/labels|\/people)?$/;
const SPACES_LIST_ROUTE     = /^\/api\/v1\/spaces$/;
const SPACES_SINGLE_ROUTE   = /^\/api\/v1\/spaces\/([^/]+)$/;
// Matches /api/v1/spaces/:spaceId/tasks and everything under it.
const SPACES_TASKS_ROUTE    = /^\/api\/v1\/spaces\/([^/]+)(\/tasks.*)$/;
// MUST be registered before LEGACY_TASKS_ROUTE, which would swallow it.
const SEARCH_ROUTE          = /^\/api\/v1\/(tasks|artifacts)\/search$/;
// Legacy: /api/v1/tasks and everything under it.
const LEGACY_TASKS_ROUTE    = /^\/api\/v1(\/tasks.*)$/;
const HARNESSES_ROUTE       = /^\/api\/v1\/harnesses$/;
const WORKER_HARNESSES_ROUTE = /^\/api\/v1\/worker-harnesses$/;
const WAITING_ROUTE         = /^\/api\/v1\/waiting$/;
const COMMAND_BAR_ROUTE       = /^\/api\/v1\/command-bar$/;
const COMMAND_BAR_TOOLS_ROUTE = /^\/api\/v1\/command-bar\/tools$/;
const COMMAND_BAR_INTERPRET_ROUTE = /^\/api\/v1\/command-bar\/interpret$/;
const COMMAND_BAR_VERDICT_ROUTE = /^\/api\/v1\/command-bar\/interpret\/([^/]+)\/verdict$/;

// ---------------------------------------------------------------------------
// Router factory
// ---------------------------------------------------------------------------

/** Whether who asks may know of this space: the token of a run or of an agent can be for some. */
function spaceIsInReach(user, spaceId) {
  if (user?.run) return spaceId === user.run.spaceId;
  return !user?.agent?.spaceIds || user.agent.spaceIds.includes(spaceId);
}

/**
 * Create the main request router.
 *
 * Accepts shared dependencies so the router is testable without a running
 * server (dependency-injection pattern).
 *
 * @param {object} deps
 * @param {string}   deps.dataDir      - Absolute path to the data directory.
 * @param {object}   deps.store        - Open Store instance (SQLite).
 * @param {object}   deps.spaceManager - SpaceManager instance.
 * @param {Function} deps.getApp       - `(spaceId) => app` cache accessor.
 * @param {Function} deps.evictApp     - `(spaceId) => void` cache eviction.
 * @returns {Function} `async (req, res) => void`
 */
function createRouter({ dataDir, store, spaceManager, getApp, evictApp }) {
  const spacesInReach = (user) => spaceManager.listSpaces().filter((space) => spaceIsInReach(user, space.id));
  /** The space of the legacy routes, which do not name one. */
  const legacySpaceId = (user) => onlySpaceId(spacesInReach(user)) ?? 'default';

  async function route(req, res) {
    const { method } = req;
    let urlPath      = req.url.split('?')[0];

    // Any route of an issue also takes its key, such as WEB-142, in place of its id.
    const issueKeyMatch = ISSUE_KEY_IN_PATH.exec(urlPath);
    if (issueKeyMatch) {
      const found = store.getTaskByKey(issueKeyMatch[2]);
      if (found && found.spaceId === (issueKeyMatch[1] ?? legacySpaceId(req.user))) {
        urlPath = urlPath.replace(issueKeyMatch[2], found.task.id);
      }
    }

    const issueMatch = ISSUE_ROUTE.exec(urlPath);

    // Any request of an agent renews every claim it holds, whatever it is about: an agent
    // that is alive is still working. While a claim is blocked it is kept anyway.
    if (req.user?.agent) store.renewClaims(req.user.agent.tokenId);

    // GET /api/v1/issues/:key, for what only knows the key. Old keys keep working.
    if (issueMatch) {
      if (method !== 'GET') {
        return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
      }
      const found = store.getTaskByKey(issueMatch[1]);
      if (!found || !spaceIsInReach(req.user, found.spaceId)) return sendError(res, 404, 'TASK_NOT_FOUND', `Issue '${issueMatch[1]}' not found`);
      return sendJSON(res, 200, { ...found.task, spaceId: found.spaceId });
    }

    const savedFiltersMatch = SAVED_FILTERS_ROUTE.exec(urlPath);
    if (savedFiltersMatch) {
      const spaceResult = spaceManager.getSpace(savedFiltersMatch[1]);
      if (!spaceResult.ok) return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      return handleSavedFilters(req, res, store, savedFiltersMatch[1], savedFiltersMatch[2]);
    }

    const spaceStatusesMatch = SPACE_STATUSES_ROUTE.exec(urlPath);
    if (spaceStatusesMatch) {
      const spaceResult = spaceManager.getSpace(spaceStatusesMatch[1]);
      if (!spaceResult.ok) return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      if (method !== 'PUT') {
        return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
      }
      return handleUpdateStatuses(req, res, store, spaceStatusesMatch[1]);
    }

    // -------------------------------------------------------------------------
    // Comment routes — BEFORE SPACES_TASKS_ROUTE to avoid regex swallowing.
    // POST  /api/v1/spaces/:spaceId/tasks/:taskId/comments
    // PATCH /api/v1/spaces/:spaceId/tasks/:taskId/comments/:commentId
    // -------------------------------------------------------------------------
    const commentsSingleMatch = COMMENTS_SINGLE_ROUTE.exec(urlPath);
    if (commentsSingleMatch) {
      const spaceId   = commentsSingleMatch[1];
      const taskId    = commentsSingleMatch[2];
      const commentId = commentsSingleMatch[3];

      const spaceResult = spaceManager.getSpace(spaceId);
      if (!spaceResult.ok) {
        return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      }

      if (method === 'PATCH') {
        return handleUpdateComment(req, res, store, spaceId, taskId, commentId);
      }

      return sendError(res, 405, 'METHOD_NOT_ALLOWED',
        `Method '${method}' is not allowed on this route`);
    }

    // -------------------------------------------------------------------------
    // Direct task runs — BEFORE SPACES_TASKS_ROUTE to avoid regex swallowing.
    // -------------------------------------------------------------------------
    if (!taskRunner.isEnabled() && [TASK_RUN_ACTION_ROUTE, SPACE_TASK_RUNS_ROUTE, RUN_ACTION_ROUTE, SPACE_AGENTS_ROUTE, SPACE_HOOKS_ROUTE, HARNESSES_ROUTE].some((route) => route.test(urlPath))) {
      return sendError(res, 404, 'EXECUTOR_DISABLED', 'This server does not run agents. Start it with PRISM_EXECUTOR=1 to turn the executor on.');
    }

    const taskRunActionMatch = TASK_RUN_ACTION_ROUTE.exec(urlPath);
    if (taskRunActionMatch) {
      const [, spaceId, taskId, action] = taskRunActionMatch;
      const spaceResult = spaceManager.getSpace(spaceId);
      if (!spaceResult.ok) {
        return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      }
      if (method !== 'POST') {
        return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
      }
      if (action === 'run') {
        return handleStartTaskRun(req, res, store, spaceId, taskId, spaceResult.space.workingDirectory);
      }
      if (action === 'request-changes') {
        return handleRequestChanges(req, res, store, spaceId, taskId);
      }
      if (action === 'pr') {
        return handleCreatePullRequest(res, spaceId, taskId);
      }
      return handleCloseTaskRun(res, spaceId, taskId);
    }

    const spaceTaskRunsMatch = SPACE_TASK_RUNS_ROUTE.exec(urlPath);
    if (spaceTaskRunsMatch) {
      const spaceResult = spaceManager.getSpace(spaceTaskRunsMatch[1]);
      if (!spaceResult.ok) {
        return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      }
      if (method === 'GET') return handleListTaskRuns(req, res, spaceTaskRunsMatch[1]);
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    const spaceAgentsMatch = SPACE_AGENTS_ROUTE.exec(urlPath);
    if (spaceAgentsMatch) {
      const spaceResult = spaceManager.getSpace(spaceAgentsMatch[1]);
      if (!spaceResult.ok) {
        return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      }
      if (method === 'PUT') return handleUpdateAgents(req, res, store, spaceAgentsMatch[1]);
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    const spaceHooksMatch = SPACE_HOOKS_ROUTE.exec(urlPath);
    if (spaceHooksMatch) {
      const spaceResult = spaceManager.getSpace(spaceHooksMatch[1]);
      if (!spaceResult.ok) {
        return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      }
      if (method === 'PUT') return handleUpdateHooks(req, res, store, spaceHooksMatch[1]);
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    const commentsListMatch = COMMENTS_LIST_ROUTE.exec(urlPath);
    if (commentsListMatch) {
      const spaceId = commentsListMatch[1];
      const taskId  = commentsListMatch[2];

      const spaceResult = spaceManager.getSpace(spaceId);
      if (!spaceResult.ok) {
        return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      }

      if (method === 'POST') {
        return handleCreateComment(req, res, store, spaceId, taskId);
      }

      return sendError(res, 405, 'METHOD_NOT_ALLOWED',
        `Method '${method}' is not allowed on this route`);
    }


    const artifactsMatch = ARTIFACTS_ROUTE.exec(urlPath);
    if (artifactsMatch) {
      const spaceResult = spaceManager.getSpace(artifactsMatch[1]);
      if (!spaceResult.ok) return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      return handleArtifacts(req, res, store, artifactsMatch[1], artifactsMatch[2], artifactsMatch[3]);
    }

    const spaceBoardMatch = SPACE_BOARD_ROUTE.exec(urlPath);
    if (spaceBoardMatch) {
      const spaceResult = spaceManager.getSpace(spaceBoardMatch[1]);
      if (!spaceResult.ok) return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      if (method !== 'GET') {
        return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
      }
      return getApp(spaceBoardMatch[1]).handleGetBoard(req, res);
    }

    const spaceIssuesMatch = SPACE_ISSUES_ROUTE.exec(urlPath);
    if (spaceIssuesMatch) {
      const spaceResult = spaceManager.getSpace(spaceIssuesMatch[1]);
      if (!spaceResult.ok) return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      if (method !== 'GET') {
        return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
      }
      const app = getApp(spaceIssuesMatch[1]);
      if (spaceIssuesMatch[2] === '/labels') return app.handleGetLabels(req, res);
      if (spaceIssuesMatch[2] === '/people') return app.handleGetIssuePeople(req, res);
      return app.handleGetIssues(req, res);
    }

    // -------------------------------------------------------------------------
    // Space-scoped task routes: /api/v1/spaces/:spaceId/tasks/*
    // -------------------------------------------------------------------------
    const spaceTasksMatch = SPACES_TASKS_ROUTE.exec(urlPath);
    if (spaceTasksMatch) {
      const spaceId  = spaceTasksMatch[1];
      const taskPath = spaceTasksMatch[2];

      const spaceResult = spaceManager.getSpace(spaceId);
      if (!spaceResult.ok) {
        console.warn(`[router] SPACE_NOT_FOUND: ${spaceId}`);
        return sendError(res, 404, 'SPACE_NOT_FOUND', spaceResult.message);
      }

      const app     = getApp(spaceId);
      const handled = await app.router(req, res, taskPath);
      if (handled !== null) return;

      return sendError(res, 404, 'NOT_FOUND', `Route '${method} ${urlPath}' not found`);
    }

    // -------------------------------------------------------------------------
    // Space management routes: /api/v1/spaces and /api/v1/spaces/:spaceId
    // -------------------------------------------------------------------------
    if (SPACES_LIST_ROUTE.test(urlPath)) {
      if (method === 'GET') {
        // The token of a run knows of its own space, and no others.
        return sendJSON(res, 200, spacesInReach(req.user));
      }

      if (method === 'POST') {
        let body;
        try {
          body = await parseBody(req);
        } catch (err) {
          return sendError(res, 400, 'INVALID_JSON', 'Request body must be valid JSON');
        }

        const name             = body && body.name;
        const workingDirectory = body && body.workingDirectory;
        const key    = body && body.key;
        if (key !== undefined) {
          const keyCheck = spaceManager.checkKey(key);
          if (!keyCheck.ok) return sendError(res, keyCheck.code === 'DUPLICATE_KEY' ? 409 : 400, keyCheck.code, keyCheck.message);
        }
        const result = spaceManager.createSpace(name, workingDirectory, undefined, key);

        if (!result.ok) {
          const status = result.code === 'DUPLICATE_NAME' ? 409 : 400;
          return sendError(res, status, result.code, result.message);
        }

        getApp(result.space.id);
        return sendJSON(res, 201, result.space);
      }

      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    const singleSpaceMatch = SPACES_SINGLE_ROUTE.exec(urlPath);
    if (singleSpaceMatch) {
      const spaceId = singleSpaceMatch[1];

      if (method === 'GET') {
        const result = spaceManager.getSpace(spaceId);
        if (!result.ok) {
          return sendError(res, 404, 'SPACE_NOT_FOUND', result.message);
        }
        return sendJSON(res, 200, result.space);
      }

      if (method === 'PUT') {
        let body;
        try {
          body = await parseBody(req);
        } catch {
          return sendError(res, 400, 'INVALID_JSON', 'Request body must be valid JSON');
        }

        const name             = body && body.name;
        const workingDirectory = body && body.workingDirectory;
        // pin/rank fields (optional; name is also optional for pin-only updates).
        const pinned      = body && body.pinned      !== undefined ? body.pinned      : undefined;
        const pinnedRank  = body && body.pinnedRank  !== undefined ? body.pinnedRank  : undefined;

        const key         = body && body.key;
        if (key !== undefined) {
          const keyCheck = spaceManager.checkKey(key, spaceId);
          if (!keyCheck.ok) return sendError(res, keyCheck.code === 'DUPLICATE_KEY' ? 409 : 400, keyCheck.code, keyCheck.message);
        }

        const result = spaceManager.renameSpace(spaceId, name, workingDirectory, pinned, pinnedRank);
        if (result.ok && key !== undefined) {
          spaceManager.setKey(spaceId, key);
          result.space = spaceManager.getSpace(spaceId).space;
        }

        if (!result.ok) {
          const status = result.code === 'SPACE_NOT_FOUND' ? 404
                       : result.code === 'DUPLICATE_NAME'  ? 409
                       : 400;
          return sendError(res, status, result.code, result.message);
        }

        return sendJSON(res, 200, result.space);
      }

      if (method === 'DELETE') {
        if (taskRunner.spaceHasActiveRun(spaceId)) {
          return sendError(res, 409, 'SPACE_RUN_ACTIVE',
            'An agent is running a task here. Stop it before deleting the space.');
        }
        await taskRunner.closeSpaceRuns(spaceId);
        const result = spaceManager.deleteSpace(spaceId);

        if (!result.ok) {
          const status = result.code === 'SPACE_NOT_FOUND' ? 404
                       : result.code === 'LAST_SPACE'       ? 400
                       : 400;
          evictApp(spaceId);
          return sendError(res, status, result.code, result.message);
        }

        evictApp(spaceId);
        return sendJSON(res, 200, { deleted: true, id: result.id });
      }

      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    // -------------------------------------------------------------------------
    // Harness discovery routes
    // -------------------------------------------------------------------------
    // What people corrected of what agents set, one JSON a line: to learn from. Admins only.
    if (urlPath === '/api/v1/history/corrections') {
      if (method !== 'GET') return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
      const body = store.listCorrections().map((pair) => JSON.stringify(pair)).join('\n');
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Content-Disposition': 'attachment; filename="prism-corrections.jsonl"' });
      return res.end(body ? `${body}\n` : '');
    }

    // -------------------------------------------------------------------------
    if (WAITING_ROUTE.test(urlPath)) {
      if (method === 'GET') return handleGetWaiting(req, res, store, spacesInReach(req.user));
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    // The harnesses an agent token can be made for, and what the board calls them.
    if (WORKER_HARNESSES_ROUTE.test(urlPath)) {
      if (method === 'GET') return sendJSON(res, 200, { harnesses: workerHarnesses(), executor: taskRunner.isEnabled() });
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    // The rules every agent follows when it works with Prism: the same text as the MCP
    // server's `instructions`, for agents that use the REST API.
    if (urlPath === '/api/v1/agent-instructions') {
      if (method === 'GET') return sendJSON(res, 200, { text: agentInstructions(dataDir) });
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    if (COMMAND_BAR_ROUTE.test(urlPath)) {
      if (method === 'GET') return handleStatus(res);
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    // What the ⌘K bar's model may call, in OpenAI's tools format: docs/command-bar-contract.md.
    if (COMMAND_BAR_TOOLS_ROUTE.test(urlPath)) {
      if (method === 'GET') return sendJSON(res, 200, commandBarTools());
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    // What the bar's model makes of a phrase, as a suggestion only: src/handlers/commandBar.js.
    if (COMMAND_BAR_INTERPRET_ROUTE.test(urlPath)) {
      if (method === 'POST') return handleInterpret(req, res, store, spaceManager);
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    const commandBarVerdictMatch = COMMAND_BAR_VERDICT_ROUTE.exec(urlPath);
    if (commandBarVerdictMatch) {
      if (method === 'POST') return handleVerdict(req, res, store, commandBarVerdictMatch[1]);
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    if (HARNESSES_ROUTE.test(urlPath)) {
      if (method === 'GET') return handleGetHarnesses(req, res);
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    // -------------------------------------------------------------------------
    // Run routes: /api/v1/runs/:runId/(diff|log|stop|resume)
    // -------------------------------------------------------------------------
    const runActionMatch = RUN_ACTION_ROUTE.exec(urlPath);
    if (runActionMatch) {
      const [, runId, action] = runActionMatch;
      const expected = action === 'diff' || action === 'log' ? 'GET' : 'POST';
      if (method !== expected) {
        return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
      }
      if (action === 'diff') return handleGetRunDiff(req, res, runId);
      if (action === 'log') return handleGetRunLog(res, runId);
      if (action === 'stop') return handleStopRun(res, runId);
      return handleResumeRun(req, res, store, runId);
    }

    // -------------------------------------------------------------------------
    // Working directory check, for the space form.
    // -------------------------------------------------------------------------
    if (FS_VALIDATE_ROUTE.test(urlPath)) {
      if (method === 'POST') return handleValidate(req, res);
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    // -------------------------------------------------------------------------
    // Global search routes: GET /api/v1/tasks/search and /api/v1/artifacts/search
    // MUST be before LEGACY_TASKS_ROUTE to avoid being swallowed by the shim.
    // -------------------------------------------------------------------------
    const searchMatch = SEARCH_ROUTE.exec(urlPath);
    if (searchMatch) {
      if (method === 'GET') {
        const handleSearch = searchMatch[1] === 'tasks' ? handleSearchTasks : handleSearchArtifacts;
        return handleSearch(req, res, store, spacesInReach(req.user));
      }
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method '${method}' is not allowed on this route`);
    }

    // -------------------------------------------------------------------------
    // Legacy backward-compatibility shim: /api/v1/tasks/* → the only space, or the default one.
    // ADR-1 §D2: internally rewrite to a space, no branching in task-level business logic.
    // With several spaces, creating a task or clearing the board has to say in which.
    // -------------------------------------------------------------------------
    const legacyMatch = LEGACY_TASKS_ROUTE.exec(urlPath);
    if (legacyMatch) {
      const taskPath = legacyMatch[1];
      if (taskPath === '/tasks' && (method === 'POST' || method === 'DELETE')) {
        const spaces = spacesInReach(req.user);
        if (!onlySpaceId(spaces)) {
          const { code, message } = spaceRequired(spaces, `Use ${method} /api/v1/spaces/<space id>/tasks.`);
          return sendError(res, 400, code, message);
        }
      }
      const spaceId = legacySpaceId(req.user);
      console.log(`[router] route.legacy=true — rewriting '${urlPath}' → space '${spaceId}'`);

      const app     = getApp(spaceId);
      const handled = await app.router(req, res, taskPath);
      if (handled !== null) return;

      return sendError(res, 404, 'NOT_FOUND', `Route '${method} ${urlPath}' not found`);
    }

    // -------------------------------------------------------------------------
    // Static file serving
    // -------------------------------------------------------------------------
    if (method === 'GET') {
      return handleStatic(req, res);
    }

    sendError(res, 404, 'NOT_FOUND', `Route '${method} ${urlPath}' not found`);
  }

  return async function mainRouter(req, res) {
    // What the ⌘K bar suggested and its person accepts goes through the usual routes, once checked.
    const proposalId = req.headers['x-prism-proposal'];
    return proposalId === undefined ? route(req, res) : handleAccept(req, res, store, proposalId, () => route(req, res));
  };
}

module.exports = { createRouter };
