'use strict';

/**
 * Search handlers — GET /api/v1/tasks/search and GET /api/v1/artifacts/search
 *
 * Search across the spaces of whoever asks: all of them, or those of a token limited to some.
 * What is in any other space is as if it did not exist. Documents are found as in the library of a
 * space (utils/findArtifacts.js). Issues, in two modes:
 *   1. UUID lookup — if q matches a UUID pattern, does a direct ID lookup (O(1)).
 *      FTS5 cannot index UUIDs (tokeniser strips hyphens/hex runs), so a text
 *      search on a UUID would always return 0 results.
 *   2. FTS5 full-text search — for all other queries, uses the tasks_fts index
 *      with BM25 relevance ranking.
 *
 * Query parameters:
 *   q     {string}  required  — Search query (1–200 chars, trimmed).
 *   limit {integer} optional  — Max results to return (1–50, default 20).
 *                               Ignored for UUID lookups (result is 0 or 1).
 *
 * Response shape (200):
 *   { query, count, results: [{ task, spaceId, spaceName, column }] }
 *   { query, count, results: [{ artifact, spaceId, spaceName }] }
 *
 * Error codes:
 *   400 INVALID_QUERY — missing/empty q, or q.length > 200 after trim
 *   400 INVALID_LIMIT — non-numeric or out-of-range limit
 *   405 METHOD_NOT_ALLOWED — handled by router before reaching handler
 */

const { sendJSON, sendError } = require('../utils/http');

const MAX_QUERY_LENGTH = 200;
const DEFAULT_LIMIT    = 20;
const MAX_LIMIT        = 50;
const MIN_LIMIT        = 1;

// UUID v4 canonical form: 8-4-4-4-12 hex digits separated by hyphens.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * What is looked for and how many at most, or null once it has been refused.
 *
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse}  res
 * @returns {{ trimmedQ: string, limit: number }|null}
 */
function readSearch(req, res) {
  const { searchParams } = new URL(req.url, 'http://localhost');
  const refuse = (code, message, suggestion) => {
    sendError(res, 400, code, message, { suggestion });
    return null;
  };

  const trimmedQ = (searchParams.get('q') ?? '').trim();
  if (!trimmedQ) {
    return refuse('INVALID_QUERY', 'Search query is required.', 'Enter at least one character to search (1–200 characters).');
  }
  if (trimmedQ.length > MAX_QUERY_LENGTH) {
    return refuse('INVALID_QUERY', 'Search query is too long.', 'Keep your search to 200 characters or fewer.');
  }

  const limit = Number(searchParams.get('limit') ?? DEFAULT_LIMIT);
  if (!Number.isInteger(limit)) {
    return refuse('INVALID_LIMIT', 'Result limit must be a number.', 'Use a numeric value between 1 and 50.');
  }
  if (limit < MIN_LIMIT || limit > MAX_LIMIT) {
    return refuse('INVALID_LIMIT', 'Result limit is out of range.', 'Use a value between 1 and 50. Defaults to 20 if omitted.');
  }
  return { trimmedQ, limit };
}

/**
 * GET /api/v1/tasks/search?q=<text>&limit=<n>
 *
 * @param {import('http').IncomingMessage}       req
 * @param {import('http').ServerResponse}        res
 * @param {import('../services/store').Store}    store
 * @param {Array<{ id: string, name: string }>}  spaces - The ones whoever asks may know of.
 */
function handleSearchTasks(req, res, store, spaces) {
  const startMs = Date.now();
  const search = readSearch(req, res);
  if (!search) return undefined;
  const { trimmedQ, limit } = search;

  const spaceNames = new Map(spaces.map(({ id, name }) => [id, name]));
  const inReach    = (found) => (found && spaceNames.has(found.spaceId) ? found : null);
  const toResult   = ({ task, spaceId, column }) => ({ task, spaceId, spaceName: spaceNames.get(spaceId), column });

  // Key or UUID shortcut. A key, such as WEB-142, is not a word FTS5 can look for.
  //     If q is a full UUID, skip FTS5 and do a direct ID lookup.
  //     FTS5 tokenises on word boundaries and does not index hyphenated hex runs,
  //     so a UUID query against the FTS index always returns 0 results.
  const foundByKey = inReach(store.getTaskByKey(trimmedQ));
  if (foundByKey || UUID_PATTERN.test(trimmedQ)) {
    const found   = foundByKey ?? inReach(store.getTaskById(trimmedQ));
    const results = found ? [toResult(found)] : [];
    const elapsedMs = Date.now() - startMs;
    console.log(`[search] uuid-lookup q="${trimmedQ}" results=${results.length} elapsed_ms=${elapsedMs}`);
    return sendJSON(res, 200, { query: trimmedQ, count: results.length, results });
  }

  // Execute the FTS5 search. The limit counts only what is in those spaces.
  const results = store.searchAllTasks(trimmedQ, { limit, spaceIds: [...spaceNames.keys()] }).map(toResult);

  const elapsedMs = Date.now() - startMs;
  console.log(`[search] q="${trimmedQ}" limit=${limit} results=${results.length} elapsed_ms=${elapsedMs}`);

  return sendJSON(res, 200, {
    query:   trimmedQ,
    count:   results.length,
    results,
  });
}

/**
 * GET /api/v1/artifacts/search?q=<text>&limit=<n>
 *
 * @param {import('http').IncomingMessage}       req
 * @param {import('http').ServerResponse}        res
 * @param {import('../services/store').Store}    store
 * @param {Array<{ id: string, name: string }>}  spaces - The ones whoever asks may know of.
 */
function handleSearchArtifacts(req, res, store, spaces) {
  const search = readSearch(req, res);
  if (!search) return undefined;
  const { trimmedQ, limit } = search;

  const spaceNames = new Map(spaces.map(({ id, name }) => [id, name]));
  const results = store.artifacts.search(trimmedQ, { limit, spaceIds: [...spaceNames.keys()] })
    .map(({ spaceId, ...artifact }) => ({ artifact, spaceId, spaceName: spaceNames.get(spaceId) }));
  return sendJSON(res, 200, { query: trimmedQ, count: results.length, results });
}

module.exports = { handleSearchArtifacts, handleSearchTasks };
