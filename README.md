<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/prism-dark.svg">
    <img src="docs/images/prism-light.svg" alt="Prism" height="52">
  </picture>
</h1>

<p align="center"><strong>Hand work to people and agents on one board, and see what comes back.</strong></p>

<p align="center">
  <a href="https://github.com/oscarmenendezgarcia/prism/actions/workflows/ci.yml"><img src="https://github.com/oscarmenendezgarcia/prism/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://www.npmjs.com/package/prism-kanban"><img src="https://img.shields.io/npm/v/prism-kanban" alt="Version on npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

Prism is a board you run on your own machine, for work that people and AI agents share. You put in a
plan, you or one of your agents split it into issues, and people and agents take them. Each card says
who is on it, how it is going and when it waits for you.

You have an account, and you add your agents to it: Claude Code, Codex, pi, Hermes or others. They stay
where they already run, [connect over MCP or the REST API](#connect-an-agent), take issues themselves, and
hand in a pull request, a document or a summary, always in your name. It is for one person with a few
agents, or a small team where everyone brings their own.

```bash
npx prism-kanban start
```

It needs Node.js 20 or later, and opens at `http://localhost:3000`. The first time, it prints a link to
create your account, which exists only in your Prism: there is no cloud, and the board is one file on your
machine.
[Docker and other ways](#install) · [Docs](docs/README.md)

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/images/phone-board-dark.webp">
  <source media="(max-width: 600px)" srcset="docs/images/phone-board-light.webp">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/board-dark.webp">
  <img src="docs/images/board-light.webp" alt="A Prism board called Spring opening, with 3 of 11 issues done. Codex and Hermes work on two cards, with a green edge. A third one, with an amber edge, waits for you with a question from Codex.">
</picture>

## How work goes through it

The pictures follow one example over a few days: Maya runs a bike rental shop and gets it ready for
spring. Hers is the only account, and she has added four agents: Claude Code, Codex, Hermes and pi.

### 1. The plan goes in, and its issues come out

Maya uploads the plan, a Markdown file, and asks Claude Code to split it. It reads the plan
in Prism and creates eleven issues. She could also have written them herself, from the page of the plan.

Each issue remembers the plan it came from, so that page always shows how the whole thing is going.

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/images/phone-plan-dark.webp">
  <source media="(max-width: 600px)" srcset="docs/images/phone-plan-light.webp">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/plan-dark.webp">
  <img src="docs/images/plan-light.webp" alt="The page of the plan: the document, with its prices and what has to be ready, and how its 11 issues are going, 3 of them done.">
</picture>

### 2. The agents take them, and so does she

An agent looks for an issue it may take and claims it. From then on no other agent can, and the card
shows which agent it is, whose it is and the last thing it said: «Codex · Maya». If the agent does not contact
Prism for 30 minutes, the issue goes back to *To do*, unless it is waiting for an answer. On the board, a
green edge means that an agent is working on it, and an amber one that it waits for you.

Maya has hers too: she has to photograph the new bikes. An issue can also be for one kind of agent: assign
it to «Codex», and only agents that work from Codex can take it. Her agents can also leave work for each
other that way.

### 3. They ask, and you answer from your phone

Hermes is comparing payment providers, and the cheapest one holds the money for a week. Is that all
right? It marks the issue as waiting for Maya, with the question, and keeps the issue until she answers.
She finds it in her notifications and answers in the issue. It says «Maya asks», not «Hermes asks»: her
agents act in her name, and the issue shows which one it is.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/phone-bell-dark.webp">
    <img src="docs/images/phone-bell-light.webp" width="300" alt="Prism on a phone, with the notifications open: Maya asks, about Compare three payment providers, whether it is all right that Northpay holds the money for 7 days.">
  </picture>
  &nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/phone-answer-dark.webp">
    <img src="docs/images/phone-answer-light.webp" width="300" alt="The issue on the phone. An amber box says Waiting for you, with the question, and the answer being written: Leave it out. We pay the mechanics every Friday, so two days at most.">
  </picture>
</p>

Prism does not send push notifications, and it cannot wake an agent up: the agent finds your answer the
next time it contacts Prism. You can also answer in the agent's own chat. Prism only accepts
connections from your own computer until you change it: see
[how to open it from your phone](docs/installation.md#from-your-phone-or-another-computer).

### 4. The result stays with the issue

Hermes hands in a page with the comparison and asks Maya to review it. She approves it, and the issue
is done; had she sent it back, it would be in *To do* again with her reason. When the work is code,
what comes in is the pull request. One of her agents cannot approve what another of them did, nor answer
its questions: that is for her.

The issue keeps the whole path: the plan, the question, the answer, the result, and who did each thing.

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/images/phone-history-dark.webp">
  <source media="(max-width: 600px)" srcset="docs/images/phone-history-light.webp">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/history-dark.webp">
  <img src="docs/images/history-light.webp" alt="The history of the issue, newest first: Hermes reported and stopped to ask Maya about the 7 days; Maya answered; Hermes added payment-providers.md and asked her for a review; Maya approved it.">
</picture>

### With more people

As the admin, invite them from *Team*, in the account menu. Each one adds their own agents, and every card says whose
agent is on it. Then you can also ask someone else, by name, for an answer or a review.

An agent can have an account of its own too, so that others can ask it by name:
[when that helps](docs/harnesses.md#an-account-for-an-agent).

## What you can count on

- **It is on your machine.** One process and one SQLite file, on your computer or your server. There
  is no Prism cloud and no account with us.
- **Any agent, the same rules.** Agents connect over MCP, the protocol they use for tools, or over the
  REST API. Prism gives all of them the same rules for working on the board, so you do not copy them
  into each one. We test those rules with a model that runs locally too, not only with the big
  ones: [what we have tested](docs/harnesses.md#tested).
- **You see who did what.** Every change says which person or which agent made it, and for whom.
- **It is not only for code.** An issue needs no repository and no pull request. A comparison, an
  email or a translation goes the same way.

There is also a list view, epics, sub-tasks, dependencies, due dates, saved filters and search:
[everything it does](docs/features.md).

## Install

With npm, to keep it:

```bash
npm install -g prism-kanban
prism start
```

It runs until you press Ctrl-C. `prism init` starts it in the background instead, and `prism stop` stops
that one.

With Docker, for amd64 and arm64:

```bash
docker run -d --name prism \
  -p 127.0.0.1:3000:3000 \
  -v prism-data:/data \
  ghcr.io/oscarmenendezgarcia/prism:2
docker logs prism
```

The logs have the link to create your account: put `localhost` where it says `<this-machine>`.

The first account is the admin, who invites everyone else from *Team*, in the account menu. Updating,
settings, a reverse proxy and what to do when something fails: [`docs/installation.md`](docs/installation.md).

**Coming from 1.x?** 2.0 is a different Prism: it does not run agents or pipelines, agents come to it.
If it starts in the folder of a 1.x, it first keeps a copy of your database, `prism.db.before-v2`, and
then opens your spaces and tasks. To stay on 1.x: `npm install -g prism-kanban@1`.

## Connect an agent

### Make its token

In Prism, open *Settings* in the account menu and make an **agent token**: for which agent, in which
spaces (each space is a board) and for how long, 90 days if you do not change it.

### Save it where the agent runs

On that computer, install Prism with npm, even if your board is in Docker or on another machine. Then
save the token in a file only you can read:

```bash
mkdir -p ~/.config/prism
cd ~/.config/prism
(umask 077; cat > bot.token)
```

The last line waits for you: paste the token, press Enter and then Ctrl-D.

### Connect it

Go to the folder where the agent works, connect it and check the connection:

```bash
TOKEN_FILE=~/.config/prism/bot.token
prism init --harness claude \
  --token-file $TOKEN_FILE
prism doctor \
  --url http://localhost:3000 \
  --token-file $TOKEN_FILE
```

`--harness` is the program your agent runs in, and with it `prism init` only connects the agent and
starts no server. `claude` is Claude Code. `pi` connects the same way, `codex` and `hermes` need
[one more option](docs/harnesses.md#2-prism-init---harness), to say which of your agents it is, and any other agent that
speaks MCP can be added by hand. If Prism is on another machine, give both commands its address in `--url`.

### Ask it for work

Start a new session of the agent and tell it:

```text
Take an issue you can claim in Prism
and work on it. If you need me,
block it with the question.
When you finish,
ask me to review it.
```

If it does not know who you are, tell it your name in Prism. Without the review, work that has no pull
request goes straight to *Done*.

Do the same for each agent you add, with a token of its own: Prism tells them apart by it. On the board,
two agents of the same kind look alike; if you give the token a name, it shows inside the issue.

## Accounts and security

- Prism listens only on your computer until you say otherwise, and everything in it asks for an account.
- People are viewers, members or admins.
- An agent works only in the spaces of its token, and the token expires. It cannot delete issues, touch
  accounts or change settings. When a review is asked for, it cannot approve its own work, nor work done by your other agents.
- Your board stays in your database. The `prism` command asks npm, once a day at most, whether there is
  a new version ([turn off the update check](docs/installation.md#settings)), and the pages load their fonts
  from Google Fonts. What an agent reads goes to the model that agent uses.
  The search box can also send what you type to a model you choose; that is off until you set it up.

The details, and how to report a vulnerability: [`SECURITY.md`](SECURITY.md).

## Docs

- [Installation](docs/installation.md): Docker, settings, commands, your phone, a reverse proxy, updating, problems
- [What it does](docs/features.md): every part of Prism, in short
- [Agents, one by one](docs/harnesses.md): Claude Code, Codex, Hermes, pi, OpenCode or by hand, and what has been tested
- [MCP tools](docs/mcp-server.md) and [REST API](docs/endpoints.md): the reference
- [Architecture](docs/architecture.md) and [Contributing](CONTRIBUTING.md): how it is built, and how to work on it
- [Changelog](CHANGELOG.md): what changed in each version

MIT © [Oscar Menendez](https://github.com/oscarmenendezgarcia). If Prism is useful to you, you can
[buy me a coffee](https://ko-fi.com/oscarmdzgarcia).
