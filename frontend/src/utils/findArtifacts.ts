/**
 * Finding an artifact in the list of its space by the words of its name, of the issue that made it
 * or of who added it. Neither accents nor capitals count. ⌘K finds them in every space by the same
 * rule, in src/utils/findArtifacts.js: the tests of this one are for both.
 */

import type { ArtifactListItem } from '@/types';

/** Accents apart from their letters, and gone: a name that comes from a Mac may have them apart already. */
const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const wordsOf = (query: string): string[] => fold(query).split(/\s+/).filter(Boolean);

/** The ones that have every word, first those that have them all in their name. Each in the order they came. */
export function findArtifacts(artifacts: ArtifactListItem[], words: string[]): ArtifactListItem[] {
  const has = (text: string) => { const folded = fold(text); return words.every((word) => folded.includes(word)); };
  const isNamed = (a: ArtifactListItem) => has(a.name);
  const found = artifacts.filter((a) => has([a.name, a.producer?.key, a.producer?.title, a.createdBy].join(' ')));
  return [...found.filter(isNamed), ...found.filter((a) => !isNamed(a))];
}

/** What NFD sets apart from a letter: its accents, or the rest of a Korean syllable. */
const REST = '[\\p{M}\\u1160-\\u11ff]*';

/** A text in pieces: the odd ones are the words, as they are written in it. */
export function splitAtWords(text: string, words: string[]): string[] {
  if (words.length === 0) return [text];
  const asWritten = (word: string) => [...word].map((c) => c.replace(/[\\^$.*+?()[\]{}|/]/, '\\$&') + REST).join('');
  const longestFirst = [...words].sort((a, b) => b.length - a.length);
  return text.normalize('NFD').split(new RegExp(`(${longestFirst.map(asWritten).join('|')})`, 'giu')).map((piece) => piece.normalize('NFC'));
}
