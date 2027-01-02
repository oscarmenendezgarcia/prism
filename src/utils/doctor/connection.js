'use strict';

/**
 * src/utils/doctor/connection.js — `prism doctor` for an agent: whether the Prism it connects to
 * answers, and what its token is good for there.
 *
 * Nothing here ever puts the token in a result, nor the text of an error of `fetch`, which can
 * quote the header it could not send.
 */

const TIMEOUT_MS = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** From here on, the expiry is a warning: time to make another token. */
const EXPIRES_SOON_DAYS = 14;
/** Names of spaces a line shows before it only counts the rest. */
const SPACES_SHOWN = 8;

const NETWORK_PROBLEMS = {
  ECONNREFUSED: 'nothing is listening there',
  ENOTFOUND:    'that host name does not exist',
  EAI_AGAIN:    'that host name could not be looked up',
  EHOSTUNREACH: 'that host cannot be reached',
  ENETUNREACH:  'that network cannot be reached',
  ECONNRESET:   'the connection was cut',
};

/** @returns {string} Why a request did not get an answer. */
function networkProblem(err) {
  if (err.name === 'TimeoutError') return `no answer in ${TIMEOUT_MS / 1000}s`;
  const code = err.cause?.code;
  return NETWORK_PROBLEMS[code] ?? (code ? `the request failed (${code})` : 'the request failed');
}

/**
 * @param {string} url
 * @param {string|null} token
 * @param {typeof fetch} fetchFn
 * @returns {Promise<{ status: number, json: any, location: string|null } | { problem: string }>}
 */
async function get(url, token, fetchFn) {
  try {
    const res = await fetchFn(url, {
      headers:  token ? { Authorization: `Bearer ${token}` } : {},
      // The MCP server does not follow redirects either.
      redirect: 'manual',
      signal:   AbortSignal.timeout(TIMEOUT_MS),
    });
    // Not JSON is an answer too; one that never ends is not.
    const json = await res.json().catch((err) => {
      if (err.name === 'TimeoutError') throw err;
      return null;
    });
    return { status: res.status, json, location: res.headers.get('location') };
  } catch (err) {
    return { problem: networkProblem(err) };
  }
}

/** Whether Prism answers at this URL. Asked without the token, which only a Prism should get. */
async function checkServer({ apiUrl, fetchFn }) {
  const name = 'prism-server';
  const res = await get(`${apiUrl}/auth/status`, null, fetchFn);
  if (res.problem) return { name, status: 'fail', message: `${apiUrl}: ${res.problem}` };
  if (res.status >= 300 && res.status < 400) {
    return { name, status: 'fail', message: `${apiUrl} redirects${res.location ? ` to ${res.location}` : ''}: use the final URL` };
  }
  if (res.status !== 200 || typeof res.json?.needsSetup !== 'boolean') {
    return { name, status: 'fail', message: `${apiUrl} answers, but not as Prism (HTTP ${res.status})` };
  }
  if (res.json.needsSetup) return { name, status: 'warn', message: `${apiUrl} answers, but it has no accounts yet` };
  return { name, status: 'pass', message: `${apiUrl} answers` };
}

/** Whether there is a token to send, and where it comes from. */
function checkTokenSource({ token, source, warnings, problem }) {
  const name = 'token-source';
  if (problem) return { name, status: 'fail', message: problem };
  if (!token) return { name, status: 'warn', message: 'no token to check: pass --token-file <path>, or set PRISM_TOKEN_FILE' };
  // A header takes nothing else, and `fetch` would quote the token in its error.
  if (!/^[\x21-\x7e]+$/.test(token)) return { name, status: 'fail', message: `what ${source} holds is not a token: it has spaces or other characters no token has` };
  if (warnings.length) return { name, status: 'warn', message: warnings.join(' ') };
  return { name, status: 'pass', message: `read from ${source}` };
}

/** Who the server says the token is. */
function checkToken(res) {
  const name = 'token';
  if (res.problem) return { name, status: 'fail', message: res.problem };
  if (res.status === 401) return { name, status: 'fail', message: 'not valid (HTTP 401): mistyped, expired or revoked. Connect the agent again from Agents & API, in the account menu' };
  if (res.status !== 200 || !res.json?.user) return { name, status: 'fail', message: `not accepted (HTTP ${res.status})` };

  const { user } = res.json;
  if (user.run) return { name, status: 'warn', message: 'valid, but it is the token of a single run, which ends with it' };
  if (!user.agent) return { name, status: 'warn', message: `valid, but it is not an agent token: it acts as ${user.name} and cannot take issues` };
  const who = user.agent.label || `${user.agent.harnessLabel} · ${user.name}`;
  if (user.role === 'viewer') return { name, status: 'warn', message: `valid, ${who}, but it can only read: its member is a viewer` };
  return { name, status: 'pass', message: `valid: ${who}` };
}

function checkTokenExpiry(user, now) {
  const name = 'token-expiry';
  const expiresAt = user.tokenExpiresAt;
  if (expiresAt === undefined) return { name, status: 'warn', message: 'this Prism is older and does not say when it expires' };
  if (expiresAt === null) return { name, status: 'pass', message: 'does not expire' };
  const days = Math.floor((Date.parse(expiresAt) - now) / DAY_MS);
  const left = days < 1 ? 'in less than a day' : `in ${days} day${days === 1 ? '' : 's'}`;
  return { name, status: days < EXPIRES_SOON_DAYS ? 'warn' : 'pass', message: `expires on ${expiresAt.slice(0, 10)} (${left})` };
}

function checkSpaces(res, user) {
  const name = 'spaces';
  if (res.problem) return { name, status: 'fail', message: res.problem };
  if (res.status !== 200 || !Array.isArray(res.json)) return { name, status: 'fail', message: `could not list them (HTTP ${res.status})` };
  const names = res.json.map((space) => space.name);
  if (!names.length) {
    return user.agent?.spaceIds
      ? { name, status: 'fail', message: 'the spaces it was made for are gone: make another token' }
      : { name, status: 'warn', message: 'this Prism has none yet' };
  }
  const shown = names.slice(0, SPACES_SHOWN).join(', ');
  const rest = names.length > SPACES_SHOWN ? ` and ${names.length - SPACES_SHOWN} more` : '';
  const all = user.agent && !user.agent.spaceIds ? 'all, ' : '';
  return { name, status: 'pass', message: `${all}${names.length}: ${shown}${rest}` };
}

/**
 * Every check of a connection, in order. One that needs what an earlier one did not get is left out.
 *
 * @param {object} connection
 * @param {string} connection.apiUrl - The API base, such as http://localhost:3000/api/v1
 * @param {{ token: string|null, source: string|null, warnings: string[], problem: string|null }} connection.credential
 *   What mcp/agent-token.js read.
 * @param {{ fetch?: typeof fetch, now?: number }} [deps] - For tests.
 * @returns {Promise<{ name: string, status: 'pass'|'warn'|'fail', message: string }[]>}
 */
async function checkConnection({ apiUrl, credential }, deps = {}) {
  const fetchFn = deps.fetch ?? globalThis.fetch;
  const server = await checkServer({ apiUrl, fetchFn });
  const source = checkTokenSource(credential);
  const results = [server, source];
  if (server.status === 'fail' || source.status === 'fail' || !credential.token) return results;

  const status = await get(`${apiUrl}/auth/status`, credential.token, fetchFn);
  const token = checkToken(status);
  results.push(token);
  if (token.status === 'fail') return results;

  const { user } = status.json;
  if (!user.run) results.push(checkTokenExpiry(user, deps.now ?? Date.now()));
  results.push(checkSpaces(await get(`${apiUrl}/spaces`, credential.token, fetchFn), user));
  return results;
}

module.exports = { checkConnection };
