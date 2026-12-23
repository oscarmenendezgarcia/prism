/**
 * Prism — the tools the ⌘K bar's model may call: GET /api/v1/command-bar/tools.
 *
 * Read from mcp/tools.schema.json (generated from the MCP's zod by `npm run tools:export`), and
 * cut down to the fields of the contract in docs/command-bar-contract.md. The schema does not
 * depend on the bar's model, so it is served whether or not one is configured.
 */

'use strict';

const crypto = require('crypto');
const fs     = require('fs');
const path   = require('path');

const SCHEMA_PATH = path.join(__dirname, '..', '..', 'mcp', 'tools.schema.json');

/**
 * Tool → the fields that go out, in this order. `enums` narrows the values of a field to those
 * listed (they must be among the field's own). Anything not listed stays out: see the contract
 * for why each one does.
 */
const ALLOWED = {
  kanban_create_task: { fields: ['title', 'type', 'description', 'assigned', 'priority', 'labels'] },
  kanban_update_task: { fields: ['id', 'assigned', 'labels'] },
  kanban_move_task:   { fields: ['id', 'to'] },
  kanban_find_issues: { fields: ['status', 'assignee', 'type', 'priority', 'label', 'due', 'q', 'harness', 'sort', 'dir'] },
  kanban_add_comment: { fields: ['taskId', 'text', 'type'], enums: { type: ['note'] } },
};

/** @returns {{ type: 'function', function: { name: string, description: string, parameters: object } }} */
function cut(tool, { fields, enums = {} }) {
  const { name, description, parameters } = tool.function;
  const properties = {};
  for (const field of fields) {
    const property = parameters.properties?.[field];
    if (!property) throw new Error(`${name}.${field} is in the ⌘K allowlist but not in mcp/tools.schema.json`);
    properties[field] = property;
    if (enums[field]) {
      const unknown = enums[field].filter((value) => !property.enum?.includes(value));
      if (unknown.length) throw new Error(`${name}.${field} has no value ${unknown.join(', ')}`);
      properties[field] = { ...property, enum: enums[field] };
    }
  }
  const required = (parameters.required ?? []).filter((field) => fields.includes(field));
  return {
    type: 'function',
    function: { name, description, parameters: { type: 'object', properties, ...(required.length && { required }) } },
  };
}

/**
 * The tools of the contract, from a schema of every MCP tool.
 * @param {Array} schema - the contents of mcp/tools.schema.json
 * @returns {{ version: string, tools: Array }}
 */
function buildCommandBarTools(schema) {
  const byName = new Map(schema.map((tool) => [tool.function.name, tool]));
  const tools = Object.entries(ALLOWED).map(([name, allowed]) => {
    const tool = byName.get(name);
    if (!tool) throw new Error(`${name} is in the ⌘K allowlist but not in mcp/tools.schema.json`);
    return cut(tool, allowed);
  });
  const version = crypto.createHash('sha256').update(JSON.stringify(tools)).digest('hex').slice(0, 12);
  return { version, tools };
}

let cached = null;

/** Read once: the file only changes with a new version of Prism. */
function commandBarTools() {
  if (!cached) cached = buildCommandBarTools(JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8')));
  return cached;
}

module.exports = { ALLOWED, SCHEMA_PATH, buildCommandBarTools, commandBarTools };
