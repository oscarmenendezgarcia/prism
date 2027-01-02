/**
 * Prism — what each role may do, for every route, in one place.
 *
 * What is not listed is decided by the method: anyone signed in can read, and only an admin
 * can change. So a new route that writes is closed until someone opens it here.
 */

'use strict';

const RANK = { viewer: 0, member: 1, admin: 2 };

const TASKS = '/api/v1(?:/spaces/[^/]+)?/tasks';
const ISSUE = `${TASKS}/[^/]+`;
const ARTIFACT = /^\/api\/v1\/spaces\/[^/]+\/artifacts\/[^/]+$/;
/** What a browser says of a video or a sound, which the server cannot open. */
const TOLD = /^\/api\/v1\/spaces\/[^/]+\/artifacts\/[^/]+\/(?:picture|wave)$/;

/** [methods, path, the least role that may]. The first that matches decides. */
const RULES = [
  ['POST',           /^\/api\/v1\/tokens$/, 'viewer'],
  // Their own, for anyone. What a filter of the team needs, the handler asks.
  ['POST',           /^\/api\/v1\/spaces\/[^/]+\/filters$/, 'viewer'],
  ['PUT DELETE',     /^\/api\/v1\/spaces\/[^/]+\/filters\/[^/]+$/, 'viewer'],
  ['PATCH DELETE',   /^\/api\/v1\/tokens\/[^/]+$/, 'viewer'],
  // A link that connects an agent of theirs. Only signed in, as all of this.
  ['POST',           /^\/api\/v1\/agent-links$/, 'member'],
  ['PATCH',          /^\/api\/v1\/agent-links\/[^/]+$/, 'member'],
  // Where to call an agent of theirs. Only signed in: no token gets to this (ACCOUNT_ROUTES).
  ['PUT',            /^\/api\/v1\/tokens\/[^/]+\/webhook$/, 'member'],
  ['DELETE',         /^\/api\/v1\/tokens\/[^/]+\/webhook$/, 'viewer'],
  // Their own phone, told what their bell says. Only signed in, as above: it belongs to that session.
  ['PUT',            /^\/api\/v1\/push$/, 'viewer'],
  ['GET',            /^\/api\/v1\/runs\/[^/]+\/(diff|log)$/, 'member'],
  // What people corrected of agents, across every space.
  ['GET',            /^\/api\/v1\/history\/corrections$/, 'admin'],
  ['DELETE',         new RegExp(`^${TASKS}$`), 'admin'],
  ['POST',           new RegExp(`^${TASKS}$`), 'member'],
  ['PATCH',          new RegExp(`^${TASKS}/rank$`), 'member'],
  ['PATCH',          new RegExp(`^${TASKS}/bulk$`), 'member'],
  ['PUT DELETE',     new RegExp(`^${ISSUE}$`), 'member'],
  ['PUT',            new RegExp(`^${ISSUE}/move$`), 'member'],
  ['PATCH',          new RegExp(`^${ISSUE}/rank$`), 'member'],
  ['PUT PATCH',      new RegExp(`^${ISSUE}/attachments$`), 'member'],
  ['POST',           new RegExp(`^${ISSUE}/comments$`), 'member'],
  ['PATCH',          new RegExp(`^${ISSUE}/comments/[^/]+$`), 'member'],
  ['POST',           new RegExp(`^${ISSUE}/(run|request-changes|close|pr)$`), 'member'],
  // What an agent does on an issue it takes, and the answer of whoever an issue waits for.
  ['POST',           new RegExp(`^${ISSUE}/(claim|progress|block|submit|answer)$`), 'member'],
  ['DELETE',         new RegExp(`^${ISSUE}/claim$`), 'member'],
  ['POST',           /^\/api\/v1\/runs\/[^/]+\/(stop|resume)$/, 'member'],
  // Uploading a document to a space, and deleting it: whose it is, the handler asks.
  ['POST',           /^\/api\/v1\/spaces\/[^/]+\/artifacts$/, 'member'],
  ['DELETE',         ARTIFACT, 'member'],
  // The frame a video is known by, and the wave of a sound, which a browser takes. Only for one that has none: the service says so.
  ['PUT',            TOLD, 'member'],
  // The ⌘K bar: whoever edits issues asks its model, and says what became of the suggestion.
  // It writes to its log. Not for agent tokens, which never get there (AGENT_WRITES).
  ['POST',           /^\/api\/v1\/command-bar\/interpret(?:\/[^/]+\/verdict)?$/, 'member'],
];

/**
 * What an agent may do with the token of its run: read the space it works in, and comment on
 * and update its own issue. Nothing about accounts, other spaces or the server.
 *
 * @param {{ spaceId: string, taskId: string, taskKey: string|null }} run
 * @param {string} method
 * @param {string} urlPath
 * @returns {boolean}
 */
function runMayRequest(run, method, urlPath) {
  // The legacy routes are the default space, except a search, which covers them all.
  if (urlPath === '/api/v1/tasks/search') return false;
  const path = urlPath.replace(/^\/api\/v1\/tasks(?=\/|$)/, '/api/v1/spaces/default/tasks');
  const space = `/api/v1/spaces/${run.spaceId}`;
  const own = [run.taskId, run.taskKey].filter(Boolean).some((ref) => path === `${space}/tasks/${ref}` || path.startsWith(`${space}/tasks/${ref}/`));

  if (method === 'GET') {
    // The rules every agent follows: the MCP server of a run asks for them as any other.
    if (path === '/api/v1/agent-instructions') return true;
    if (path.startsWith(`${space}/artifacts`)) return /^\/artifacts(?:\/[^/]+(?:\/(?:content|text))?)?$/.test(path.slice(space.length));
    return path === '/api/v1/spaces' || path === space || path === `${space}/board` || path === `${space}/issues` || path === `${space}/issues/labels` || path === `${space}/filters` || path === `${space}/tasks` || path.startsWith(`${space}/tasks/`);
  }
  if (!own) return false;
  const rest = path.slice(path.indexOf('/tasks/') + '/tasks/'.length).split('/').slice(1).join('/');
  if (method === 'PUT') return rest === '';
  if (method === 'POST') return rest === 'comments';
  if (method === 'PATCH') return rest === 'attachments' || /^comments\/[^/]+$/.test(rest);
  return false;
}

const AGENT_SPACE = '/api/v1/spaces/([^/]+)';
const AGENT_READS = [
  /^\/api\/v1\/spaces$/,
  new RegExp(`^${AGENT_SPACE}(?:/(?:board|issues|issues/labels|filters))?$`),
  new RegExp(`^${AGENT_SPACE}/tasks(?:/.*)?$`),
  new RegExp(`^${AGENT_SPACE}/artifacts(?:/[^/]+(?:/(?:content|text))?)?$`),
  /^\/api\/v1\/issues\/[^/]+$/,
  // Of every space of the token, as the search of issues (handlers/search.js).
  /^\/api\/v1\/artifacts\/search$/,
  /^\/api\/v1\/(?:worker-harnesses|auth\/status|agent-instructions|waiting)$/,
];
const AGENT_WRITES = [
  ['POST',      new RegExp(`^${AGENT_SPACE}/tasks$`)],
  ['PUT',       new RegExp(`^${AGENT_SPACE}/tasks/[^/]+(?:/move)?$`)],
  ['PUT PATCH', new RegExp(`^${AGENT_SPACE}/tasks/[^/]+/attachments$`)],
  ['POST',      new RegExp(`^${AGENT_SPACE}/tasks/[^/]+/comments$`)],
  ['PATCH',     new RegExp(`^${AGENT_SPACE}/tasks/[^/]+/comments/[^/]+$`)],
  ['POST',      new RegExp(`^${AGENT_SPACE}/tasks/[^/]+/(?:claim|progress|block|submit|answer)$`)],
  ['DELETE',    new RegExp(`^${AGENT_SPACE}/tasks/[^/]+/claim$`)],
  ['POST',      new RegExp(`^${AGENT_SPACE}/artifacts$`)],
];

/**
 * What an agent token may do: what a member does on the issues of its spaces, except
 * deleting issues or spaces, clearing a board, and anything about accounts or settings.
 * A token of a viewer's can still only read.
 *
 * @param {{ role: string, agent: { spaceIds: string[]|null } }} user
 * @param {string} method
 * @param {string} urlPath
 * @returns {boolean}
 */
function agentMayRequest(user, method, urlPath) {
  const path = urlPath.replace(/^\/api\/v1\/tasks(?=\/|$)/, '/api/v1/spaces/default/tasks');
  const { spaceIds } = user.agent;
  const space = new RegExp(`^${AGENT_SPACE}`).exec(path)?.[1];
  // This search is not of the default space: it covers every space of the token (handlers/search.js).
  if (urlPath === '/api/v1/tasks/search') return method === 'GET';
  if (space && spaceIds && !spaceIds.includes(space)) return false;
  if (method === 'GET' || method === 'HEAD') return AGENT_READS.some((route) => route.test(path));
  if (RANK[user.role] < RANK.member) return false;
  return AGENT_WRITES.some(([methods, route]) => methods.split(' ').includes(method) && route.test(path));
}

/** With a token, nothing that gives more access: only someone signed in manages accounts. */
const ACCOUNT_ROUTES = /^\/api\/v1\/(tokens|agent-links|invites|assignees|users\/|push)/;

/**
 * @param {string} method
 * @param {string} urlPath
 * @returns {'viewer'|'member'|'admin'}
 */
function leastRole(method, urlPath) {
  for (const [methods, path, role] of RULES) {
    if (methods.split(' ').includes(method) && path.test(urlPath)) return role;
  }
  return method === 'GET' || method === 'HEAD' ? 'viewer' : 'admin';
}

/**
 * @param {{ role: string }} user
 * @param {string} method
 * @param {string} urlPath
 * @returns {boolean}
 */
function mayRequest(user, method, urlPath) {
  if (user.run) return runMayRequest(user.run, method, urlPath);
  if (user.agent) return agentMayRequest(user, method, urlPath);
  // Whatever a viewer may write of their own, a token for reading may not.
  if (user.readOnly && method !== 'GET' && method !== 'HEAD') return false;
  if (user.viaToken && ACCOUNT_ROUTES.test(urlPath)) return false;
  // Nor deletes a document, which does not come back: an agent may be using the token of its person.
  if (user.viaToken && method === 'DELETE' && ARTIFACT.test(urlPath)) return false;
  // Nor says what a video looks like, or how a sound goes: a browser that has it open does.
  if (user.viaToken && method === 'PUT' && TOLD.test(urlPath)) return false;
  return RANK[user.role] >= RANK[leastRole(method, urlPath)];
}

const EDITS = ['POST', 'PUT', 'PATCH'];

/**
 * When one method that sends a body is refused, the others that this user may send to the same
 * path: a `POST …/move` from an agent is refused, and `PUT` is the one that moves. Never about
 * DELETE, either way: nothing else stands in for it, and it stands in for nothing.
 *
 * @param {object} user
 * @param {string} method - The one refused.
 * @param {string} urlPath
 * @returns {string[]}
 */
function otherWritesAllowed(user, method, urlPath) {
  if (!EDITS.includes(method)) return [];
  return EDITS.filter((other) => other !== method && mayRequest(user, other, urlPath));
}

module.exports = { agentMayRequest, leastRole, mayRequest, otherWritesAllowed, runMayRequest };
