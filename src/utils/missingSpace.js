/**
 * Which space a request is about when it does not say: the only one there is. With several, what
 * creates or clears is refused instead of falling into the default space, where nobody looks for
 * it. Used by the /api/v1/tasks routes and by the MCP server.
 */

'use strict';

/**
 * @param {Array<{ id: string }>} spaces - The ones the caller can reach.
 * @returns {string|null} Its id, or null when there is not exactly one.
 */
function onlySpaceId(spaces) {
  return spaces.length === 1 ? spaces[0].id : null;
}

/**
 * The error for a caller that has to say which: how to say it, and the ids to choose from.
 *
 * @param {Array<{ id: string, name: string, key?: string }>} spaces - The ones the caller can reach.
 * @param {string} how - What to do, in the caller's terms: a parameter or a route.
 * @returns {{ code: 'SPACE_REQUIRED', message: string }}
 */
function spaceRequired(spaces, how) {
  const code = 'SPACE_REQUIRED';
  if (spaces.length === 0) return { code, message: 'Nothing was done: no space was given, and you have access to none.' };
  // Quoted as JSON: people name the spaces, and an agent reads this.
  const list = spaces.map(({ id, name, key }) => `- ${JSON.stringify(id)} is the space ${JSON.stringify(name)}${key ? ` (${key})` : ''}`);
  return { code, message: [`Nothing was done: no space was given, and there are ${spaces.length}. ${how} The spaces are:`, ...list].join('\n') };
}

module.exports = { onlySpaceId, spaceRequired };
