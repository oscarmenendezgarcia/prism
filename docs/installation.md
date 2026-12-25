# Prism — Installation

How to install Prism, open it from other devices, set it up and keep it up to date.

---

## Prerequisites

| Requirement | Notes |
|-------------|-------|
| **Node.js ≥ 20** | [nodejs.org](https://nodejs.org) or [nvm](https://github.com/nvm-sh/nvm) |
| **git** | Only for your agents, when they work with code. `prism doctor` counts it as a failure if it is missing |

---

## Install

**If you use 1.7**, read [Coming from 1.x](#coming-from-1x) first: the commands here open its data and convert it.

Run it once, without installing:

```bash
npx prism-kanban@next start      # → http://localhost:3000
```

Or install it:

```bash
npm install -g prism-kanban@next
prism start                      # → http://localhost:3000, until you press Ctrl-C
```

`prism init` starts the server in the background instead, and `prism stop` stops that one.

2.0 is in beta, in the npm channel `next`. Without `@next`, npm installs the stable version, 1.7.

Or with one line, which also installs Node.js if it is missing, and starts Prism in the background:

```bash
curl -fsSL https://raw.githubusercontent.com/oscarmenendezgarcia/prism/v2/install.sh | sh
```

With `| sh -s -- --port 3001 --data-dir ~/prism-beta` at the end instead of `| sh`, the installer keeps apart
from a 1.7. The `prism` command becomes the one of 2.0 all the same.

### Coming from 1.x

2.0 does not run agents or pipelines: agents come to it, with a token. Pipelines, Folio and the
terminal are gone.

To try it apart, with a clean database and your 1.7 as it is, even running:

```bash
npx prism-kanban@next start --port 3001 --data-dir ~/prism-beta
```

Without `--data-dir` it uses the same [data directory](#data-directory) as 1.7, and moves it to 2.0. **Stop 1.7
before**, or both write to the same database. 2.0 first keeps a copy, `prism.db.before-v2`, and then opens the
spaces and tasks as issues. 1.x had no accounts, so the first start asks you to create one.

### Going back to 1.7

Stop 2.0, with Ctrl-C or `prism stop`, and put the copy back in its place. If your
[data directory](#data-directory) is another one, `prism doctor` says which:

```bash
cd ~/.local/share/prism
rm -f prism.db-wal prism.db-shm
mv -i prism.db prism.db.v2
mv prism.db.before-v2 prism.db
npm install -g prism-kanban@1
prism start
```

Your board is as it was the day you moved to 2.0. What you did in 2.0 stays in `prism.db.v2`, and 1.7 does
not have it. If you move to 2.0 again, it makes a new copy.

### First run

With no accounts yet, the server prints a link to create the first one, the admin:

```
[startup] Create the first account: http://localhost:3000/?setup=<code>
```

The code is also in `<dataDir>/setup-code`, and goes away once the admin exists. Whoever opens
the link first becomes the admin, so the code is only for the person who runs the server.

The admin invites the rest of the team from *Team*, in the account menu, as viewers, members or admins.
If the only admin forgets their password, run on the server, as the user that runs Prism:

```bash
prism reset-password <email>     # prints a link, valid for a day
```

### Connect agents

In short, [in the README](../README.md#connect-an-agent). Every agent, with its options, in
[`harnesses.md`](harnesses.md); what an agent does step by step, in
[`agent-contract.md`](agent-contract.md); the tools, in [`mcp-server.md`](mcp-server.md).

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

The image, for amd64 and arm64:

```bash
docker run -d --name prism -p 127.0.0.1:3000:3000 -v prism-data:/data ghcr.io/oscarmenendezgarcia/prism:next
docker logs prism                                   # the first-account link: put localhost where it says <this-machine>
docker exec prism prism reset-password <email>      # if the only admin forgets theirs
```

`:next` follows the betas. `:2`, for every 2.x release, and `:2.0`, only for the fixes of 2.0, come with 2.0.0.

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

## From your phone or another computer

Prism listens on `localhost`, so only your computer can open it. To open it from another device,
listen on every address of the machine:

```bash
prism start --host 0.0.0.0       # then http://<name or address of your computer>:3000
```

With Docker, publish the port without `127.0.0.1:` (`-p 3000:3000`).

Anyone who can reach that address gets the sign-in page, and over plain `http` what you send can be
read on the way. Do it only in a network you trust. The two safer ways are a private network between
your devices, such as a VPN, and listening only on its address (`--host <address>`), or a reverse
proxy with HTTPS.

For a team, open Prism at that address before you invite anyone from *Team*: the link of an invitation has
the address you are using, and one with `localhost` only works on your computer.

An agent on another machine needs that address too:
`prism init --harness <h> --token-file <path> --url http://<address>:3000`.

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

---

## Settings

Environment variables of the server. The flag of `prism start`, if there is one, is between brackets.

| Variable | Default | |
|----------|---------|---|
| `PORT` | `3000` | HTTP port (`--port`) |
| `PRISM_HOST` | `127.0.0.1` | Address to listen on (`--host`) |
| `DATA_DIR` | [see above](#data-directory) | Where `prism.db` lives (`--data-dir`) |
| `ALLOWED_ORIGINS` | localhost, ports 3000 and 5173 | Browser origins allowed, comma-separated. Your public URL behind a reverse proxy. Yours replace the default ones |
| `ALLOWED_HOSTS` | none | Extra `Host` names allowed on loopback, for a reverse proxy |
| `PRISM_TRUST_PROXY` | off | Behind a reverse proxy that sets `X-Forwarded-For`: failed sign-ins count per client |
| `PRISM_HARNESSES` | none | More harnesses for agent tokens and assignment, as `id:Label` pairs: `aider:Aider,goose:Goose` |
| `PRISM_NO_UPDATE_CHECK` | off, on in the Docker image | Any value skips the check for a new version, which the `prism` command makes once a day at most (`--no-update-check`) |
| `PRISM_ARTIFACTS_SPACE_MB` | `200` | How much the documents of a space may take, in MB |
| `PRISM_ARTIFACTS_SPACE_COUNT` | `2000` | How many documents a space may have |
| `PRISM_COMMAND_BAR_MODEL_URL` | none | Experimental. The address of an OpenAI-compatible API, such as `http://127.0.0.1:4000/v1`, for ⌘K to do what you say; what you ask it to do is sent there. Without it, ⌘K only searches |
| `PRISM_COMMAND_BAR_MODEL` | `prism-2b` | The name of that model. `PRISM_COMMAND_BAR_API_KEY`, if it asks for a key |
| `PRISM_EXECUTOR` | off | `1` turns on the legacy agent executor (Prism launching agent CLIs itself). Out of the UI; removed in 2.1 |

The MCP server, which runs next to each agent, reads its own:

| Variable | Default | |
|----------|---------|---|
| `PRISM_TOKEN_FILE` | none | The file with the agent token (mode 600) |
| `PRISM_TOKEN` | none | The token itself, instead of the file. Any program of the same user can see it in the environment of the process |
| `KANBAN_API_URL` | `http://localhost:3000/api/v1` | Where Prism is |

---

## Commands

```bash
prism start [--port <n>] [--host <addr>] [--data-dir <path>] [--silent]
prism stop [--force]                       # the server prism init started; waits up to 35 s, --force kills it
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
is never carried onto a prerelease: that step is yours. When your channel has nothing newer,
`prism update` tells you what the other channel has and gives the `npm install -g prism-kanban@…`
to ask for it. Then start Prism again.

---

## Uninstalling

```bash
prism stop
npm uninstall -g prism-kanban
rm -rf ~/.local/share/prism      # the data, if it is in the default place
```

---

## Troubleshooting

### `libatomic.so.1: cannot open shared object file`

Recent versions of Node.js need that library, and a minimal Linux may not have it. On Debian and Ubuntu:

```bash
sudo apt install libatomic1
```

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
