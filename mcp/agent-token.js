/**
 * The agent token the MCP server sends: PRISM_TOKEN or, when that is not set, the contents of the
 * file PRISM_TOKEN_FILE names. With the file, a harness's configuration holds only a path, never
 * the token, and each agent can have its own file.
 *
 * Nothing here ever puts the token, or any part of it, in a message.
 */

import { closeSync, constants as fsConstants, fstatSync, openSync, readSync } from 'node:fs';

/** More than any token Prism makes: a file this big is not a token. */
const MAX_TOKEN_FILE_BYTES = 4096;

/**
 * @param {Record<string, string|undefined>} [env]
 * @returns {{ token: string|null, source: 'PRISM_TOKEN'|'PRISM_TOKEN_FILE'|null, warnings: string[], problem: string|null }}
 *   `problem`: why the file gave no token, to tell the agent and its person (no secret in it).
 */
export function readAgentToken(env = process.env) {
  const warnings = [];
  const fromEnv = env.PRISM_TOKEN?.trim();
  const file = env.PRISM_TOKEN_FILE?.trim();
  if (fromEnv) {
    if (file) warnings.push('PRISM_TOKEN and PRISM_TOKEN_FILE are both set: PRISM_TOKEN is used and the file is not read.');
    return { token: fromEnv, source: 'PRISM_TOKEN', warnings, problem: null };
  }
  if (!file) return { token: null, source: null, warnings, problem: null };

  const fail = (why) => ({ token: null, source: null, warnings, problem: `PRISM_TOKEN_FILE ${file} ${why}` });
  let fd;
  try {
    // Without blocking and without following a last link to a pipe or a device: only a file.
    fd = openSync(file, fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0));
  } catch (err) {
    return fail(err.code === 'ENOENT' ? 'does not exist.' : `cannot be read (${err.code ?? err.message}).`);
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) return fail('is not a regular file.');
    // Readable or writable by anyone but its owner: say so, and go on (ssh would refuse; this
    // keeps the agent working while its person fixes the mode).
    if (process.platform !== 'win32' && (stat.mode & 0o077) !== 0) {
      const mode = (stat.mode & 0o777).toString(8).padStart(3, '0');
      warnings.push(`PRISM_TOKEN_FILE ${file} can be read by other users (mode ${mode}). Make it yours alone: chmod 600 ${file}`);
    }
    if (stat.size > MAX_TOKEN_FILE_BYTES) return fail(`is ${stat.size} bytes: it should hold only the token.`);
    const bytes = Buffer.alloc(MAX_TOKEN_FILE_BYTES + 1);
    let length = 0;
    for (let n; length < bytes.length && (n = readSync(fd, bytes, length, bytes.length - length, null)) > 0;) length += n;
    if (length > MAX_TOKEN_FILE_BYTES) return fail('is too big: it should hold only the token.');
    const token = bytes.subarray(0, length).toString('utf8').trim();
    if (!token) return fail('is empty.');
    if (/\s/.test(token)) return fail('holds more than one word: it should hold only the token.');
    return { token, source: 'PRISM_TOKEN_FILE', warnings, problem: null };
  } finally {
    closeSync(fd);
  }
}
