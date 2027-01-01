/**
 * Finding an artifact by the words of its name, of the issue that made it or of who added it.
 * The library looks in its own list as someone types, so the rule is also in
 * frontend/src/utils/findArtifacts.ts, whose tests give both the same artifacts and the same words.
 */

'use strict';

const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const wordsOf = (query) => fold(query).split(/\s+/).filter(Boolean);

/** The ones that have every word, first those that have them all in their name. Each in the order they came. */
function findArtifacts(artifacts, words) {
  const has = (text) => { const folded = fold(text); return words.every((word) => folded.includes(word)); };
  const isNamed = (a) => has(a.name);
  const found = artifacts.filter((a) => has([a.name, a.producer?.key, a.producer?.title, a.createdBy].join(' ')));
  return [...found.filter(isNamed), ...found.filter((a) => !isNamed(a))];
}

module.exports = { findArtifacts, wordsOf };
