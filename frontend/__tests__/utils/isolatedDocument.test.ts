/**
 * What goes before the HTML of an artifact in its frame: the policy that cuts it off from the
 * network, where nothing in the document can come before it or replace it.
 */

import { describe, expect, it } from 'vitest';
import { isolatedDocument } from '../../src/utils/isolatedDocument';

const parse = (html: string) => new DOMParser().parseFromString(isolatedDocument(html), 'text/html');
const policies = (doc: Document) => [...doc.querySelectorAll<HTMLMetaElement>('meta[http-equiv="Content-Security-Policy"]')];

const HOSTILE = '<!DOCTYPE html><html lang="es"><head><base href="https://evil.example/">'
  + '<meta http-equiv="Content-Security-Policy" content="default-src *"><script>1</script></head><body class="x"><h1 id="a">Plan</h1></body></html>';

describe('isolatedDocument', () => {
  it('puts the policy in the head before anything of the document, scripts included', () => {
    const doc = parse(HOSTILE);
    const [policy] = policies(doc);
    expect(policy.parentElement).toBe(doc.head);
    expect([...doc.head.children].slice(0, 4).map((el) => el.tagName)).toEqual(['BASE', 'META', 'META', 'SCRIPT']);
    expect(policy.compareDocumentPosition(doc.querySelector('script')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('puts what the notes need before any script of the document, in one that ends where it should', () => {
    const scripts = [...parse(HOSTILE).querySelectorAll('script')].map((el) => el.textContent!);
    expect(scripts).toHaveLength(2);
    expect(scripts[0]).toContain('prism-reader');
    expect(scripts[1]).toBe('1');
  });

  it('lets inline scripts, styles and embedded images be, and nothing reach the network', () => {
    const directives = Object.fromEntries(policies(parse(HOSTILE))[0].content.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
    expect(directives['default-src']).toEqual(["'none'"]);
    expect(directives['form-action']).toEqual(["'none'"]);
    expect(directives['base-uri']).toEqual(["'none'"]);
    const allowed = new Set(Object.values(directives).flat());
    expect(allowed).toEqual(new Set(["'none'", "'unsafe-inline'", 'data:', 'blob:']));
  });

  it('resolves the links to a section inside the document, not against the address of Prism', () => {
    expect(parse(HOSTILE).querySelector('base')?.getAttribute('href')).toBe('about:srcdoc');
  });

  it('does not say where Prism is to what a link of the document opens', () => {
    expect(parse(HOSTILE).querySelector<HTMLMetaElement>('meta[name="referrer"]')?.content).toBe('no-referrer');
  });

  it('leaves the document as it was: standards mode, its language, its classes and its content', () => {
    const doc = parse(HOSTILE);
    expect(doc.compatMode).toBe('CSS1Compat');
    expect(doc.documentElement.lang).toBe('es');
    expect(doc.body.className).toBe('x');
    expect(doc.body.innerHTML).toBe('<h1 id="a">Plan</h1>');
  });
});
