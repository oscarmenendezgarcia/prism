/**
 * Which space a request is about when it does not say: the only one there is. With several, what
 * creates or clears is refused instead of falling into the default space, where nobody looks for
 * it. Used by the /api/v1/tasks routes and by the MCP server.
 */

'use strict';

/**
 * @param {Array<{ id: string, name: string, key?: string }>} spaces - Those whoever asks can reach.
 * @returns {string|null} Its id, or null when it cannot be known.
 */
function onlySpaceId(spaces) {
  return spaces.length === 1 ? spaces[0].id : null;
}

/**
 * What to answer when it cannot be known: how to say it, and the ids to choose from.
 *
 * @param {Array<{ id: string, name: string, key?: string }>} spaces
 * @param {string} how - What to do, in the words of whoever asks: a parameter or a route.
 * @returns {{ code: 'SPACE_REQUIRED', message: string }}
 */
function spaceRequired(spaces, how) {
  // Quoted as JSON: people name the spaces, and an agent reads this.
  const list = spaces.map(({ id, name, key }) => `- ${JSON.stringify(id)} is the space ${JSON.stringify(name)}${key ? ` (${key})` : ''}`);
  return {
    code: 'SPACE_REQUIRED',
    message: [`Nothing was done: no space was given, and there are ${spaces.length}. ${how} The spaces are:`, ...list].join('\n'),
  };
}

module.exports = { onlySpaceId, spaceRequired };
