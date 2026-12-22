# Connect a harness

An agent takes issues from any harness that speaks MCP, through Prism's MCP server
(`mcp/mcp-server.js`, stdio). A harness without MCP uses the REST API with
`Authorization: Bearer <token>` ([`endpoints.md`](endpoints.md)). What the agent does, step by
step: [`agent-contract.md`](agent-contract.md).

## Before any harness

1. In Prism, *user menu → API tokens*: make an **agent token** for the harness, and the spaces
   it may work in. It acts as you, never above member; the board shows «Harness · You».
2. Find the MCP server of your install:

   ```bash
   echo "$(npm root -g)/prism-kanban/mcp/mcp-server.js"
   ```

3. Two variables go to the server: `PRISM_TOKEN`, the agent token, and `KANBAN_API_URL` when
   Prism is not at `http://localhost:3000/api/v1`.

Below, `$PRISM_MCP` is that path and `$TOKEN` the agent token. A token typed in a command stays in
the shell's history: set it in the environment first if that matters to you.

## Claude Code

```bash
prism init --token "$TOKEN"
# or, by hand:
claude mcp add --scope user prism -e PRISM_TOKEN="$TOKEN" -- node "$PRISM_MCP"
```

Codync bots run on Claude Code: give them the same entry.

## Codex

```bash
codex mcp add prism --env PRISM_TOKEN="$TOKEN" -- node "$PRISM_MCP"
```

Or in `~/.codex/config.toml`:

```toml
[mcp_servers.prism]
command = "node"
args = ["/path/to/prism-kanban/mcp/mcp-server.js"]
env = { PRISM_TOKEN = "<agent token>" }
```

## OpenCode

```bash
opencode mcp add --global prism --env PRISM_TOKEN="$TOKEN" -- node "$PRISM_MCP"
```

## pi

```bash
pi mcp add prism --env PRISM_TOKEN="$TOKEN" -- node "$PRISM_MCP"
pi mcp list        # checks that it starts and lists its tools
```

## Hermes

```bash
hermes mcp add prism --env PRISM_TOKEN="$TOKEN" -- node "$PRISM_MCP"
hermes mcp test prism
```

## Then

Ask the agent to take work, for example: «Take an issue you can claim in Prism, work on it in a
branch, and submit it with the PR. If you need me, block it with the question and ask me here.»
The loop it follows: `kanban_find_issues` with `claimable: true` → `kanban_claim_task` →
`kanban_report_progress` → `kanban_block_task` with a reason when it waits for you →
`kanban_submit_task` with the PR. Questions and answers stay in the harness; the board shows
«Waiting for you» and the reason.

To keep an issue for one harness, assign it to that harness («Codex»): only its agents can take it.

The rules of that loop come from Prism, in the `instructions` of the MCP server. Claude Code puts
them in the agent's context; pi only their first line; Hermes none
([`mcp-server.md`](mcp-server.md#instructions-for-the-agent)). For those, and for agents on the
REST API, one line in the agent's own instructions is enough: «You work with Prism: follow the
rules Prism serves. If they are not already in your context as the instructions of its MCP server,
read them first with GET /api/v1/agent-instructions.»

## Tested

| Harness | How | Result |
|---|---|---|
| Claude Code 2.1 | `claude -p` with the MCP server, on 2.0 (10/12/2026) | Found, claimed, reported, blocked, reported again and submitted; the history shows each step as the agent, with harness and model |
| pi 1.5 | The MCP entry `prism init` writes, started from a packaged global install, on 2.0 (10/12/2026) | The same loop end to end: found, claimed with a model and a branch, reported, blocked with a reason, unblocked by the next report, submitted with the PR. The card read «pi · Oscar» and the history attributed all eight steps to the agent |
| OpenCode, Hermes | The `mcp add` commands above, from each CLI's `--help` | The commands are from each CLI's own help; neither has been run against a board — this machine has no model provider signed in for them |
| Codex | From Codex's documentation | Not installed here; not run against a board |

What «the loop» means, checked each time against the board and its history rather than the
agent's own words: `kanban_find_issues` with `claimable` → `kanban_claim_task` →
`kanban_report_progress` → `kanban_block_task` → `kanban_report_progress` → `kanban_submit_task`.
