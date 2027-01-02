#!/usr/bin/env node
'use strict';

/**
 * bin/build-mcp.js — the MCP server and all it needs in one file, for `prism connect`, which
 * leaves a copy on the computer of the agent (bin/join.js). So an agent does not depend on the
 * folder npx ran from, which npm cleans, nor on the network to start.
 *
 *   mcp/standalone/mcp/prism-mcp.mjs       the server
 *   mcp/standalone/agent-instructions.md   and what it reads, where it looks for them
 *   mcp/standalone/package.json
 *
 * Runs in `prepare` (bin/prepare.js). Not in git.
 */

const fs   = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT  = path.join(ROOT, 'mcp', 'standalone');

/** @param {string} [out] */
function buildMcp(out = OUT) {
  fs.rmSync(out, { recursive: true, force: true });
  require('esbuild').buildSync({
    entryPoints: [path.join(ROOT, 'mcp', 'mcp-server.js')],
    outfile: path.join(out, 'mcp', 'prism-mcp.mjs'),
    bundle: true, minify: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning',
    // What is CommonJS inside finds here what an ES module does not give it.
    banner: { js: "import { createRequire as prismRequire } from 'node:module'; const require = prismRequire(import.meta.url), __filename = import.meta.filename, __dirname = import.meta.dirname;" },
  });
  fs.copyFileSync(path.join(ROOT, 'src', 'agent-instructions.md'), path.join(out, 'agent-instructions.md'));
  const { name, version, license } = require(path.join(ROOT, 'package.json'));
  fs.writeFileSync(path.join(out, 'package.json'), `${JSON.stringify({ name: `${name}-mcp`, version, license, private: true }, null, 2)}\n`);
  return out;
}

module.exports = { buildMcp };

if (require.main === module) console.log(`[build-mcp] ${buildMcp()}`);
