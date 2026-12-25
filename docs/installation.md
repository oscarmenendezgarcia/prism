# Prism — Installation

Prism 2.0 is in beta, on the npm channel `next`. It does not open the data of 1.x: it starts from
scratch, and leaves [the old database](#data-directory) as it was.

---

## Prerequisites

| Requirement | Notes |
|-------------|-------|
| **Node.js ≥ 20** | [nodejs.org](https://nodejs.org) or [nvm](https://github.com/nvm-sh/nvm) |
| **git** | For agents that open pull requests; `prism doctor` checks it |

---

## Install

Run it once, without installing:

```bash
npx prism-kanban@next start      # → http://localhost:3000
```

Or install it:

```bash
npm install -g prism-kanban@next
prism start
```

`@next` is the beta channel. The stable channel — 1.7 until 2.0 is released — is what
`npm install -g prism-kanban` and the one-liner take:

```bash
curl -fsSL https://raw.githubusercontent.com/oscarmenendezgarcia/prism/main/install.sh | sh
```

It installs Node if it is missing, then the release, and runs `prism init` at the end. For the
beta afterwards: `npm install -g prism-kanban@next`.

### First run

With no accounts yet, the server prints a link to create the first one, the admin:

```
[startup] Create the first account: http://localhost:3000/?setup=<code>
```

The code is also in `<dataDir>/setup-code`, and goes away once the admin exists. Whoever opens
the link first becomes the admin, so the code is only for the person who runs the server.

The admin invites the rest of the team from *user menu → Team*, as viewers, members or admins.
If the only admin forgets their password, run on the server, as the user that runs Prism:

```bash
prism reset-password <email>     # prints a link, valid for a day
```

### Connect agents

See [Connect an agent](../README.md#connect-an-agent) in the README, the contract in
[`agent-contract.md`](agent-contract.md), and the tools in [`mcp-server.md`](mcp-server.md).

---

## Data directory

Everything lives in `prism-2.db`, a SQLite file in the data directory. It is resolved in this
order:

| Source | Path |
|--------|------|
| `--data-dir <path>` or `DATA_DIR` | that path |
| A git checkout of Prism | `./data/` next to `server.js` |
| `XDG_DATA_HOME` set | `$XDG_DATA_HOME/prism` |
| Otherwise | `~/.local/share/prism` |

A global npm install lands on one of the last two.

`prism.db`, in the same place, is the database of a 1.x. Prism 2 does not convert it, write in it or
delete it. If yours was made by 2.0.0-beta.1, which used that name too, it is opened where it is and there
is no `prism-2.db`.

The documents and videos of the issues are in that file too, so a copy of it is a copy of everything.
While Prism runs, make it with SQLite, which also takes what is still in `prism-2.db-wal`:
`sqlite3 prism-2.db ".backup copy.db"`. A space holds up to 2000 MB of them
(`PRISM_ARTIFACTS_SPACE_MB`), and every copy weighs as much as they do. Deleting them does not make the
file smaller: what comes next uses the room.

---

## `prism init`

Sets the server up. Safe to run again.

1. Creates the data directory.
2. Starts the server in the background (`--no-start` skips it) and prints the first-account
   link.
3. Says how to connect each agent.

It writes no MCP configuration. Each agent is connected on its own, with its own agent token in
a file only you can read, where its harness reads it for that agent alone:

```bash
(umask 077; cat > ~/.config/prism/ares.token)          # the agent token from user menu → Settings → Agent tokens
prism init --harness claude --token-file ~/.config/prism/ares.token            # from the agent's folder
prism init --harness hermes --profile ares --token-file ~/.config/prism/ares.token
prism init --harness pi --token-file ~/.config/prism/ares.token --url http://localhost:4000
```

The entry gets the path of the file as `PRISM_TOKEN_FILE`, never the token. Every harness, and
where each one goes: [`harnesses.md`](harnesses.md). `prism init --token` is gone: it wrote the
token into the user scope of `~/.claude.json`, shared by every Claude Code session of the user.

---

## Docker

The beta's image, for amd64 and arm64:

```bash
docker run -d --name prism -p 127.0.0.1:3000:3000 -v prism-data:/data ghcr.io/oscarmenendezgarcia/prism:next
docker logs prism                                   # the first-account link
docker exec prism prism reset-password <email>      # if the only admin forgets theirs
```

Or from a clone of the repository, which builds the same image:

```bash
docker compose up -d --build     # → http://localhost:3000
docker compose logs prism        # the first-account link
```

The board is kept in the `prism-data` volume (`/data` in the container). Inside the container
Prism listens on all addresses; both commands publish the port on `127.0.0.1` only. To reach it
from the network, publish it without `127.0.0.1:` (anyone who can reach that port reaches the
sign-in page), or put a reverse proxy in front. Set `PORT` to change the host port of
`docker compose`. The image has no agent CLIs: agents work from their own harness and connect
with a token.

---

## Behind a reverse proxy

Prism listens on `127.0.0.1` by default. Behind a proxy on the same machine:

| Variable | Set it to |
|----------|-----------|
| `ALLOWED_HOSTS` | The public host name, such as `prism.example.com`, when the proxy passes it on as `Host` |
| `ALLOWED_ORIGINS` | The public URL, such as `https://prism.example.com`, when it does not |
| `PRISM_TRUST_PROXY` | `1`, when the proxy sets `X-Forwarded-For` |

If the proxy limits what may be uploaded, as nginx does to 1 MB, raise it to 200 MB
(`client_max_body_size 200m`): what the largest video weighs.

To listen on another address, use `--host <addr>` or `PRISM_HOST`.

---

## Commands

```bash
prism start [--port <n>] [--host <addr>] [--data-dir <path>] [--silent]
prism stop [--force]                       # waits up to 35 s; --force kills it
prism init [--data-dir <path>] [--no-start]
prism init --harness <h> --token-file <path> [--url <server url>]   # connect one agent
prism reset-password <email>
prism doctor [--json]                      # Node, git, better-sqlite3, claude (a warning unless PRISM_EXECUTOR=1), data dir, server
prism doctor --url <server url> --token-file <path>   # the connection of an agent
prism update                               # the newest of your channel: @next on a beta, else @latest
prism --version
prism --help
```

---

## Updating

```bash
prism update
```

It follows the channel installed: a beta follows `@next`, a release `@latest`, and it never
installs an older version than yours — the version it compared is the one it installs. A release
is never carried onto a prerelease: 2.0 starts on a clean database, so that step is yours. When
your channel has nothing newer, `prism update` tells you what the other channel has and gives the
`npm install -g prism-kanban@…` to ask for it. By hand, the same:

## Uninstalling

```bash
prism stop
npm uninstall -g prism-kanban
rm -rf ~/.local/share/prism      # the data, if it is in the default place
```

---

## Troubleshooting

### `prism: command not found`

The npm global bin directory is not on your `PATH`:

```bash
export PATH="$(npm prefix -g)/bin:$PATH"
```

Add that line to your shell profile to keep it.

### `node-gyp` errors while installing

`better-sqlite3` is compiled when no prebuilt binary fits your platform.

| OS | Fix |
|----|-----|
| macOS | `xcode-select --install` |
| Ubuntu/Debian, WSL | `sudo apt install build-essential python3` |
| RHEL/Fedora | `sudo dnf groupinstall "Development Tools"` |

### `FORBIDDEN_HOST` or `FORBIDDEN_ORIGIN`

The request came through a name or an origin Prism does not know. Add it to `ALLOWED_HOSTS` or
`ALLOWED_ORIGINS`.

### Port in use

Prism does not start, and touches no data. Stop what uses the port, or choose another:
`prism start --port 8080`, or `PORT=8080`.
