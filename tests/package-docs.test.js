'use strict';

/**
 * The npm package carries what its documents link to (PB-13). The pictures stay out: they would
 * make the download four times larger, and npm shows the README with those of the repository.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');

const ROOT = path.join(__dirname, '..');
const { files } = require('../package.json');

const covers = (entry, file) => `${file}/`.startsWith(entry.endsWith('/') ? entry : `${entry}/`);
const excluded = files.filter((entry) => entry.startsWith('!')).map((entry) => entry.slice(1));
const isPackaged = (file) => files.some((entry) => covers(entry, file)) && !excluded.some((entry) => covers(entry, file));

const packagedDocuments = files
  .filter((entry) => !entry.startsWith('!') && fs.existsSync(path.join(ROOT, entry)))
  .flatMap((entry) => (entry.endsWith('/')
    ? fs.readdirSync(path.join(ROOT, entry), { recursive: true }).map((file) => path.join(entry, file))
    : [entry]))
  .filter((file) => file.endsWith('.md') && isPackaged(file));

/** The files a document links to, from the root of the package: no pictures, addresses or #sections. */
function linkedFiles(document) {
  const text = fs.readFileSync(path.join(ROOT, document), 'utf8');
  return [...text.matchAll(/(?<!!\[[^\]]*)\]\(([^)\s]+)\)|<a href="([^"]+)"/g)]
    .map(([, markdown, html]) => (markdown ?? html).split('#')[0])
    .filter((target) => target && !/^[a-z]+:/.test(target))
    .map((target) => path.normalize(path.join(path.dirname(document), target)));
}

test('every document of the npm package links only to files that are in it', () => {
  assert.ok(packagedDocuments.includes('README.md') && packagedDocuments.includes('mcp/README.md'));
  const broken = packagedDocuments.flatMap((document) => linkedFiles(document)
    .filter((file) => !isPackaged(file) || !fs.existsSync(path.join(ROOT, file)))
    .map((file) => `${document} → ${file}`));
  assert.deepEqual(broken, []);
});

/** npm gives the README's links and `src` the address of the repository, but leaves `srcset` as it is. */
test('the pictures the README offers by theme and width have a full address, and are in the repository', () => {
  const IMAGES = 'https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/';
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const offered = [...readme.matchAll(/srcset="([^"]+)"/g)].map(([, address]) => address);
  assert.ok(offered.length > 0);
  assert.deepEqual(offered.filter((address) => !address.startsWith(IMAGES)), []);
  assert.deepEqual(offered.filter((address) => !fs.existsSync(path.join(ROOT, address.slice(IMAGES.length)))), []);
});
