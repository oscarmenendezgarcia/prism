'use strict';

/**
 * Add to a table the columns it does not have yet. Safe on every start.
 *
 * @param {import('better-sqlite3').Database} db
 * @param {string} table
 * @param {Record<string, string>} columns - Each name with its definition.
 */
function addColumns(db, table, columns) {
  const existing = new Set(db.pragma(`table_info(${table})`).map((c) => c.name));
  for (const [name, definition] of Object.entries(columns)) {
    if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
  }
}

module.exports = { addColumns };
