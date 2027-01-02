/**
 * An HTML document of someone else's, ready for the `srcdoc` of a frame with
 * sandbox="allow-scripts". The sandbox takes Prism's origin away from it (no cookies, no API, no
 * top window); the policy here takes the network. It goes in the document because a `srcdoc` has
 * no headers, and it is written here rather than read from the response with the bytes, whose own
 * (src/handlers/artifacts.js) lets no script run and a proxy may change. Nothing stops a document
 * from navigating its own frame away, though.
 */

import { readerScript } from '@/utils/framedReader';
import { readDocument } from '@/utils/readDocument';

const POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  'media-src data: blob:',
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

/**
 * What comes before the document, so that all of it is in force before any of its scripts:
 * - The <base> keeps a link to a section (#risks) in the document. Without it, the link resolves
 *   against the address of Prism and opens Prism inside the frame. The first <base> is the one
 *   that counts, and it precedes the policy because `base-uri 'none'` refuses any after it.
 * - The policy, which a document can narrow with one of its own but not widen.
 * - The referrer, so that a link out does not carry the address of Prism.
 * A doctype of the document comes too late to count: it is always shown in standards mode.
 */
const PREAMBLE = [
  '<!doctype html>',
  '<base href="about:srcdoc">',
  `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`,
  '<meta name="referrer" content="no-referrer">',
  // What tells Prism the words that are chosen, for the notes: first, so that no script of the document is before it.
  readerScript(readDocument),
].join('');

export const isolatedDocument = (html: string): string => PREAMBLE + html;
