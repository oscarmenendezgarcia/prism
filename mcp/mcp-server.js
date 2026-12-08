/**
 * Prism MCP Server
 *
 * Exposes the Prism REST API as MCP tools callable by Claude Code
 * and Claude Desktop.
 *
 * ADR-001: stdio transport, HTTP client coupling, official MCP SDK.
 * ADR-1 (Spaces): All 7 existing tools gain an optional spaceId parameter.
 *   4 new tools: kanban_list_spaces, kanban_create_space,
 *                kanban_rename_space, kanban_delete_space.
 * Comments: kanban_add_comment, kanban_answer_comment. An agent that leaves a question
 * and exits waits for the answer, then runs again with it.
 * Working an issue, from any harness: kanban_claim_task, kanban_report_progress,
 * kanban_block_task, kanban_unblock_task, kanban_submit_task, kanban_release_task.
 *
 * Transport: StdioServerTransport (Claude Code manages process lifecycle).
 * All logs go to stderr — stdout is reserved for the MCP protocol.
 *
 * Usage: node mcp/mcp-server.js
 * Config: set KANBAN_API_URL env var to override default http://localhost:3000/api/v1
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import {
  listTasks,
  findIssues,
  getTask,
  createTask,
  updateTask,
  updateAttachments,
  moveTask,
  deleteTask,
  clearBoard,
  listSpaces,
  createSpace,
  renameSpace,
  deleteSpace,
  searchTasks,
  addComment,
  answerComment,
  claimTask,
  reportProgress,
  blockTask,
  unblockTask,
  submitTask,
  releaseTask,
  setClientName,
} from './kanban-client.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SERVER_NAME    = 'prism';
const SERVER_VERSION = '2.3.0';
const KANBAN_API_URL = process.env.KANBAN_API_URL ?? 'http://localhost:3000/api/v1';

// ---------------------------------------------------------------------------
// Logging helpers (all output to stderr)
// ---------------------------------------------------------------------------

function log(level, message) {
  const ts = new Date().toISOString();
  process.stderr.write(`[MCP] [${ts}] [${level}] ${message}\n`);
}

// ---------------------------------------------------------------------------
// Response helpers
// ---------------------------------------------------------------------------

function successResponse(result) {
  return {
    content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
  };
}

function errorResponse(code, message) {
  return {
    content: [{ type: 'text', text: `Error [${code}]: ${message}` }],
    isError: true,
  };
}

/**
 * Wrap a tool handler with timing instrumentation and error routing.
 * @param {string} toolName
 * @param {Function} fn
 * @returns {Function}
 */
function withTiming(toolName, fn) {
  return async (args) => {
    const start = Date.now();
    try {
      const result   = await fn(args);
      const duration = Date.now() - start;
      if (result && result.error) {
        log('INFO', `${toolName} completed in ${duration}ms (error: ${result.code})`);
        return errorResponse(result.code, result.message);
      }
      log('INFO', `${toolName} completed in ${duration}ms`);
      return successResponse(result);
    } catch (err) {
      const duration = Date.now() - start;
      log('ERROR', `${toolName} threw after ${duration}ms: ${err.message}`);
      return errorResponse('INTERNAL_ERROR', err.message);
    }
  };
}

// ---------------------------------------------------------------------------
// Shared parameter schemas — produce JSON Schema $ref via .meta({ id })
// ---------------------------------------------------------------------------

/**
 * Reusable Zod schema for the optional spaceId.
 * The .meta({ id: 'SpaceId' }) annotation causes Zod v4 to emit a $defs entry
 * and a $ref in every tool that uses this schema, satisfying the JSON Schema
 * 2020-12 $ref reuse requirement.
 */
const spaceIdSchema = z
  .string()
  .optional()
  .meta({ id: 'SpaceId' })
  .describe(
    'Optional space ID. When provided, the operation targets that space. ' +
    "When omitted, the legacy default space ('default') is used."
  );

/**
 * Reusable Zod schema for task IDs used across comment tools.
 * Produces $ref: '#/definitions/TaskId' wherever it is referenced.
 */
const taskIdSchema = z
  .string()
  .meta({ id: 'TaskId' })
  .describe('Task ID (UUID).');

/**
 * Required space ID for comment tools (spaceId is mandatory there).
 * Distinct from spaceIdSchema (which is optional) so each $defs entry is correct.
 */
const requiredSpaceIdSchema = z
  .string()
  .meta({ id: 'RequiredSpaceId' })
  .describe('Space ID containing the task.');

/**
 * anyOf filter schema for kanban_list_tasks.
 * Expresses the three valid filter combinations: column only, assigned only,
 * or both column and assigned. The most-specific variant (both) is listed
 * first so Zod picks the right branch when both fields are present.
 */
const listTasksFiltersSchema = z
  .union([
    z.object({
      column:   z.string().describe('Status id to filter to, such as "todo" or "in-review".'),
      assigned: z.string().describe('Agent name to filter by.'),
    }).describe('Filter by both column and assigned agent.'),
    z.object({
      column: z.string().describe('Status id to filter to, such as "todo" or "in-review".'),
    }).describe('Filter by column only.'),
    z.object({
      assigned: z.string().describe('Agent name to filter by.'),
    }).describe('Filter by assigned agent only.'),
  ])
  .meta({ id: 'ListTasksFilters' })
  .describe(
    'Filter tasks by column, by assigned agent, or by both. ' +
    'Omit the field entirely to return tasks from all columns / all agents.'
  );

// ---------------------------------------------------------------------------
// Server setup
// ---------------------------------------------------------------------------

const server = new McpServer({
  name:    SERVER_NAME,
  version: SERVER_VERSION,
});

// ---------------------------------------------------------------------------
// Tool: kanban_list_tasks (updated — optional spaceId)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_list_tasks',
  'List tasks on the Kanban board with optional filtering and cursor-based pagination. Returns tasks grouped by column plus total count and nextCursor. Pass spaceId to target a specific space.',
  {
    // Legacy flat filter params — kept for backward compatibility.
    // Prefer the structured `filters` field for new callers.
    column: z
      .enum(['todo', 'in-progress', 'done'])
      .optional()
      .describe('Filter to a specific column. Prefer the `filters` field for new callers.'),
    assigned: z
      .string()
      .optional()
      .describe('Filter to tasks assigned to this agent name. Prefer the `filters` field for new callers.'),
    // Structured filter — anyOf(column | assigned | both).
    // When both `filters` and the legacy flat params are provided,
    // the legacy flat params take precedence.
    filters: listTasksFiltersSchema.optional(),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe('Maximum number of tasks to return (1–200). Defaults to 50.'),
    cursor: z
      .string()
      .optional()
      .describe('Pagination cursor from a previous nextCursor response value.'),
    spaceId: spaceIdSchema,
  },
  withTiming('kanban_list_tasks', async ({ column, assigned, filters, limit, cursor, spaceId }) => {
    // Legacy flat params take precedence; fall back to structured `filters`.
    const effectiveColumn   = column   ?? filters?.column;
    const effectiveAssigned = assigned ?? filters?.assigned;
    return listTasks({ column: effectiveColumn, assigned: effectiveAssigned, limit, cursor, spaceId });
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_find_issues
// ---------------------------------------------------------------------------

server.tool(
  'kanban_find_issues',
  'Find issues of a space by what they are, and get a page of them in the order asked for. Values of a field are any of them, and fields apply together. An empty assignee or epic means having none. To look for work as an agent: claimable=true. Each issue has `worker` (who is on it now, or null) and `lastWorker` (who delivered it).',
  {
    status:   z.array(z.string()).optional().describe('Status ids.'),
    assignee: z.array(z.string()).optional().describe('Names of people or agents.'),
    type:     z.array(z.string()).optional().describe('Issue types.'),
    priority: z.array(z.enum(['urgent', 'high', 'medium', 'low'])).optional(),
    epic:     z.array(z.string()).optional().describe('Epic ids.'),
    label:    z.array(z.string()).optional(),
    due:      z.enum(['overdue', 'week', 'none']).optional().describe('Overdue, due in the next seven days, or without a date.'),
    q:        z.string().optional().describe('Text in the title, or a key such as WEB-142.'),
    claimable: z.boolean().optional().describe('true: only issues an agent can take now: to do, agents allowed, nobody has them, nothing open they wait for. Start here to find work.'),
    harness:   z.array(z.string()).optional().describe('Issues worked, or delivered, from these harnesses: claude-code, codex, opencode, pi, hermes, codync, cursor, gemini, other.'),
    workingFor: z.array(z.string()).optional().describe('Ids of the members whose agents are working on them now.'),
    waiting:   z.boolean().optional().describe('true: only issues where an agent waits for a person: it asked a question or is blocked.'),
    sort:     z.enum(['key', 'title', 'status', 'priority', 'assignee', 'type', 'epic', 'estimate', 'due', 'updated', 'created']).optional().describe('Defaults to key.'),
    dir:      z.enum(['asc', 'desc']).optional().describe('Defaults to desc.'),
    offset:   z.number().int().min(0).optional(),
    limit:    z.number().int().min(1).max(200).optional().describe('Defaults to 100.'),
    spaceId:  spaceIdSchema,
  },
  withTiming('kanban_find_issues', async (query) => findIssues(query))
);

// ---------------------------------------------------------------------------
// Tool: kanban_get_task (updated — optional spaceId)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_get_task',
  'Get a single issue by its ID or its key, such as WEB-142. Searches all statuses within the specified space. Returns the issue with a column field giving its status id.',
  {
    id: z.string().describe('The task ID (UUID) or key (WEB-142).'),
    spaceId: spaceIdSchema,
  },
  withTiming('kanban_get_task', async ({ id, spaceId }) => {
    return getTask(id, spaceId);
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_create_task (updated — optional spaceId)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_create_task',
  "Create a new issue in the first to-do status of its space. Returns the created task with its generated ID. Pass spaceId to create in a specific space.",
  {
    title: z.string().describe('Task title (max 200 chars).'),
    type:  z.enum(['feature', 'bug', 'tech-debt', 'chore', 'epic']).describe('Issue type. An epic groups other issues.'),
    description: z
      .string()
      .optional()
      .describe('Optional task description (max 20000 chars).'),
    assigned: z
      .string()
      .optional()
      .describe('Optional name to assign the task to.'),
    dependsOn: z
      .array(z.string())
      .max(20)
      .optional()
      .describe('Optional task IDs this task depends on. A task with unfinished dependencies is blocked and cannot start a run. Cycles are rejected.'),
    priority: z.enum(['urgent', 'high', 'medium', 'low']).optional().describe('Priority. New issues are medium.'),
    labels: z.array(z.string()).max(20).optional().describe('Labels. Replaces the ones it had.'),
    parentId: z.string().nullable().optional().describe('ID of the epic this issue belongs to, or of the issue this is a sub-task of. null removes it.'),
    dueDate: z.string().nullable().optional().describe('Due date as YYYY-MM-DD. null clears it.'),
    estimate: z.number().nullable().optional().describe('Estimate in points. null clears it.'),
    spaceId: spaceIdSchema,
  },
  withTiming('kanban_create_task', async ({ title, type, description, assigned, priority, labels, parentId, dueDate, estimate, dependsOn, spaceId }) => {
    return createTask({
      title, type, description, assigned,
      ...(priority !== undefined && { priority }),
      ...(labels !== undefined && { labels }),
      ...(parentId !== undefined && { parentId }),
      ...(dueDate !== undefined && { dueDate }),
      ...(estimate !== undefined && { estimate }),
      ...(dependsOn !== undefined && { dependsOn }),
    }, spaceId);
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_update_task (updated — optional spaceId)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_update_task',
  'Updates fields of an existing issue (title, description, assigned, type, priority, labels, parentId, dueDate, estimate) and/or attachments. Only provided fields are changed. ' +
  'For attachments, `mode` defaults to `merge` (upserts incoming items by `name` and keeps the rest). ' +
  'Pass `mode:"replace"` to overwrite the entire array; an empty array under `replace` clears all attachments.',
  {
    id:    z.string().describe('The task ID to update.'),
    title: z.string().optional().describe('New title.'),
    type:  z.enum(['feature', 'bug', 'tech-debt', 'chore', 'epic']).optional().describe('New type.'),
    description: z.string().optional().describe('New description.'),
    assigned:    z.string().optional().describe('New assigned agent.'),
    attachments: z
      .array(
        // oneOf — exactly one attachment type applies.
        z.discriminatedUnion('type', [
          z.object({
            name:    z.string().describe('Attachment file name (e.g. "ADR-1.md").'),
            type:    z.literal('text').describe('Inline text content stored directly in the attachment.'),
            content: z.string().optional().describe('The inline text content.'),
          }).describe('Inline text attachment.'),
          z.object({
            name:    z.string().describe('Attachment file name (e.g. "blueprint.md").'),
            type:    z.literal('file').describe('Reference to an absolute file path on disk.'),
            content: z.string().optional().describe('Absolute path to the file on disk (e.g. "/home/user/docs/ADR.md").'),
          }).describe('File-path attachment (points to a file on disk).'),
          z.object({
            name:    z.string().describe('Attachment display name (e.g. "PR #42").'),
            type:    z.literal('link').describe('External URL (https://...).'),
            content: z.string().optional().describe('The https:// URL.'),
          }).describe('External URL attachment.'),
        ])
      )
      .optional()
      .describe(
        'Replace the task attachments. An empty array clears all attachments.',
      ),
    dependsOn: z
      .array(z.string())
      .max(20)
      .optional()
      .describe('Replace the task IDs this task depends on. Pass an empty array to clear them. A task with unfinished dependencies is blocked and cannot start a run. Cycles are rejected.'),
    priority: z.enum(['urgent', 'high', 'medium', 'low']).optional().describe('Priority. New issues are medium.'),
    labels: z.array(z.string()).max(20).optional().describe('Labels. Replaces the ones it had.'),
    parentId: z.string().nullable().optional().describe('ID of the epic this issue belongs to, or of the issue this is a sub-task of. null removes it.'),
    dueDate: z.string().nullable().optional().describe('Due date as YYYY-MM-DD. null clears it.'),
    estimate: z.number().nullable().optional().describe('Estimate in points. null clears it.'),
    mode: z
      .enum(['merge', 'replace'])
      .optional()
      .describe(
        'Attachment update mode. `merge` (default) upserts incoming attachments by `name` and keeps the rest. ' +
        'Use `replace` to overwrite the whole array (empty array clears all).',
      ),
    spaceId: spaceIdSchema,
  },
  withTiming('kanban_update_task', async ({ id, title, type, description, assigned, priority, labels, parentId, dueDate, estimate, dependsOn, attachments, mode, spaceId }) => {
    const fields = {};
    if (title       !== undefined) fields.title       = title;
    if (type        !== undefined) fields.type        = type;
    if (description !== undefined) fields.description = description;
    if (assigned    !== undefined) fields.assigned    = assigned;
    if (priority    !== undefined) fields.priority    = priority;
    if (labels      !== undefined) fields.labels      = labels;
    if (parentId    !== undefined) fields.parentId    = parentId;
    if (dueDate     !== undefined) fields.dueDate     = dueDate;
    if (estimate    !== undefined) fields.estimate    = estimate;
    if (dependsOn  !== undefined) fields.dependsOn  = dependsOn;

    let result;
    if (Object.keys(fields).length > 0) {
      result = await updateTask(id, fields, spaceId);
      if (result && result.error) return result;
    }

    if (attachments !== undefined) {
      result = await updateAttachments(id, attachments, spaceId, mode);
    }

    if (result === undefined) {
      return { error: true, code: 'VALIDATION_ERROR', message: 'At least one field or attachments must be provided.' };
    }

    return result;
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_move_task (updated — optional spaceId)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_move_task',
  'Move a task to another status of its space. The defaults are todo, in-progress, in-review and done; a space can have its own. Pass spaceId to target a specific space.',
  {
    id: z.string().describe('The task ID to move.'),
    to: z.string().describe('Status id to move it to.'),
    spaceId: spaceIdSchema,
  },
  withTiming('kanban_move_task', async ({ id, to, spaceId }) => {
    return moveTask(id, to, spaceId);
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_delete_task (updated — optional spaceId)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_delete_task',
  'Permanently delete a task from any column. Pass spaceId to target a specific space.',
  {
    id: z.string().describe('The task ID to delete.'),
    spaceId: spaceIdSchema,
  },
  withTiming('kanban_delete_task', async ({ id, spaceId }) => {
    return deleteTask(id, spaceId);
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_clear_board (updated — optional spaceId)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_clear_board',
  'Delete all tasks from the board, clearing all columns (todo, in-progress, done) of the specified space. Returns the count of deleted tasks. When spaceId is omitted, clears the default space.',
  {
    spaceId: spaceIdSchema,
  },
  withTiming('kanban_clear_board', async ({ spaceId }) => {
    return clearBoard(spaceId);
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_list_spaces (new)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_list_spaces',
  'List all spaces (project boards) available in Prism. Returns an array of space objects with id, name, createdAt, and updatedAt.',
  {},
  withTiming('kanban_list_spaces', async () => {
    return listSpaces();
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_create_space (new)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_create_space',
  'Create a new space (project board) with the given name. Space names must be unique (case-insensitive) and between 1 and 100 characters.',
  {
    name: z.string().describe('Name for the new space (1-100 characters, must be unique).'),
  },
  withTiming('kanban_create_space', async ({ name }) => {
    return createSpace(name);
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_rename_space (new)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_rename_space',
  'Rename an existing space. The new name must be unique (case-insensitive) and between 1 and 100 characters.',
  {
    id:   z.string().describe('The space ID to rename.'),
    name: z.string().describe('New name for the space.'),
  },
  withTiming('kanban_rename_space', async ({ id, name }) => {
    return renameSpace(id, name);
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_delete_space (new)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_delete_space',
  'Permanently delete a space and all its tasks. Cannot delete the last remaining space.',
  {
    id: z.string().describe('The space ID to delete.'),
  },
  withTiming('kanban_delete_space', async ({ id }) => {
    return deleteSpace(id);
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_search_tasks (new — cross-space FTS)
// ---------------------------------------------------------------------------

server.tool(
  'kanban_search_tasks',
  'Search tasks by text across all spaces. ' +
  'Matches against task title and description using full-text search (FTS5, BM25 ranking). ' +
  'Returns results with the task object, spaceId, spaceName, and column for each match. ' +
  'Use this instead of iterating kanban_get_task over all spaces when you do not know the spaceId.',
  {
    q: z
      .string()
      .min(1)
      .describe('Search query (matches title and description).'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe('Maximum number of results to return (1–50). Defaults to 20.'),
  },
  withTiming('kanban_search_tasks', async ({ q, limit }) => {
    return searchTasks({ q, limit });
  })
);

// ---------------------------------------------------------------------------
// Tool: kanban_add_comment
// ---------------------------------------------------------------------------

server.tool(
  'kanban_add_comment',
  'Add a comment to a kanban task. ' +
  "An agent that leaves a question and exits waits for the answer, then runs again with it. " +
  'Use kanban_answer_comment to answer a question.',
  {
    spaceId: requiredSpaceIdSchema,
    taskId:  taskIdSchema.describe('Task ID to comment on.'),
    text:    z.string().describe('Comment body (max 5000 characters).'),
    type:    z
      .enum(['note', 'question', 'answer'])
      .describe(
        "'note' — informational; " +
        "'question' — waits for an answer; " +
        "'answer' — reply to a question (use kanban_answer_comment instead).",
      ),
    author: z
      .string()
      .optional()
      .describe("Author name. Defaults to 'user'."),
    options: z
      .array(z.string())
      .max(10)
      .optional()
      .describe("For a 'question': answers you suggest, so that a person can pick one. When an agent that holds the issue asks, it shows as waiting for them."),
  },
  withTiming('kanban_add_comment', async ({ spaceId, taskId, text, type, author, options }) => {
    return addComment({ spaceId, taskId, text, type, author: author ?? 'user', options });
  }),
);

// ---------------------------------------------------------------------------
// Tool: kanban_answer_comment
// ---------------------------------------------------------------------------

server.tool(
  'kanban_answer_comment',
  'Answer an open question comment on a kanban task. ' +
  'Creates a new answer comment (parentId = commentId) and marks the question as resolved=true. ' +
  'The agent that asked runs again once no question is open.',
  {
    spaceId:   requiredSpaceIdSchema,
    taskId:    taskIdSchema.describe('Task ID that owns the question comment.'),
    commentId: z.string().describe('ID of the question comment to answer.'),
    answer:    z.string().describe('Answer text (max 5000 characters).'),
    author:    z
      .string()
      .optional()
      .describe("Author name. Defaults to 'user'."),
  },
  withTiming('kanban_answer_comment', async ({ spaceId, taskId, commentId, answer, author }) => {
    return answerComment({ spaceId, taskId, commentId, answer, author: author ?? 'user' });
  }),
);

// ---------------------------------------------------------------------------
// Working an issue. The loop of an agent, from any harness:
//   find (kanban_find_issues claimable) -> claim -> report progress -> ask or block ->
//   submit with the pull request. Any of these calls keeps the claim for 30 minutes more.
// ---------------------------------------------------------------------------

const workIdSchema = z.string().describe('The issue id (UUID) or its key, such as WEB-142.');
const workSpaceSchema = z.string().optional().describe('Space id. Defaults to the default space.');

server.tool(
  'kanban_claim_task',
  'Take an issue to work on it: step 1 of the loop find (kanban_find_issues with claimable=true) -> claim -> report progress -> submit. ' +
  'Needs an agent token (PRISM_TOKEN). Moves the issue to In progress and assigns it to the member whose token you use. ' +
  'The claim is a lease of 30 minutes that any call of yours on the issue renews: if you go quiet longer, the issue is free again. ' +
  'Fails with CLAIMED if another agent has it (the error says who), and with NOT_CLAIMABLE if it is done, in review, waits for open issues, or does not allow agents. ' +
  'Claiming again what you hold just renews it.',
  {
    id:     workIdSchema,
    spaceId: workSpaceSchema,
    model:  z.string().optional().describe('The model you run on, to show on the card, such as gpt-5.3-codex.'),
    branch: z.string().optional().describe('The branch you work on.'),
  },
  withTiming('kanban_claim_task', async ({ id, spaceId, model, branch }) => claimTask({ id, spaceId, model, branch }))
);

server.tool(
  'kanban_report_progress',
  'Tell how the work goes, in a line or two: it is kept as a note on the issue and in its history, and keeps your claim alive. Send one when you reach something worth knowing, and at least every 20 minutes while working. Only for an issue you hold.',
  {
    id:     workIdSchema,
    spaceId: workSpaceSchema,
    text:   z.string().describe('What you did or are doing (max 5000 characters).'),
  },
  withTiming('kanban_report_progress', async ({ id, spaceId, text }) => reportProgress({ id, spaceId, text }))
);

server.tool(
  'kanban_block_task',
  'Say that you cannot go on without a person, and why. It shows as blocked until someone answers or calls kanban_unblock_task. To ask something with choices, use kanban_add_comment with type "question" instead: it shows as waiting for them. Only for an issue you hold.',
  {
    id:     workIdSchema,
    spaceId: workSpaceSchema,
    reason: z.string().describe('What blocks you (max 1000 characters).'),
  },
  withTiming('kanban_block_task', async ({ id, spaceId, reason }) => blockTask({ id, spaceId, reason }))
);

server.tool(
  'kanban_unblock_task',
  'Go on after a block, because it is solved. Only for an issue you hold.',
  {
    id:     workIdSchema,
    spaceId: workSpaceSchema,
  },
  withTiming('kanban_unblock_task', async ({ id, spaceId }) => unblockTask({ id, spaceId }))
);

server.tool(
  'kanban_submit_task',
  'Hand in the work: last step of the loop. Give the pull request; the issue moves to In review (if the space has it), the claim ends, and the card keeps who did it. Only for an issue you hold.',
  {
    id:      workIdSchema,
    spaceId: workSpaceSchema,
    prUrl:   z.string().describe('Address of the pull request, http or https.'),
    summary: z.string().optional().describe('What you did, for whoever reviews it (max 5000 characters).'),
  },
  withTiming('kanban_submit_task', async ({ id, spaceId, prUrl, summary }) => submitTask({ id, spaceId, prUrl, summary }))
);

server.tool(
  'kanban_release_task',
  'Let go of an issue without handing it in, when you cannot or should not finish it: it goes back to To do and anyone can take it. Say why. Only for an issue you hold.',
  {
    id:     workIdSchema,
    spaceId: workSpaceSchema,
    reason: z.string().optional().describe('Why you let go (max 1000 characters).'),
  },
  withTiming('kanban_release_task', async ({ id, spaceId, reason }) => releaseTask({ id, spaceId, reason }))
);

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------

const transport = new StdioServerTransport();

log('INFO', `Starting ${SERVER_NAME} v${SERVER_VERSION}`);
log('INFO', `Kanban API URL: ${KANBAN_API_URL}`);
log('INFO', 'Tools registered: kanban_list_tasks, kanban_find_issues, kanban_get_task, kanban_create_task, kanban_update_task, kanban_move_task, kanban_delete_task, kanban_clear_board, kanban_list_spaces, kanban_create_space, kanban_rename_space, kanban_delete_space, kanban_search_tasks, kanban_add_comment, kanban_answer_comment, kanban_claim_task, kanban_report_progress, kanban_block_task, kanban_unblock_task, kanban_submit_task, kanban_release_task');

// What harness runs this: it says so when it connects, and goes with the claim as a hint.
server.server.oninitialized = () => setClientName(server.server.getClientVersion()?.name);

await server.connect(transport);
