/**
 * Prism — where the server may call. A member gives the address of their agent, and this server
 * may reach what they cannot: the services of its own machine and of its network. So Prism only
 * calls public addresses, over https, and besides them the hosts that whoever runs the server
 * lists in PRISM_WEBHOOK_HOSTS («127.0.0.1:8644,agents.lan»), over http too.
 *
 * What counts is the address a name leads to when the call is made (publicLookup), so a name that
 * changes in between leads nowhere.
 */

'use strict';

const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const { splitList } = require('./access');

const URL_MAX = 2048;

const NOT_PUBLIC = new net.BlockList();
// This network, private, shared, loopback, link-local (where clouds keep credentials), reserved, multicast.
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) NOT_PUBLIC.addSubnet(address, prefix, 'ipv4');
// Of what is public in IPv6, what is reserved or carries an IPv4 address inside.
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) NOT_PUBLIC.addSubnet(address, prefix, 'ipv6');
const PUBLIC_IPV6 = new net.BlockList();
PUBLIC_IPV6.addSubnet('2000::', 3, 'ipv6');

/** @param {string} ip */
function isPublicIp(ip) {
  if (net.isIPv4(ip)) return !NOT_PUBLIC.check(ip, 'ipv4');
  return PUBLIC_IPV6.check(ip, 'ipv6') && !NOT_PUBLIC.check(ip, 'ipv6');
}

const isListed = (url, env) => splitList(env.PRISM_WEBHOOK_HOSTS).some((host) => host.toLowerCase() === url.host);

const REFUSED = 'is not a public address. Whoever runs this Prism can allow it in PRISM_WEBHOOK_HOSTS';

const refusal = (message) => Object.assign(new Error(message), { code: 'ADDRESS_REFUSED' });

/** What the DNS says of a name that leads nowhere. Any other error is of the DNS itself. */
const LEADS_NOWHERE = new Set(['ENOTFOUND', 'ENODATA']);

/**
 * Where a name leads. Asked of the DNS, with a limit: dns.lookup has none, and a name that never
 * answers would keep the threads that also check passwords. Fails if the DNS did not answer.
 */
async function addressesOf(hostname) {
  const resolver = new dns.promises.Resolver({ timeout: 2000, tries: 2 });
  const answers = await Promise.allSettled([resolver.resolve4(hostname), resolver.resolve6(hostname)]);
  const addresses = answers.flatMap(({ value = [] }, i) => value.map((address) => ({ address, family: i === 0 ? 4 : 6 })));
  const failed = answers.find(({ reason }) => reason && !LEADS_NOWHERE.has(reason.code));
  if (!addresses.length && failed) throw failed.reason;
  return addresses;
}

/**
 * The lookup of a call: fails unless the name leads to public addresses alone. It does not say
 * whether it leads elsewhere or nowhere: that would tell the names of this network.
 */
function publicLookup(hostname, options, callback) {
  addressesOf(hostname).then((addresses) => {
    if (!addresses.length || !addresses.every(({ address }) => isPublicIp(address))) {
      return callback(refusal(`${hostname} ${REFUSED}.`));
    }
    return options.all ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family);
  }, callback);
}

/**
 * How to call an address, or why Prism does not.
 *
 * @param {string} address
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{ url: URL, lookup?: Function }|{ problem: string }} lookup, for the request: none for a listed host.
 */
function callable(address, env = process.env) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return { problem: 'url must be a valid address.' };
  }
  if (address.length > URL_MAX) return { problem: `url must not exceed ${URL_MAX} characters.` };
  if (!['http:', 'https:'].includes(url.protocol)) return { problem: 'url must start with https://.' };
  if (url.username || url.password) return { problem: 'url must not carry a user or a password: the key goes in key.' };
  if (isListed(url, env)) return { url };
  const ip = url.hostname.replace(/^\[|\]$/g, '');
  // A name is looked up when it is called, but an address written as such is not.
  if (net.isIP(ip) && !isPublicIp(ip)) return { problem: `${url.host} ${REFUSED}.` };
  if (url.protocol !== 'https:') return { problem: `url must start with https://: the key would travel in the open. ${url.host} can go over http if whoever runs this Prism lists it in PRISM_WEBHOOK_HOSTS.` };
  return { url, lookup: publicLookup };
}

/**
 * Why Prism would not call an address, looking its name up too: said when it is given, not on the first call.
 *
 * @returns {Promise<string|null>}
 */
async function addressProblem(address, env = process.env) {
  const { url, lookup, problem } = callable(address, env);
  if (problem || !lookup || net.isIP(url.hostname.replace(/^\[|\]$/g, ''))) return problem ?? null;
  return new Promise((resolve) => {
    lookup(url.hostname, {}, (err) => resolve(err ? `${url.hostname} ${REFUSED}.` : null));
  });
}

/**
 * Make a call. Only the status of the answer is read, and a redirect is not followed.
 *
 * @param {string} address
 * @param {{ headers: object, body: string|Buffer, signal: AbortSignal }} options
 * @returns {Promise<number>} Fails without an answer: with ADDRESS_REFUSED if Prism does not call there.
 */
async function post(address, { headers, body, signal }) {
  const { url, lookup, problem } = callable(address);
  if (problem) throw refusal(problem);
  const { request } = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = request(url, { method: 'POST', headers, lookup, agent: false, signal }, (res) => {
      res.destroy();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.end(body);
  });
}

module.exports = { addressProblem, callable, isPublicIp, post };
