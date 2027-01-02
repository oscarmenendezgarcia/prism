'use strict';

/**
 * bin/join.js — `prism connect "https://<prism>/c#<code>"`, the line Prism gives to connect an agent.
 *
 * It finds the agent of this folder, or the one that runs it, changes the link for its key and
 * writes its configuration, with the writers of bin/connect.js. All that can fail on this
 * computer is tried before the link is used, which works once.
 *
 *   ~/.config/prism/<agent>-<folder>-<hash>.token   its key, for this person alone to read
 *   ~/.local/share/prism/mcp/prism-mcp.mjs          the MCP server, in one file (bin/build-mcp.js)
 *
 * The code goes after the #, which no request carries, and is sent in a body. Neither it nor a key
 * is ever printed. What a server answers is not either, but for the name of a person, made plain:
 * an agent may be reading. It only talks to the address of the link.
 */

const crypto = require('crypto');
const fs     = require('fs');
const os     = require('os');
const path   = require('path');
const readline = require('readline/promises');

const connect = require('./connect.js');
const { plainLine } = require('../src/utils/plainText.js');

const FIRST_JOB = 'Look at Prism and tell me which issue you would take first.';
const TIMEOUT_MS = 10_000;
const CODE = /^[\w-]{22}$/;
const KEY = /^prism_[\w-]{20,200}$/;
const NOT_USED_UP = 'Nothing was used up: run this again.';

/** What each answer of Prism means, in our own words. */
const REFUSED = {
  LINK_UNKNOWN: 'This link is not one of this Prism. Check that you copied all of it.',
  LINK_USED:    'This link was already used. Make a new one in Prism.',
  LINK_EXPIRED: 'This link has expired. Make a new one in Prism.',
  TOO_MANY_ATTEMPTS: 'Too many wrong links from here. Try again in an hour.',
};

/** What stops it, said to the person. */
class Stop extends Error {}

/** Why something failed. It may name a folder, which somebody else may have named. */
const whyOf = (err) => plainLine(err.message, 500);

const folderTarget = (cwd) => ({ place: fs.realpathSync(cwd), folder: path.basename(cwd) });

/**
 * The agents it connects. `inside`: what each sets for the commands it runs. `target`: where this
 * one is, and how its configuration is written.
 */
const AGENTS = {
  'claude-code': {
    label: 'Claude Code', command: 'claude', inside: ['CLAUDECODE'], ofFolder: true,
    target({ cwd, home }) {
      const place = connect.claudeProjectKey(cwd);
      return { place, folder: path.basename(place), write: (change) => connect.writeClaude({ home, cwd, ...change }) };
    },
  },
  codex: {
    label: 'Codex', command: 'codex', inside: ['CODEX_SANDBOX', 'CODEX_SANDBOX_NETWORK_DISABLED', 'CODEX_THREAD_ID'], ofFolder: true, asksTrust: true,
    target({ cwd, home, env }) {
      const file = connect.codexConfig({ scope: 'project', cwd, home, env });
      return { ...folderTarget(cwd), write: (change) => connect.writeCodex({ file, ...change }) };
    },
  },
  pi: {
    label: 'pi', command: 'pi', inside: ['PI_CODING_AGENT'], ofFolder: true, asksTrust: true,
    target: ({ cwd }) => ({ ...folderTarget(cwd), write: (change) => connect.writePi({ cwd, ...change }) }),
  },
  hermes: {
    label: 'Hermes', command: 'hermes', inside: ['HERMES_SESSION_ID'],
    target({ home, env, profile }) {
      const hermesDir = hermesAgent({ home, env, profile });
      return { place: hermesDir, folder: path.basename(hermesDir).replace(/^\./, ''), write: (change) => connect.writeHermes({ hermesDir, ...change }) };
    },
  },
};

/** ~/.hermes is shared by every Hermes agent of a person, unless there is only that one. */
function hermesAgent({ home, env, profile }) {
  const shared = path.join(home, '.hermes');
  let profiles = [];
  try { profiles = fs.readdirSync(path.join(shared, 'profiles')); } catch { /* it has none */ }
  const named = profile || (env.HERMES_HOME?.trim() && path.resolve(env.HERMES_HOME) !== shared);
  if (!named && !profiles.length && fs.existsSync(shared)) return shared;
  return connect.hermesHome({ profile, env, home });
}

/** @returns {{ origin: string, code: string, host: string }} */
function readLink(link) {
  let url;
  try { url = new URL(link); } catch { throw new Stop('Give it the link that Prism shows: prism connect "<link>"'); }
  const code = url.hash.slice(1);
  if (!/^https?:$/.test(url.protocol) || url.username || url.pathname !== '/c' || !CODE.test(code)) {
    throw new Stop('That is not a link to connect an agent. Copy all of it from Prism, with its quotes.');
  }
  return { origin: url.origin, host: url.host, code };
}

/** @returns {Promise<{ status: number, json: any }>} Throws if there is no answer. */
async function request(origin, route, { body, token } = {}) {
  const res = await fetch(`${origin}/api/v1${route}`, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

/** What Prism answers about a link, or why it does not work. */
async function askPrism({ origin, host }, route, body) {
  const { status, json } = await request(origin, `/agent-links/${route}`, { body });
  if (status === 200 && json) return json;
  const code = json?.error?.code;
  throw new Stop(Object.hasOwn(REFUSED, code ?? '') ? REFUSED[code] : `${host} does not answer as a Prism that connects agents this way. It may need an update.`);
}

/** Whose link it is. */
async function lookAt(link) {
  let answer;
  try {
    answer = await askPrism(link, 'look', { code: link.code });
  } catch (err) {
    if (err instanceof Stop) throw err;
    throw new Stop(`Cannot reach ${link.host} from this computer${err.cause?.code ? ` (${err.cause.code})` : ''}.\nCheck that it opens in a browser here. ${NOT_USED_UP}`);
  }
  return plainLine(answer.person, 50) || 'someone';
}

function isInstalled(command, env) {
  const names = process.platform === 'win32' ? [`${command}.cmd`, `${command}.exe`] : [command];
  return (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean).some((dir) => names.some((name) => {
    try {
      fs.accessSync(path.join(dir, name), fs.constants.X_OK);
      return fs.statSync(path.join(dir, name)).isFile();
    } catch { return false; }
  }));
}

const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/** The agent that runs this; if none does, those of this computer that its person wants. */
async function chooseAgents({ env, home, cwd, ask, profile }) {
  const ids = Object.keys(AGENTS);
  const inside = ids.filter((id) => AGENTS[id].inside.some((name) => env[name]));
  const found = inside.length ? inside : ids.filter((id) => isInstalled(AGENTS[id].command, env));
  if (!found.length) {
    throw new Stop(`No agent found here. Prism connects Claude Code, Codex, pi and Hermes.\nInstall one and run this again. Nothing was used up.`);
  }
  const ready = [];
  const not = [];
  for (const id of found) {
    try {
      // There, Codex and pi have what is for every folder; Claude Code, run from there, a project like any other.
      if (AGENTS[id].ofFolder && (!inside.length || AGENTS[id].asksTrust) && fs.realpathSync(cwd) === fs.realpathSync(home)) throw new Error('this is your home folder. Go to the one where the agent works.');
      ready.push({ id, ...AGENTS[id], ...AGENTS[id].target({ env, home, cwd, profile }) });
    } catch (err) {
      not.push(`${AGENTS[id].label}: ${whyOf(err)}`);
    }
  }
  if (!ready.length) throw new Stop(`${not.join('\n')}\n${NOT_USED_UP}`);
  if (ready.length === 1) return { chosen: ready, not };
  const names = listed(ready.map((agent) => agent.label));
  if (!ask) throw new Stop(`There is more than one agent here: ${names}. Run this in a terminal, to choose.\nNothing was used up.`);
  if (await ask(`Found ${names}. Connect ${ready.length === 2 ? 'both' : 'all'}?`, true)) return { chosen: ready, not };
  const chosen = [];
  for (const agent of ready) if (await ask(`Connect ${agent.label}?`, false)) chosen.push(agent);
  return { chosen, not };
}

/** Leaves the MCP server on this computer. @returns {string} Its file. */
function installServer({ packageRoot, home }) {
  const from = path.join(packageRoot, 'mcp', 'standalone');
  const to = path.join(home, '.local', 'share', 'prism');
  const server = path.join('mcp', 'prism-mcp.mjs');
  if (!fs.existsSync(path.join(from, server))) throw new Stop('This copy of Prism came without its MCP server. Run the line as Prism gives it, with npx.\nNothing was used up.');
  for (const file of ['package.json', 'agent-instructions.md', server]) connect.atomicWrite(path.join(to, file), fs.readFileSync(path.join(from, file), 'utf8'), 0o644);
  return path.join(to, server);
}

/** The file of the key of an agent in a place, for one Prism: its old key is never sent to another. */
function keyFile({ home, origin, id, place, folder }) {
  const hash = crypto.createHash('sha256').update([origin, id, place].join('\0')).digest('hex').slice(0, 32);
  const name = folder.replace(/[^\w.-]+/g, '-').slice(0, 40);
  return path.join(home, '.config', 'prism', `${id}-${name}-${hash}.token`);
}

function readKey(file) {
  try {
    const key = fs.readFileSync(file, 'utf8').trim();
    return KEY.test(key) ? key : undefined;
  } catch { return undefined; }
}

/** All that can go wrong here, before the link is used. Leaves out whom its person does not want to change. */
async function prepare(agents, { origin, host, home, packageRoot, nodePath, ask }) {
  const server = installServer({ packageRoot, home });
  fs.mkdirSync(path.join(home, '.config', 'prism'), { recursive: true, mode: 0o700 });
  fs.accessSync(path.join(home, '.config', 'prism'), fs.constants.W_OK);
  const ready = [];
  for (const agent of agents) {
    const file = keyFile({ home, origin, ...agent });
    const change = { name: connect.DEFAULT_NAME, entry: { command: nodePath, args: [server], env: { PRISM_TOKEN_FILE: file, KANBAN_API_URL: connect.mcpApiUrl(origin) } } };
    const { was } = agent.write({ ...change, dry: true });
    const other = was && originOf(was) !== origin ? plainLine(originOf(was), 100) : null;
    if (other && !ask) throw new Stop(`${agent.label} is already connected here to ${other}. To change it to ${host}, run this in a terminal.\nNothing was used up.`);
    if (other && !await ask(`${agent.label} is already connected here to ${other}. Change it to ${host}?`, false)) continue;
    ready.push({ ...agent, file, configure: () => agent.write(change) });
  }
  return ready;
}

function originOf(url) {
  // What is not an address was written by who knows who, and an agent may be reading.
  try { return new URL(url).origin; } catch { return 'another address'; }
}

/** Whether Prism takes a key. Asked again if the answer is lost; null if none comes. */
async function takesKey(origin, key) {
  for (let tries = 0; tries < 3; tries++) {
    if (tries) await new Promise((resolve) => setTimeout(resolve, 500));
    const { status, json } = await request(origin, '/auth/status', { token: key }).catch(() => ({}));
    if (status === 200 && json) return Boolean(json.user?.agent);
    if (status === 401 || status === 403) return false;
  }
  return null;
}

const freshFile = (file) => `${file}.new`;

/**
 * Its key and its configuration, once Prism has taken the key. Until then the agent has what it had.
 * If no answer comes, the key stays aside: the next time it shows that Prism knows this agent.
 */
async function finish({ file, configure }, key, origin) {
  const fresh = freshFile(file);
  fs.rmSync(fresh, { force: true });
  fs.writeFileSync(fresh, `${key}\n`, { mode: 0o600, flag: 'wx' });
  const taken = await takesKey(origin, key);
  if (taken === null) throw new Error('Prism stopped answering.');
  if (!taken) {
    fs.rmSync(fresh);
    throw new Error('Prism did not take its key.');
  }
  fs.renameSync(fresh, file);
  configure();
}

const shortPath = (file, home) => plainLine(file === home || file.startsWith(home + path.sep) ? `~${file.slice(home.length)}` : file);

/**
 * @param {object} flags
 * @param {string} flags.positional   the link
 * @param {string} [flags.profile]    hermes: which
 * Injectable for tests: homedir, cwd, env, packageRoot, nodePath, hostname, log, ask (null: nobody to ask).
 * @returns {Promise<number>} The exit code.
 */
async function run(flags = {}) {
  const home = flags.homedir || os.homedir();
  const cwd  = flags.cwd || process.cwd();
  const env  = flags.env || process.env;
  const log  = flags.log || ((text) => console.log(text));
  const ask  = flags.ask !== undefined ? flags.ask : process.stdin.isTTY && process.stdout.isTTY ? askInTerminal : null;
  const say  = (text = '') => log(text && text.split('\n').map((line) => `  ${line}`).join('\n'));
  const fail = (text) => log(`  ✗ ${text.split('\n').join('\n    ')}`);
  try {
    const link = readLink(flags.positional ?? '');
    const person = await lookAt(link);
    say(`Prism at ${link.host}, as ${person}`);
    const { chosen, not } = await chooseAgents({ env, home, cwd, ask, profile: flags.profile });
    for (const why of not) say(`Left out ${why}`);
    const agents = await prepare(chosen, {
      ...link, home, ask, packageRoot: flags.packageRoot || path.resolve(__dirname, '..'), nodePath: flags.nodePath || process.execPath,
    }).catch((err) => { throw err instanceof Stop ? err : new Stop(`${whyOf(err)}\n${NOT_USED_UP}`); });
    if (!agents.length) { say('Nothing was changed, and the link still works.'); return 0; }

    const keys = await askPrism(link, 'use', {
      code: link.code, computer: (flags.hostname || os.hostname()).replace(/\.(local|lan|home)$/i, ''),
      agents: agents.map(({ id, folder, file }) => ({ harness: id, folder, keys: [freshFile(file), file].map(readKey).filter(Boolean) })),
    }).catch((err) => { throw err instanceof Stop ? err : new Stop('The connection was cut halfway. Make a new link in Prism and run that one.'); });

    const done = [];
    for (const agent of agents) {
      const key = Array.isArray(keys.agents) ? keys.agents.find((k) => k?.harness === agent.id)?.token : null;
      try {
        if (!KEY.test(key ?? '')) throw new Error('Prism gave no key for it.');
        await finish(agent, key, link.origin);
        say(`✓ ${agent.label} connected`);
        done.push(agent);
      } catch (err) {
        fail(`${agent.label} is not connected: ${whyOf(err)}\nMake a new link in Prism and run that one.`);
      }
    }
    if (done.length) {
      say();
      say(`Close your agent, open it again${done.some((agent) => agent.ofFolder) ? ` in ${shortPath(cwd, home)}` : ''} and ask it:`);
      say(`  ${FIRST_JOB}`);
      const wary = done.filter((agent) => agent.asksTrust).map((agent) => agent.label);
      if (wary.length) say(`${listed(wary)} will ask if you trust this folder. Say yes, or it will not see Prism.`);
    }
    return done.length === agents.length ? 0 : 1;
  } catch (err) {
    if (!(err instanceof Stop)) throw err;
    fail(err.message);
    return 1;
  }
}

/** @returns {Promise<boolean>} */
async function askInTerminal(question, byDefault) {
  const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await terminal.question(`  ${question} ${byDefault ? '[Y/n]' : '[y/N]'} `)).trim().toLowerCase();
    return answer ? answer.startsWith('y') : byDefault;
  } finally {
    terminal.close();
  }
}

module.exports = { run };
