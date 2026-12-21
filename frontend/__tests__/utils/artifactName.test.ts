/**
 * The name of a document where room is short: the kind is already said by the icon and by the
 * label beside it, so the extension of a kind Prism knows goes; anything else stays as it is.
 */

import { describe, expect, it } from 'vitest';
import { artifactDisplayName } from '@/utils/artifacts';

describe('artifactDisplayName', () => {
  it.each([
    ['Prism · Artifacts por tarea.html', 'Prism · Artifacts por tarea'],
    ['informe.md', 'informe'],
    ['board-wireframe.PNG', 'board-wireframe'],
    ['notas.txt', 'notas'],
  ])('drops the extension of a kind Prism knows: %s', (name, shown) => {
    expect(artifactDisplayName(name)).toBe(shown);
  });

  it.each([
    'minutes.fable',        // a kind Prism does not know: the extension is the only clue
    'archive.tar.gz',       // two extensions: only the last is a kind, and it is not one
    'README',               // none to drop
    '.gitignore',           // a leading dot is not an extension
    'report.',              // nothing behind the dot
    'plan. html',           // a space is not an extension
    '   .md',               // nothing in front of it: the name would vanish
  ])('leaves the name as it is: %s', (name) => {
    expect(artifactDisplayName(name)).toBe(name);
  });
});
