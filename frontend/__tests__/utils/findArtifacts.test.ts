/** Finding an artifact by its words, in the library and in the search of the server, and where they are in a text. */

import { describe, it, expect } from 'vitest';
import { findArtifacts, splitAtWords, wordsOf } from '../../src/utils/findArtifacts';
import * as server from '../../../src/utils/findArtifacts.js';
import { PLAN, REPORT, WIREFRAME } from '../helpers/artifacts';

const ALL = [PLAN, REPORT, WIREFRAME];

// One rule in two places: ⌘K must find what the library finds.
describe.each([
  ['the library', { findArtifacts, wordsOf }],
  ['the server', server as unknown as { findArtifacts: typeof findArtifacts; wordsOf: typeof wordsOf }],
])('findArtifacts of %s', (_, rule) => {
  const find = (query: string, among = ALL) => rule.findArtifacts(among, rule.wordsOf(query)).map((a) => a.id);

  it('looks in the name, in the issue that made it and in who added it', () => {
    expect(find('wireframe')).toEqual([WIREFRAME.id]);
    expect(find('ART-1')).toEqual([REPORT.id]);
    expect(find('espacio')).toEqual([REPORT.id]);
    expect(find('iris')).toEqual([PLAN.id]);
  });

  it('wants every word, in any order and wherever each is', () => {
    expect(find('fable informe')).toEqual([REPORT.id]);
    expect(find('fable wireframe')).toEqual([]);
  });

  it('gives all of them, in their order, while there is nothing to look for', () => {
    expect(find('  ')).toEqual(ALL.map((a) => a.id));
  });

  it('puts first the ones that have it in their name', () => {
    const named = { ...WIREFRAME, id: 'named', name: 'espacio.png' };
    expect(find('espacio', [REPORT, named])).toEqual(['named', REPORT.id]);
  });

  it('does not mind accents or capitals, nor how the accent is written', () => {
    for (const form of ['NFC', 'NFD']) {
      const song = { ...WIREFRAME, name: 'Música.m4a'.normalize(form) };
      for (const query of ['musica', 'MÚSICA', 'música'.normalize('NFD')]) expect(find(query, [song]), `${form} ${query}`).toEqual([song.id]);
    }
  });
});

describe('splitAtWords', () => {
  const marked = (text: string, query: string) => splitAtWords(text, wordsOf(query)).filter((_, i) => i % 2 === 1);

  it('leaves the text as it is, in pieces', () => {
    const text = 'Elegir la Música del vídeo 🎉';
    expect(splitAtWords(text, wordsOf('musica video')).join('')).toBe(text);
    expect(marked(text, 'musica video')).toEqual(['Música', 'vídeo']);
    expect(marked(text.normalize('NFD'), 'musica')).toEqual(['Música']);
    expect(splitAtWords(text, [])).toEqual([text]);
  });

  it('marks the longest word there is, and whole Korean syllables', () => {
    expect(marked('planificar', 'plan planificar')).toEqual(['planificar']);
    expect(splitAtWords('한글.md', wordsOf('하'))).toEqual(['', '한', '글.md']);
  });

  it('marks it every time, and takes what is written as it is', () => {
    expect(marked('a.b a.b axb', 'a.b')).toEqual(['a.b', 'a.b']);
    expect(marked('plan (v2) [final].md', '(v2) [final]')).toEqual(['(v2)', '[final]']);
    expect(marked('a-b/c\\d', 'a-b/c\\d')).toEqual(['a-b/c\\d']);
  });
});
