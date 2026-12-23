/**
 * Writes every tool of tools.js to tools.schema.json in the `tools` format of OpenAI's chat
 * completions, with each parameter schema inlined (no $ref, no $defs), so that any model takes it.
 * The server reads that file for the ⌘K bar: see docs/command-bar-contract.md.
 *
 * Usage: npm run tools:export (in mcp/)
 */

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { tools } from './tools.js';

export const SCHEMA_PATH = fileURLToPath(new URL('./tools.schema.json', import.meta.url));

/** Replaces each $ref to #/$defs/<id> with what it points to, keeping the keys beside it. */
function inline(node, defs) {
  if (Array.isArray(node)) return node.map((item) => inline(item, defs));
  if (!node || typeof node !== 'object') return node;
  const out = {};
  if (typeof node.$ref === 'string') {
    const name = node.$ref.replace(/^#\/\$defs\//, '');
    if (!(name in defs)) throw new Error(`Cannot inline ${node.$ref}`);
    // Some versions of zod keep the .meta({ id }) in the def: it is not part of the schema.
    const { id: _id, ...def } = defs[name];
    Object.assign(out, inline(def, defs));
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === '$ref' || key === '$defs' || key === '$schema') continue;
    out[key] = inline(value, defs);
  }
  return out;
}

/** @returns {Array<{type: 'function', function: {name: string, description: string, parameters: object}}>} */
export function toolsSchema() {
  return Object.entries(tools).map(([name, { description, params }]) => {
    const schema = z.toJSONSchema(z.object(params), { io: 'input' });
    return { type: 'function', function: { name, description, parameters: inline(schema, schema.$defs ?? {}) } };
  });
}

/** The file as it is written: the same bytes the test compares. */
export function toolsSchemaFile() {
  return `${JSON.stringify(toolsSchema(), null, 2)}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(SCHEMA_PATH, toolsSchemaFile());
  process.stderr.write(`Wrote ${SCHEMA_PATH}\n`);
}
