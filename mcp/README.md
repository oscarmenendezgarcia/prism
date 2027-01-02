# Prism MCP server

`mcp-server.js` speaks MCP over stdio, so an agent from any harness can work the board: find an
issue it may take, claim it, say how it goes, say when it waits for a person, and hand in a pull
request. It is a client of the REST API (`kanban-client.js`), not a second backend — whatever the
agent does goes through the same routes and the same permissions as anything else.

**The reference lives in [`docs/`](../docs/):** the tools with their arguments in
[`docs/mcp-server.md`](../docs/mcp-server.md), what an agent does step by step in
[`docs/agent-contract.md`](../docs/agent-contract.md) (Spanish), and how to connect each harness —
Claude Code, Codex, OpenCode, pi, Hermes — in [`docs/harnesses.md`](../docs/harnesses.md).

## Connecting it

With one line: in Prism, account menu → *Agents & API* → *Connect an agent*. By hand, an agent acts as the
member its token belongs to, so it needs an **agent token**, made in *Agents & API* too. Then:

```bash
(umask 077; cat > ~/.config/prism/ares.token)    # paste the agent token
prism init --harness claude --token-file ~/.config/prism/ares.token   # or hermes, pi, codex
```

It writes the server where that agent's harness reads it for it alone, with the path of the
token file, never the token ([`docs/harnesses.md`](../docs/harnesses.md)).

These variables go to the server process:

| Variable | Meaning |
|---|---|
| `PRISM_TOKEN_FILE` | the path of a file that holds the agent token and nothing else, readable only by its owner (`chmod 600`). The harness configuration then holds the path, never the token. The server reads it once, at start; if others can read it, it says so on stderr (never the token) and goes on |
| `PRISM_TOKEN` | the agent token itself, instead of the file. When both are set, this one is used. Without either, every call is a 401 |
| `KANBAN_API_URL` | where Prism is, when it is not `http://localhost:3000/api/v1` |
| `PRISM_UPLOAD_DIRS` | folders the agent may upload files from besides the one it works in: absolute paths, separated by `:` (`;` on Windows) |

The harness names itself in the MCP `initialize` call; Prism receives it as `X-Prism-Client` and
shows it on the card («Codex · Pam»). Nothing about who is acting comes from the request body.

## The tools

Twenty-four, in five groups. Working an issue is the second and third:

- **Reading the board** — `kanban_agent_rules` (the rules for agents, for harnesses that do not put
  the server's `instructions` in the context, such as Hermes and pi), `kanban_list_tasks`, `kanban_find_issues` (with `claimable: true`),
  `kanban_search_tasks`, `kanban_get_task`
- **Working an issue** — `kanban_claim_task`, `kanban_report_progress`, `kanban_block_task`,
  `kanban_submit_task`, `kanban_release_task`, and what waits for the agent: `kanban_waiting_for_me`,
  `kanban_answer_task`
- **Writing** — `kanban_create_task`, `kanban_update_task`, `kanban_move_task`,
  `kanban_delete_task`, `kanban_clear_board`, `kanban_add_comment`
- **Spaces** — `kanban_list_spaces`, `kanban_create_space`, `kanban_rename_space`,
  `kanban_delete_space`
- **Artifacts** — `kanban_add_artifact` (a document of the space, from `content` or a file in
  the working directory or a folder of `PRISM_UPLOAD_DIRS`, also a video or an audio, optionally the source or
  result of an issue) and `kanban_read_artifact`
  (its text by pages, marked as untrusted). Issues say where they came from with `sourceArtifactId`.

Any call of the same token, whatever it is about, keeps every issue it holds. After 30 minutes without one
the issue is still of that agent, but another one may claim it, and the first is told on its next call; not if
it is blocked. `kanban_block_task` says why the agent waits, and for
what: an answer from someone on the team, or from anyone in it, who can give it in Prism; or something that
has to finish.

## Running it from a checkout

Needs Node.js 22 or later. The SDK is a dependency of the package itself, so from the project
root:

```bash
npm install
PRISM_TOKEN_FILE=~/.config/prism/agent.token node mcp/mcp-server.js
```

`mcp/` keeps its own `package.json` for being installed on its own (`cd mcp && npm install`).

## The tools as JSON Schema

The tools are defined in `tools.js`. After changing one, run `npm run tools:export` (in `mcp/`) to
rewrite `tools.schema.json`, which the server serves to the ⌘K bar
(`GET /api/v1/command-bar/tools`, see `docs/command-bar-contract.md`). A test fails until you do.

## Tests

```bash
node --test mcp/tests/*.test.js
```
