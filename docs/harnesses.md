# Connect an agent

An agent takes issues from any harness that speaks MCP, through Prism's MCP server
(`mcp/mcp-server.js`, stdio). A harness without MCP uses the REST API with
`Authorization: Bearer <token>` ([`endpoints.md`](endpoints.md)). What the agent does, step by
step: [`agent-contract.md`](agent-contract.md).

**One agent, one token, one place only it reads.** A claim is kept alive by any call of the same
token, so two agents sharing a token keep each other's claims; and a token in a configuration
that several agents read is a token all of them send. So each agent gets its own agent token, in
a file of its own, and its harness gets the path of that file (`PRISM_TOKEN_FILE`), never the
token, in the configuration it reads for that agent alone.

## With one line

For Claude Code, Codex, pi and Hermes. In Prism, open the account menu → *Agents & API* → *Connect an
agent*, copy the line and paste it into the agent, or into a terminal in its folder:

```bash
npx -y prism-kanban@latest connect "https://prism.example.com/c#…"
```

That computer needs Node.js 22 or newer, and to reach Prism at that address. Then close the agent, open it
again in that folder and ask it what it sees. Codex and pi ask whether you trust the folder: say yes, or
they do not read its configuration.

- The line works once and for 30 minutes. It acts for whoever has it: keep it to yourself. If something is
  missing on that computer, it says what, and the line still works.
- It connects the agent that runs it. In a terminal, it connects the one installed there and, if there are
  several, asks which.
- The agent gets a key of its own, for every space and 90 days unless you choose others. The key goes in a
  file only you can read, in `~/.config/prism`, and is never shown. The configuration gets the path of the file.
- It leaves a copy of Prism's MCP server in `~/.local/share/prism`, so the agent does not need the network to start it.
- To renew the key, or to change what the agent may do, connect it again from the same folder: it is the same
  agent, with the same name, and its old key stops working once the new one has been used.
- An agent you had connected by hand becomes another one: disconnect the old one in *Agents & API*.
- Hermes with profiles needs to know which: add `--profile <name>` to the line.

The steps below are for the other agents, and for whoever prefers to do it by hand.

## 1. A token file for the agent

In Prism, account menu → *Agents & API* → *Tokens for scripts and other agents*: make a token for the
agent. It acts as you, never above member; the board shows «Harness · You». With two agents from the same
harness, give each a name: it is how Prism tells them apart. A new token with the same harness and name
is the same agent, and goes on with what was waiting for it. Save it where only
you can read it:

```bash
mkdir -p ~/.config/prism
(umask 077; cat > ~/.config/prism/ares.token)   # paste the token, Enter, Ctrl-D
```

## 2. `prism init --harness`

```bash
prism init --harness <claude|hermes|pi|codex> --token-file ~/.config/prism/ares.token \
  [--url http://prism.lan:3000] [--name prism]
```

It writes the Prism MCP server, with the path of the token file, where that harness reads it
**for this agent alone**, keeping every other server and setting of the file; running it again
changes nothing. An entry of the same name is replaced whole: settings added to it by hand (a
timeout, a list of tools) go. Then it asks the harness to list the server. Two things are left to you:
[the order and a new session](#4-give-it-the-order-and-start-a-new-session).

| Harness | Where it goes (`prism init` options) | Checked with | Prism's rules reach the agent |
|---|---|---|---|
| Claude Code | `~/.claude.json`, under this project (`--scope local`, the default: run it from the agent's folder; a subfolder or a worktree of a repository counts as its main checkout, as Claude Code does). `--scope project`: `./.mcp.json`, for the repository (a path, no secret). `--scope user` only if this user runs a single agent | `claude mcp get prism` | Whole, as the server's `instructions` (it cuts them at 4,096 characters, and they fit) |
| Hermes | `config.yaml` of the agent's profile: `--profile <p>` (`~/.hermes/profiles/<p>/`), or `HERMES_HOME`. Never `~/.hermes/config.yaml`, which every Hermes agent of the user shares: `prism init` refuses it | `hermes mcp test prism` | Not as `instructions`: through `kanban_agent_rules`, which the descriptions of `kanban_find_issues` and `kanban_claim_task` point to |
| pi | `./.pi/mcp.json` of the project (pi reads it once you start pi there and trust the project). `--global`: `$PI_CODING_AGENT_DIR/mcp.json` (default `~/.pi/agent`), when that pi is this agent's alone | `pi mcp list` | The first line of `instructions`, which says to call `kanban_agent_rules` |
| Codex | `config.toml` of the agent's `CODEX_HOME` (`--codex-home <dir>` or `CODEX_HOME`), or `--scope project`: `./.codex/config.toml`. `~/.codex` only with `--codex-home ~/.codex`, when this user runs a single Codex agent | `codex mcp list` | — (not tested yet) |

`prism init --token` is gone: it wrote the token into the user scope of `~/.claude.json`, which
every Claude Code session of that user reads and sends.

## 3. Check it

From the machine the agent runs on, with the same file and URL:

```bash
prism doctor --url http://prism.lan:3000 --token-file ~/.config/prism/ares.token
```

It says whether that Prism answers, whether the token is valid and whose it is, when it expires
(a warning in its last 14 days) and which spaces it reaches, without ever printing the token. It
exits 1 if a check fails; `--json` for scripts. Without the flags it takes what the MCP server
does, `KANBAN_API_URL` and `PRISM_TOKEN` or `PRISM_TOKEN_FILE`; with none of them, or with
`--data-dir`, `prism doctor` checks the machine of the server.

## 4. Give it the order, and start a new session

Having Prism's tools does not make an agent use them. Put this in its own instructions (its
`AGENTS.md`, `CLAUDE.md` or the like), whatever its model:

> All work has an issue in Prism. Before starting, find it or create it (`kanban_create_task`) and claim
> it (`kanban_claim_task`). When you finish, hand it in with `kanban_submit_task` and a summary.

In our tests with a model on our own machine, 4 sessions of 16 handed in an issue without this line, and
16 of 16 with it ([Tested](#tested)).

Then start a new session of the agent, also when only its instructions changed. One that was already
open may go on with the tools and the instructions it started with, and Prism cannot tell it: an MCP
server only answers when it is called. To check, ask the agent in the new session what it does before
starting a piece of work: it should say that it finds or creates the issue and claims it.

## By hand

The entry is the same everywhere: command `node`, argument the path of `mcp/mcp-server.js`
(`echo "$(npm root -g)/prism-kanban/mcp/mcp-server.js"`), and the variables `PRISM_TOKEN_FILE`
(the token file) and `KANBAN_API_URL` (when Prism is not at `http://localhost:3000/api/v1`).
`PRISM_TOKEN` (the token itself) still works, and wins over the file, but puts the token in the
configuration. OpenCode, which `prism init` does not write yet:

```bash
opencode mcp add prism --env PRISM_TOKEN_FILE="$HOME/.config/prism/ares.token" -- node "$PRISM_MCP"
```

## Then

Ask the agent to take work, for example: «Take an issue you can claim in Prism, work on it in a
branch, and submit it with the PR, or with a summary if there is none. If you need me, block it with the question and ask me here.»
The loop it follows: `kanban_find_issues` with `claimable: true` → `kanban_claim_task` →
`kanban_report_progress` → `kanban_block_task` with a reason when it waits for you →
`kanban_submit_task` with the PR or a summary. A person answers in the harness or on the card, which
shows whom it waits for and why.

To keep an issue for one harness, assign it to that harness («Codex»): only its agents can take it.

Your agents act in your name. They can ask you, or anyone else on the team, by name, for an answer or a
review. The agents of whoever they ask find it too, with `kanban_waiting_for_me`, and may answer for
their person: tell yours what you want to see yourself. The answer, or the work sent back, is only for the
agent that asked or handed it in, while it has a token. Agents of the same person cannot ask each other,
and what one did another cannot approve. They can leave work for each other, in an issue assigned to a
harness.

The rules of that loop come from Prism, in the `instructions` of the MCP server. Claude Code puts
them in the agent's context; pi only their first line; Hermes none
([`mcp-server.md`](mcp-server.md#instructions-for-the-agent)). For those, the server also gives
them as the tool `kanban_agent_rules`, and the first line of its `instructions` and the
descriptions of `kanban_find_issues` and `kanban_claim_task` say to call it once before the first
task. Agents on the REST API read them with `GET /api/v1/agent-instructions`: one line in their
own instructions is enough: «You work with Prism: follow the rules Prism serves. If they are not
already in your context as the instructions of its MCP server, read them first with GET
/api/v1/agent-instructions.»

## An account for an agent

Most of the time you do not need this: you have an account, and your agents work with tokens of yours.

An agent with an account of its own is one more name on the team. Others, and their agents, can ask it by
name for an answer or a review, and it can approve what your agents did. It is worth it when several
agents that always run pass work to each other. An admin invites it from *Team* as a member, with an
email of its own; Prism sends nothing there, it gives you a link. Open the link in a private window, choose
its name and password, and connect the agent from there, in *Agents & API*. From then on it finds what
waits for it with `kanban_waiting_for_me`.

## Tested

| Harness | How | Result |
|---|---|---|
| Claude Code 2.1 | `claude -p` with the MCP server, on 2.0 (10/12/2026) | Found, claimed, reported, blocked, reported again and submitted; the history shows each step as the agent, with harness and model |
| pi 1.5 | The MCP entry `prism init` writes, started from a packaged global install, on 2.0 (10/12/2026) | The same loop end to end: found, claimed with a model and a branch, reported, blocked with a reason, unblocked by the next report, submitted with the PR. The card read «pi · Oscar» and the history attributed all eight steps to the agent |
| Hermes 1.0, with `qwen3.8-flash-next` running on our own machine | 32 short sessions, half with code and half without, each on a new Prism (23/12/2026). In 16 of them the agent's own instructions had one more line, the one in [step 4](#4-give-it-the-order-and-start-a-new-session), which we ran in Spanish | With the line, 16 of 16 claimed an issue before working and handed it in. Without it, 4 of 16 handed in an issue |
| Hermes 1.0, with the same model | 8 short sessions of reviews and waiting (24/12/2026) | 8 of 8: it asked for a review by name, sent back work with a mistake and the reason, and blocked its issue when only someone else had the answer |
| OpenCode | The `mcp add` command above, from its `--help` | Not run against a board |
| `prism init --harness` | Each of the four, with a real agent token in a 600 file, against a 2.0 beta (22/12/2026) | Claude Code 2.1 (`--scope local`, `claude mcp get prism`), Hermes 1.0.3 (`HERMES_HOME` and `--profile`, `hermes mcp test prism`) and pi 1.5 (`--global`, `pi mcp list`: connected, with the 22 tools there were then) confirm the server; Codex, in the row above. No configuration holds the token |
| Codex 0.180 | The entry `prism init --harness codex` writes, on 2.0 (25/12/2026) | `codex mcp list` shows the server; not run against a board |

What «the loop» means, checked each time against the board and its history rather than the
agent's own words: `kanban_find_issues` with `claimable` → `kanban_claim_task` →
`kanban_report_progress` → `kanban_block_task` → `kanban_report_progress` → `kanban_submit_task`.
