'use strict';

/** The website (site/public) has no build that would notice a missing file. It is served under /prism/. */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');

const PUBLIC = path.join(__dirname, '..', 'site', 'public');
const HOME   = 'https://oscarmenendezgarcia.github.io/prism/';

const read  = (file) => fs.readFileSync(path.join(PUBLIC, file), 'utf8');
const page  = read('index.html');
const found = (text, pattern) => [...text.matchAll(pattern)].map(([, value]) => value);

test('the files the website asks for are in it, by their relative address', () => {
  const asked = [
    ...found(page, /\s(?:src|href|poster|data-before)="([^"]+)"/g),
    ...found(page, /\ssrcset="([^"]+)"/g).flatMap((set) => set.split(',').map((one) => one.trim().split(/\s+/)[0])),
    ...found(page, /content="(https:[^"]+)"/g),
    ...found(read('style.css'), /url\(([^)]+)\)/g),
  ].map((address) => address.replace(HOME, './'));
  const own = asked.filter((address) => !/^([a-z]+:|#)/.test(address));
  assert.ok(own.includes('media/prism-2-0.mp4') && own.includes('./share.png') && own.includes('fonts/dm-sans.woff2') && own.includes('img/board-small.webp') && own.includes('img/board-before.webp'));
  assert.deepEqual(own.filter((file) => file.startsWith('/') || !fs.existsSync(path.join(PUBLIC, file))), []);
});

test('the links of the website to a part of it lead somewhere', () => {
  const ids = found(page, /\sid="([^"]+)"/g);
  const targets = found(page, /href="#([^"]+)"/g);
  assert.ok(targets.includes('install'));
  assert.deepEqual(targets.filter((id) => !ids.includes(id)), []);
});
