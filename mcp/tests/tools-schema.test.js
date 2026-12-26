/**
 * tools.schema.json is what tools.js generates: the server serves it to the ⌘K bar, so a tool
 * changed in tools.js without `npm run tools:export` would serve the old one.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCHEMA_PATH, toolsSchema, toolsSchemaFile } from '../tools-export.js';
import { tools } from '../tools.js';

describe('tools.schema.json', () => {
  it('is what tools.js generates (run `npm run tools:export` in mcp/ if not)', () => {
    assert.equal(readFileSync(SCHEMA_PATH, 'utf8'), toolsSchemaFile());
  });

  it('has every tool, in the format of OpenAI tools', () => {
    const schema = toolsSchema();
    assert.deepEqual(schema.map((t) => t.function.name), Object.keys(tools));
    for (const tool of schema) {
      assert.equal(tool.type, 'function');
      assert.equal(typeof tool.function.description, 'string');
      assert.equal(tool.function.parameters.type, 'object');
    }
  });

  it('has no $ref, $defs or $schema', () => {
    assert.doesNotMatch(toolsSchemaFile(), /"\$(ref|defs|schema)"/);
  });
});
