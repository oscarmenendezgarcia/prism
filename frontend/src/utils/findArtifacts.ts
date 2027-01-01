/**
 * Finding an artifact in the list of its space by the words of its name, of the issue that made it
 * or of who added it. Neither accents nor capitals count.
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

/** A text in pieces: the odd ones are the words, as they are written in it. */
export function splitAtWords(text: string, words: string[]): string[] {
  if (words.length === 0) return [text];
  const anyAccent = (word: string) => [...word].map((c) => `${c.replace(/[\\^$.*+?()[\]{}|/]/, '\\$&')}\\p{M}*`).join('');
  return text.normalize('NFD').split(new RegExp(`(${words.map(anyAccent).join('|')})`, 'giu')).map((piece) => piece.normalize('NFC'));
}
