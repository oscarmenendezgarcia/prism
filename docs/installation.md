# Prism — Installation

How to install Prism, open it from other devices, set it up and keep it up to date.

---

## Prerequisites

| Requirement | Notes |
|-------------|-------|
| **Node.js ≥ 22** | [nodejs.org](https://nodejs.org) or [nvm](https://github.com/nvm-sh/nvm) |
| **git** | Only for your agents, when they work with code. `prism doctor` counts it as a failure if it is missing |

---

## Install

Prism 2.0 is in beta. If you have 1.x, install 2.0 over it with `npm install -g prism-kanban`, because `npx` would
start the 1.x: 2.0 starts from scratch, and leaves the old database as it was.

Run it once, without installing:

```bash
npx prism-kanban start           # → http://localhost:3000
```

Or install it:

```bash
npm install -g prism-kanban
prism start                      # → http://localhost:3000, until you press Ctrl-C
```

`prism init` starts the server in the background instead, and `prism stop` stops that one.

Or with one line, which also installs Node.js if it is missing, and starts Prism in the background:

```bash
curl -fsSL https://raw.githubusercontent.com/oscarmenendezgarcia/prism/main/install.sh | sh
```

What you add after `sh -s --` goes to `prism init`, such as `| sh -s -- --port 3001`.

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

If yours was made by 2.0.0-beta.1, the file is `prism.db`, and is opened where it is.

The documents, videos and audio of the issues are in that file too, so a copy of it is a copy of everything.
While Prism runs, make it with SQLite, which also takes what is still in `prism-2.db-wal`:
`sqlite3 prism-2.db ".backup copy.db"`. A space holds up to 2000 MB of them
(`PRISM_ARTIFACTS_SPACE_MB`), and every copy weighs as much as they do. Deleting them does not make the
file smaller: what comes next uses the room.

Next to it, `push-key` signs the notifications to iPhones. Leave it out of a copy you mean to open somewhere else:
without it, that Prism tells no phone of this one. If it is lost, Prism makes another, and each phone gets it the
next time Prism is opened there.

---

## `prism init`

Sets the server up. Safe to run again.

1. Creates the data directory.
2. Starts the server in the background (`--no-start` skips it) and prints the first-account
   link.
3. Says how to connect each agent.

It writes no MCP configuration. Each agent is connected on its own, [with one line that Prism gives
you](harnesses.md#with-one-line). By hand, with its own agent token in a file only you can read:

```bash
(umask 077; cat > ~/.config/prism/ares.token)          # the agent token from account menu → Agents & API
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
docker run -d --name prism -p 127.0.0.1:3000:3000 -v prism-data:/data ghcr.io/oscarmenendezgarcia/prism
docker logs prism                                   # the first-account link: put localhost where it says <this-machine>
docker exec prism prism reset-password <email>      # if the only admin forgets theirs
```

With no tag it is the newest release, or the newest beta of 2.0 until 2.0.0 is out. Each version has its own tag. `:2`, for every 2.x release, and `:2.0`,
only for the fixes of 2.0, come with 2.0.0.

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

An agent on another machine needs that address too: open Prism there, and the line that connects the agent
has it.

---

## Notifications on an iPhone

What waits for you can reach your iPhone or iPad with Prism closed: the questions of your agents, and the work to
review. It needs iOS 18.4 or later, and each person turns it on in their own phone:

1. **Open Prism at an `https` address.** iOS allows it nowhere else. How to get one is below.
2. **Add it to the Home Screen:** in Safari, *Share › Add to Home Screen*. If it offers *Open as Web App*, leave it on.
3. **Open it from its icon** and sign in. Under the bell, press **Turn on**, and allow it.

An icon you already had works if it opens Prism without the bars of the browser, at that same address. If not, remove
it and add it again.

**An `https` address.** Prism does not make one: put something in front of it that does.

- Only for your own devices, with [Tailscale](https://tailscale.com/docs/features/tailscale-serve):
  `tailscale serve --bg --https=443 http://127.0.0.1:3000` gives `https://<computer>.<tailnet>.ts.net`.
  It opens only in your tailnet, though the name is written in the public list of certificates. Set
  `ALLOWED_HOSTS` to it. `tailscale serve --https=443 off` takes it away.
- For a team, a [reverse proxy](#behind-a-reverse-proxy) with a certificate. It has to pass on the `Host`, and set
  `X-Forwarded-Proto` to `https`: a notification opens the address you turned it on from.

The first time you open Prism at its new address you sign in once more, and choose the theme again.

**What goes through Apple.** The computer that runs Prism calls `*.push.apple.com`, so it needs a way out to the
internet. A notification says who asks and what: the question, or the title of the issue. It travels encrypted for
that phone, and Apple cannot read it.

**Who can read it.** Whoever sees the phone, if it shows it while locked. To hide the text until you unlock it:
*Settings › Notifications › Prism › Show Previews › When Unlocked*.

On a phone where they were allowed, whoever signs in to Prism gets their own, without pressing anything.

**To stop them,** turn them off in *Settings › Notifications › Prism*, sign out, or delete the icon.
They also stop when Prism has not been opened from its icon for 30 days, because its session ends: open it there and
sign in again to get them back.

---

## Behind a reverse proxy

Prism listens on `127.0.0.1` by default. Behind a proxy on the same machine:

| Variable | Set it to |
|----------|-----------|
| `ALLOWED_HOSTS` | The public host name, such as `prism.example.com`, when the proxy passes it on as `Host` |
| `ALLOWED_ORIGINS` | The public URL, such as `https://prism.example.com`, when it does not |
| `PRISM_TRUST_PROXY` | `1`, when the proxy sets `X-Forwarded-For` |

If the proxy limits what may be uploaded, as nginx does to 1 MB, raise it to 200 MB
(`client_max_body_size 200m`): what the largest video or audio weighs.

---

## Settings

Environment variables of the server. The flag of `prism start`, if there is one, is between brackets.

| Variable | Default | |
|----------|---------|---|
| `PORT` | `3000` | HTTP port (`--port`) |
| `PRISM_HOST` | `127.0.0.1` | Address to listen on (`--host`) |
| `DATA_DIR` | [see above](#data-directory) | Where the database lives (`--data-dir`) |
| `ALLOWED_ORIGINS` | localhost, ports 3000 and 5173 | Browser origins allowed, comma-separated. Your public URL behind a reverse proxy. Yours replace the default ones |
| `ALLOWED_HOSTS` | none | Extra `Host` names allowed on loopback, for a reverse proxy |
| `PRISM_TRUST_PROXY` | off | Behind a reverse proxy that sets `X-Forwarded-For`: failed sign-ins count per client |
| `PRISM_HARNESSES` | none | More harnesses for agent tokens and assignment, as `id:Label` pairs: `aider:Aider,goose:Goose` |
| `PRISM_WEBHOOK_HOSTS` | none | Hosts of this machine or its network that Prism may call when an agent has its answer, with their port, comma-separated: `127.0.0.1:8644,agents.lan`. Any member can then have Prism call them, over http too. Without it, only public `https` addresses ([webhooks](endpoints.md#agent-webhooks)) |
| `PRISM_NO_UPDATE_CHECK` | off, on in the Docker image | Any value skips the check for a new version, which the `prism` command makes once a day at most (`--no-update-check`) |
| `PRISM_GITHUB_TOKEN` | none | A GitHub key to [read pull requests](#pull-requests-of-github) of private repositories |
| `PRISM_ARTIFACTS_SPACE_MB` | `2000` | How much the documents, videos and audio of a space may take, in MB |
| `PRISM_ARTIFACTS_SPACE_COUNT` | `2000` | How many documents a space may have |
| `PRISM_COMMAND_BAR_MODEL_URL` | none | Experimental. The address of an OpenAI-compatible API, such as `http://127.0.0.1:4000/v1`, for ⌘K to do what you say; what you ask it to do is sent there. Without it, ⌘K only searches |
| `PRISM_COMMAND_BAR_MODEL` | `prism-2b` | The name of that model. `PRISM_COMMAND_BAR_API_KEY`, if it asks for a key |
| `PRISM_EXECUTOR` | off | `1` turns on the legacy agent executor (Prism launching agent CLIs itself). Out of the UI; removed in 2.1 |

### Pull requests of GitHub

An issue handed in with a pull request of github.com says how it is going there. Prism only reads, and only
from `https://api.github.com`. Public repositories need no key, but GitHub answers 60 requests an hour
without one, to everything that asks from your address. Prism keeps what it reads and asks again only when
someone looks: an open pull request, at most every 15 minutes, or every 3 while its tests run. The board spends
at most half of them; the rest are for the issues you open. When there are none left, the issue says until when.

For private repositories, or to see changes sooner (2 minutes, and 30 seconds while the tests run), make a
[fine-grained token](https://github.com/settings/personal-access-tokens/new) with access only to the
repositories of this Prism, and only to **read**: *Pull requests*, *Actions* and *Commit statuses*. Start the server with it as `PRISM_GITHUB_TOKEN`.

- **Who sees what it reads:** anyone who can hand in an issue here can see the state, commit titles and first
  lines of the comments of any pull request that key can read. Give it no other repository.
- No answer or log of Prism carries the key, and the programs it starts do not inherit it. Any program of the same
  user can still see it in the environment Prism was started with.
- The tests of a private repository are told by workflow, and not one by one: GitHub does not let a
  fine-grained token read them. It says *Checks passed* only when GitHub calls it ready to merge: nothing
  pending or failed, no conflicts and no required review missing. Until then, *Open*.

The MCP server, which runs next to each agent, reads its own:

| Variable | Default | |
|----------|---------|---|
| `PRISM_TOKEN_FILE` | none | The file with the agent token (mode 600) |
| `PRISM_TOKEN` | none | The token itself, instead of the file. Any program of the same user can see it in the environment of the process |
| `KANBAN_API_URL` | `http://localhost:3000/api/v1` | Where Prism is |
| `PRISM_UPLOAD_DIRS` | none | Folders the agent may upload files from besides the one it works in: absolute paths, separated by `:` (`;` on Windows) |

---

## Commands

```bash
prism start [--port <n>] [--host <addr>] [--data-dir <path>] [--silent]
prism stop [--force]                       # the server prism init started; waits up to 35 s, --force kills it
prism init [--data-dir <path>] [--no-start]
prism connect "<link>"                      # connect the agent of this folder, with the line Prism gives
prism init --harness <h> --token-file <path> [--url <server url>]   # the same, by hand
prism reset-password <email>
prism doctor [--json]                      # Node, git, better-sqlite3, claude (a warning unless PRISM_EXECUTOR=1), data dir, server
prism doctor --url <server url> --token-file <path>   # the connection of an agent
prism update                               # the newest version; a release never takes a beta
prism --version
prism --help
```

---

## Updating

```bash
prism update
```

A beta takes the next beta or the release, whichever is newer. A release never takes a beta: `prism update`
says when there is one, with the command to install it. It never installs an older version than yours. Then start Prism again.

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

Recent versions of Node.js need that library, and a minimal Linux may not have it. `install.sh` stops there and
says so. Install it, and run it again:

| OS | Fix |
|----|-----|
| Debian, Ubuntu | `sudo apt install libatomic1` |
| Fedora, RHEL | `sudo dnf install libatomic` |
| openSUSE | `sudo zypper install libatomic1` |

### `prism: command not found`

The npm global bin directory is not on your `PATH`:

```bash
export PATH="$(npm prefix -g)/bin:$PATH"
```

Add that line to your shell profile to keep it.

### `node-gyp` errors while installing

`better-sqlite3` is compiled when no prebuilt binary fits your platform. With Node.js 20 there is none:
install Node.js 22 or later. Otherwise, install what it needs to compile:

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
