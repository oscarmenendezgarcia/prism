/**
 * An HTML document of someone else's, ready for the `srcdoc` of a frame with
 * sandbox="allow-scripts". The sandbox takes Prism's origin away from it (no cookies, no API, no
 * top window); the policy here takes the network. It goes in the document because a `srcdoc` has
 * no headers, and it is Prism's own rather than read from a response, where a proxy may add to it.
 * Nothing stops a document from navigating its own frame away, though.
 */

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
 * What comes before the document. Being first, the policy is there before any script and nothing
 * inside can widen it; the parser ignores the doctype of the document, and only the first <base>
 * counts. Without that <base>, a link to a section (#risks) would resolve against the address of
 * Prism and open Prism inside the frame. It goes before the policy, which allows no other.
 */
const PREAMBLE = `<!doctype html><base href="about:srcdoc"><meta http-equiv="Content-Security-Policy" content="${POLICY}">`;

export const isolatedDocument = (html: string): string => PREAMBLE + html;
