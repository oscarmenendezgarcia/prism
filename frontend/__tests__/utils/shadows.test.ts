/**
 * Tailwind writes the value of a --shadow-* into its class: written there, the light one stays in dark.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
const block = (opening: RegExp) => new RegExp(`${opening.source}([\\s\\S]*?)\\n\\}`).exec(css)?.[1] ?? '';
const tokens = (text: string, prefix: string) =>
  Object.fromEntries([...text.matchAll(new RegExp(`--${prefix}-([a-z-]+):\\s*([^;]+);`, 'g'))].map(([, name, value]) => [name, value]));

const theme = block(/@theme \{/);
const dark = block(/\n\.dark \{/);

describe('the shadows of index.css', () => {
  const names = Object.keys(tokens(theme, 'shadow'));

  it('each one points to its elevation, which has a value in light and another in dark', () => {
    expect(names).toContain('card');
    for (const name of names) expect(tokens(theme, 'shadow')[name]).toBe(`var(--elevation-${name})`);
    expect(Object.keys(tokens(theme, 'elevation')).sort()).toEqual([...names].sort());
    expect(Object.keys(tokens(dark, 'elevation')).sort()).toEqual([...names].sort());
  });

  it('dark changes the elevation, never the shadow, and none is `none`, which would drop the ring beside it', () => {
    expect(tokens(dark, 'shadow')).toEqual({});
    expect(Object.values(tokens(dark, 'elevation'))).not.toContain('none');
  });
});
