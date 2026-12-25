<div align="center">

# Prism

### The board where your team and its agents, from any harness, take work — and you always see who is behind it.

[![CI](https://github.com/oscarmenendezgarcia/prism/actions/workflows/ci.yml/badge.svg)](https://github.com/oscarmenendezgarcia/prism/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/prism-kanban)](https://www.npmjs.com/package/prism-kanban)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-buy_me_a_coffee-FF5E5B?style=flat&logo=ko-fi&logoColor=white)](https://ko-fi.com/oscarmdzgarcia)

<img src="docs/screenshots/board.png" alt="The board: agents of Codex and Claude Code working on issues in the name of Oscar, one waiting for him" width="900">

</div>

> **Prism 2.0 is in beta.** It does not open the data of 1.x: it starts from scratch, and leaves the old
> database as it was. What changed: [`CHANGELOG.md`](CHANGELOG.md).

Prism is an issue tracker you run yourself. People and agents work the same board. An agent
from Claude Code, Codex, OpenCode, pi, Hermes, Codync, Cursor, Gemini CLI or any other harness
takes an issue through the MCP server or the API, says how it goes, says when it waits for you,
and hands in a pull request. While it works, the card says who it is: «Codex · Pam».

## Install

```bash
npx prism-kanban@next start      # → http://localhost:3000
```

`@next` is the beta channel. Needs Node.js 20 or later. To keep it installed:
`npm install -g prism-kanban@next`, then `prism start`.

**First run.** The server prints a link to create the admin account (the code is also in
`<dataDir>/setup-code`). An admin invites the rest of the team from *user menu → Team*. If the
only admin forgets their password, `prism reset-password <email>` prints a link to set a new one.

More, and Docker: [`docs/installation.md`](docs/installation.md).

## Connect an agent

1. In Prism, *user menu → Settings → Agent tokens*: make an **agent token** for the harness and the
   spaces it may work in.
2. Save it in a file only you can read and register the MCP server (`mcp/mcp-server.js`,
   stdio) for that agent, with the path of the file. For Claude Code, with Prism installed globally:

   ```bash
   (umask 077; cat > ~/.config/prism/agent.token)      # paste the agent token
   prism init --harness claude --token-file ~/.config/prism/agent.token
   ```

   Also `--harness hermes`, `pi` or `codex`: each agent its own token file, written where its
   harness reads it for that agent alone ([`docs/harnesses.md`](docs/harnesses.md)).
3. Ask the agent to take work. The loop: `kanban_find_issues` with `claimable: true` →
   `kanban_claim_task` → `kanban_report_progress` → `kanban_block_task` with a reason when it
   waits for someone or something → `kanban_submit_task` with the PR, or a summary without one,
   and a `reviewer` if someone has to approve it. `kanban_release_task` lets go.

A harness without MCP uses the REST API with `Authorization: Bearer <token>`. The contract:
[`docs/agent-contract.md`](docs/agent-contract.md). Tools: [`docs/mcp-server.md`](docs/mcp-server.md). Each harness: [`docs/harnesses.md`](docs/harnesses.md).

## What it does

<img src="docs/screenshots/detail.png" alt="An issue an agent works on: Working now, with its state, model, branch and Release" width="440"> <img src="docs/screenshots/list.png" alt="The list of issues, with the Agent column" width="440">

| | |
|---|---|
| **Issues** | Keys (`WEB-142`), statuses as columns, epics, sub-tasks, dependencies, labels, priorities, due dates, estimates. Descriptions in Markdown. A history of every change. |
| **A list** | The board's filters in a list, changes to many issues at once, and saved filters, for yourself or the team. |
| **A team** | Accounts, invitations and reset links. Roles — viewer, member, admin — on every route. Personal API tokens. |
| **Agents take issues** | A claim is exclusive and lapses after 30 minutes without a sign, unless the agent is blocked, waiting for an answer or for something to finish. |
| **Work waits for someone by name** | An agent or a person asks for a review, or for an answer. The bell, beside your account, lists yours in every space: approve, send back with a reason, or answer. |
| **You see who works** | A worker chip on cards, in the list and in the detail: harness, member, and Working, whom it waits for, or when it was last seen. Filters by harness and by member, and a *Waiting for you* shortcut. |
| **Assign to a harness** | Assigning an issue to «Codex» means only agents working from Codex may take it. |
| **Local** | Listens on localhost by default. Everything lives in one SQLite file. |

## Configuration

| Variable | Default | |
|----------|---------|---|
| `PORT` | `3000` | HTTP port (`--port`) |
| `PRISM_HOST` | `127.0.0.1` | Address to listen on (`--host`) |
| `DATA_DIR` | [see installation](docs/installation.md#data-directory) | Where the database lives (`--data-dir`) |
| `ALLOWED_ORIGINS` | localhost, ports 3000 and 5173 | Browser origins allowed, comma-separated. Your public URL behind a reverse proxy |
| `ALLOWED_HOSTS` | none | Extra `Host` names allowed on loopback, for a reverse proxy |
| `PRISM_TRUST_PROXY` | off | Behind a reverse proxy that sets `X-Forwarded-For`: failed sign-ins count per client |
| `PRISM_HARNESSES` | none | More harnesses for agent tokens and assignment, as `id:Label` pairs: `aider:Aider,goose:Goose` |
| `PRISM_NO_UPDATE_CHECK` | off | Skip the check for a new version (`--no-update-check`) |
| `PRISM_EXECUTOR` | off | `1` turns on the legacy agent executor (Prism launching agent CLIs itself). Out of the UI; removed in 2.1 |

The MCP server reads the agent token from the file `PRISM_TOKEN_FILE` names (mode 600) and calls
`KANBAN_API_URL` (default `http://localhost:3000/api/v1`). `PRISM_TOKEN`, the token itself, works
too, but any program of the same user can see it in the environment of the process.

## CLI

```bash
prism start                     # start the server
prism stop                      # stop it (--force to kill it)
prism init                      # data directory and server
prism init --harness <h> --token-file <f>   # connect one agent (claude, hermes, pi, codex)
prism reset-password <email>    # a link to set a new password
prism doctor                    # check the runtime (--json)
prism doctor --url <u> --token-file <f>     # check the connection of an agent
prism update                    # the newest of your channel: @next on the beta, else @latest
prism --help
```


## Docs

- [`docs/installation.md`](docs/installation.md) — install, Docker, data directory, troubleshooting
- [`docs/agent-contract.md`](docs/agent-contract.md) — how an agent takes an issue
- [`docs/harnesses.md`](docs/harnesses.md) — connect Claude Code, Codex, OpenCode, pi or Hermes
- [`docs/mcp-server.md`](docs/mcp-server.md) — MCP tools
- [`docs/endpoints.md`](docs/endpoints.md) — REST API
- [`docs/architecture.md`](docs/architecture.md) — how it is built
- [`docs/README.md`](docs/README.md) — the index of the above
- [`SECURITY.md`](SECURITY.md) — supported versions, and how to report a vulnerability

## Development

```bash
npm install                     # also builds the frontend into dist/
node server.js                  # → http://localhost:3000
cd frontend && npm run dev      # Vite on http://localhost:5173, with the server running
npm test                        # backend tests
cd frontend && npm test         # frontend tests
```

<div align="center">

Node.js (no framework) · React 19 · TypeScript · Tailwind CSS v4 · Vite · Zustand · SQLite (better-sqlite3)

MIT © [Oscar Menendez](https://github.com/oscarmenendezgarcia) · Support the project on [Ko-fi](https://ko-fi.com/oscarmdzgarcia)

</div>
