/**
 * Prism — a message to a browser: encrypted for it alone (RFC 8291, over RFC 8188) and signed by this
 * server (VAPID, RFC 8292).
 */

'use strict';

const crypto = require('node:crypto');
const { homepage } = require('../../package.json');

const CURVE = 'prime256v1';
/** A point of the curve, uncompressed. */
const POINT_BYTES = 65;
/** What a browser gives, in base64url: a point, and a secret of 16 bytes. */
const POINT = /^[\w-]{87}$/;
const SECRET = /^[\w-]{22}$/;
/** Of the one record a message goes in (RFC 8291 §4). */
const RECORD_BYTES = 4096;
/** How long a signature is good for. Up to a day is allowed. */
const SIGNED_FOR_S = 12 * 60 * 60;

const base64url = (value) => Buffer.from(value).toString('base64url');
const hkdf = (secret, salt, info, length) => Buffer.from(crypto.hkdfSync('sha256', secret, salt, info, length));

/** @returns {string} The key a server signs with, to keep. */
const newServerKey = () => crypto.generateKeyPairSync('ec', { namedCurve: CURVE }).privateKey.export({ type: 'pkcs8', format: 'pem' });

/** What a browser subscribes with, so that only this server can write to it: its point, the end of what is exported. */
const publicKeyOf = (serverKey) => base64url(crypto.createPublicKey(serverKey).export({ type: 'spki', format: 'der' }).subarray(-POINT_BYTES));

/** Whether a browser could have made these. */
function areKeys({ p256dh, auth }) {
  if (!POINT.test(p256dh) || !SECRET.test(auth)) return false;
  try {
    crypto.ECDH.convertKey(p256dh, CURVE, 'base64url');
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} text
 * @param {{ p256dh: string, auth: string }} keys - Of the browser it is for.
 * @returns {Buffer} As «aes128gcm».
 */
function encrypt(text, { p256dh, auth }) {
  const theirs = Buffer.from(p256dh, 'base64url');
  const pair = crypto.createECDH(CURVE);
  const ours = pair.generateKeys();
  const salt = crypto.randomBytes(16);
  const secret = hkdf(pair.computeSecret(theirs), Buffer.from(auth, 'base64url'), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, ours]), 32);
  const cipher = crypto.createCipheriv('aes-128-gcm', hkdf(secret, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(secret, salt, 'Content-Encoding: nonce\0', 12));
  const sizes = Buffer.alloc(5);
  sizes.writeUInt32BE(RECORD_BYTES);
  sizes.writeUInt8(ours.length, 4);
  // The 2 ends the last record.
  return Buffer.concat([salt, sizes, ours, cipher.update(text), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
}

/** @returns {string} The Authorization of a call to this address. */
function signatureFor(endpoint, serverKey) {
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + SIGNED_FOR_S, sub: homepage };
  const signed = [{ typ: 'JWT', alg: 'ES256' }, claims].map((part) => base64url(JSON.stringify(part))).join('.');
  const signature = crypto.sign('sha256', Buffer.from(signed), { key: serverKey, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${signed}.${base64url(signature)}, k=${publicKeyOf(serverKey)}`;
}

module.exports = { areKeys, encrypt, newServerKey, publicKeyOf, signatureFor };
