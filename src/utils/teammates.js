/**
 * Prism — who on the team an issue can wait for, by the name a person or an agent writes.
 */

'use strict';

/** Nobody: what an agent waits for, in place of a member, when something has to finish. No member can be called so. */
const PROCESS = Object.freeze({ id: null, name: 'process' });

/** A name as it is compared: «pigmalion» is Pigmalión. */
const plain = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

const isProcess = (name) => plain(name) === PROCESS.name;

/**
 * Whether what waits for someone in this space reaches them: they can change issues, and, if
 * they work through agents, some agent of theirs sees the space. An admin sees them all.
 */
function reaches(accounts, user, spaceId) {
  if (!user.active || user.role === 'viewer') return false;
  if (user.role === 'admin') return true;
  const agents = accounts.listApiTokens(user.id).filter((token) => token.kind === 'agent');
  return agents.length === 0 || agents.some((token) => !token.spaceIds || token.spaceIds.includes(spaceId));
}

/**
 * @param {object} accounts
 * @param {string} spaceId
 * @param {string} name
 * @returns {{ member: { id: string, name: string } } | { problem: string }}
 */
function findTeammate(accounts, spaceId, name) {
  const team = accounts.listUsers();
  const named = team.filter((user) => plain(user.name) === plain(name));
  const found = named.filter((user) => reaches(accounts, user, spaceId));
  if (found.length === 1) return { member: { id: found[0].id, name: found[0].name } };
  const options = team.filter((user) => reaches(accounts, user, spaceId)).map((user) => user.name).join(', ');
  const why = found.length > 1 ? `Several people are called '${name}'`
    : named.length > 0 ? `${named[0].name} cannot work on this space`
      : `'${name}' is not on the team`;
  return { problem: `${why}. Nothing was done. Use one of: ${options}.` };
}

module.exports = { PROCESS, isProcess, findTeammate };
