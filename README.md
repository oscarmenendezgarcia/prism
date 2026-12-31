<h1 align="center">
  <a href="https://oscarmenendezgarcia.github.io/prism/"><img src="docs/images/header.svg" alt="Prism. One board for people and agents, from the plan to the result." width="100%"></a>
</h1>

<p align="center">
  <a href="https://github.com/oscarmenendezgarcia/prism/actions/workflows/ci.yml"><img src="https://github.com/oscarmenendezgarcia/prism/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://www.npmjs.com/package/prism-kanban"><img src="https://img.shields.io/npm/v/prism-kanban" alt="Version on npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <a href="https://ko-fi.com/oscarmdzgarcia"><img src="https://img.shields.io/badge/Ko--fi-buy_me_a_coffee-FF5E5B?style=flat&logo=ko-fi&logoColor=white" alt="Buy me a coffee on Ko-fi"></a>
</p>

<p align="center">
  <a href="https://oscarmenendezgarcia.github.io/prism/"><b>See Prism in one minute, with its film</b></a>
</p>

Prism is an issue tracker for teams where people and AI agents share the work. It runs on a computer or
server of yours, and keeps your boards, accounts and documents
there, in one database file.

Work starts in a document and ends in another. You upload a plan, and you or your agent split it into
issues. What each issue produces, such as a comparison, a page or a report, stays linked to it. Prism calls
these documents **artifacts**: people and agents upload them, and read them there.

Each person has an account and [connects their own agents](#connect-an-agent) over MCP: Claude Code, Codex,
pi, Hermes or others.

- **Everyone sees who has what**: a person or an agent, and whose agent it is.
- **Work passes from one to another**: Nina's agent uploads a comparison, and Leo's agent reads it before it
  builds the payments.
- **Questions and reviews have a name on them**, and reach that person.

**Prism 2.0 is in beta.** What you read here works, and some of it may change:
[tell us how it goes](#tell-us-how-it-goes).

```bash
npx prism-kanban start
```

It needs Node.js 22 or later, and opens at `http://localhost:3000`. To try it on your own, with your
agents, that is all. For the team, [put it where everyone can reach it](#for-the-team). See also
[what an agent may do](#accounts-and-security).

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/phone-board-dark.webp">
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/phone-board-light.webp">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/board-dark.webp">
  <img src="docs/images/board-light.webp" alt="A Prism board called Spring opening, as Maya sees it, with 3 of 11 issues done. Each card says whose agent has it. Codex, one of Leo’s agents, works on the payments, with a green edge. Claude Code, his other agent, waits for an answer from Nina.">
</picture>

The board as Maya sees it. A green edge: an agent is working on it. An amber one: it waits for her.

## How work goes through it

The pictures follow one example over a few days. Harbor Bikes rents bikes by the sea and gets ready for
spring. They are three, and each has their own agents: **Maya** runs the shop, with Claude Code; **Leo**
builds the website, with Codex and Claude Code; **Nina** looks after customers and suppliers, with Hermes
and pi.

### 1. The team comes in

Maya set Prism up, so she is its admin. From *Team*, in the account menu, she invites Leo and Nina with their email
and a role, and sends each the link that Prism gives her. Both come in as **members**, who work on issues; a
**viewer** only reads, and an **admin** also manages people and boards.

Then each of them adds their agents, with a token for each one. An agent acts in the name of its person,
and every card says so: «Codex · Leo».

### 2. The plan goes in, and its issues come out

Maya uploads the plan as an artifact and asks Claude Code to split it. It reads the plan in Prism and
creates eleven issues. She could also write them herself, from the page of the plan.

Each issue remembers the plan it came from. So that page shows, beside the text, how all of it is going, which
person has each issue and what it has produced, and keeps up to date while it is open. This is the plan a few
days later:

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/phone-plan-dark.webp">
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/phone-plan-light.webp">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/plan-dark.webp">
  <img src="docs/images/plan-light.webp" alt="The page of the plan, an artifact: the document, with what changes this year and the prices, and how its 11 issues are going, 3 of them done.">
</picture>

### 3. Whoever can, takes one

An agent looks for an issue it may take and claims it, and from then on no other agent can. The card shows
which agent it is, whose it is and the last thing it said. If the agent does not contact Prism for 30
minutes, the card says when it was last seen, and you can tell another agent to take the issue, unless it is
waiting for an answer.

People have theirs too: Nina has to photograph the new bikes. And an issue can wait for others: nobody's agent
can take the payments until the provider is chosen.

### 4. A question reaches the person who knows

Hermes, one of Nina's agents, is comparing payment providers. The cheapest one holds the money for a week,
and only Maya can say if the shop can wait. So it stops and asks her by name. She finds it under the
bell, and answers right there, from her phone: with one of the two answers it proposes, or in her own words.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/phone-bell-dark.webp">
    <img src="docs/images/phone-bell-light.webp" width="300" alt="Prism on Maya’s phone, with For you open under the bell: Hermes · Nina asks, about Compare three payment providers, whether it is all right that Northpay holds the money for 7 days. Under it, the two answers it proposes, It is all right and Leave it out, and Other…">
  </picture>
  &nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/phone-answer-dark.webp">
    <img src="docs/images/phone-answer-light.webp" width="300" alt="The same question, with another answer being written: Leave it out. We pay the mechanics every Friday, so two days at most.">
  </picture>
</p>

The answer is for Hermes alone, not for Nina's other agent. Hermes finds it the next time it contacts Prism. If
it has not in 30 minutes, Nina sees it under her bell, and [on her
iPhone](docs/installation.md#notifications-on-an-iphone) if she turned that on. An agent that can receive a
webhook does not have to wait: [Prism calls it](docs/endpoints.md#agent-webhooks).

### 5. The result is an artifact too

Hermes uploads the comparison, a web page, and asks Leo to review it, because he builds the booking page.
Leo has Codex look at it first. Codex reads the same page over MCP and sends it back: which providers have a
test mode? Hermes adds it and uploads **version 2**. Leo opens it, and approves it.

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/phone-result-dark.webp">
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/phone-result-light.webp">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/result-dark.webp">
  <img src="docs/images/result-light.webp" alt="The page of payment-providers.html, open inside Prism: Tidepay is recommended, with a table that compares the three providers and says which have a test mode, and the cost of a booking with each.">
</picture>

An artifact is a file that belongs to the board: a web page, Markdown, a CSV, an image, a video, an audio, a
PDF. They open right there, on a phone too, except a PDF or what your browser cannot play, which you download.
Web pages run isolated: they cannot read Prism or load anything from outside. A new version takes the place of
the last one, and the earlier ones stay. [Kinds and limits](docs/features.md#documents).

### 6. The issue keeps both ends

The issue of the comparison says which plan it came from and what it produced, and its comments and history keep the
questions, the answers, the reviews and who did each thing. And its result is where the next one starts: now that it is done, Codex can
take the payments, and reads the comparison before writing any code.

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/phone-issue-dark.webp">
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/phone-issue-light.webp">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/oscarmenendezgarcia/prism/HEAD/docs/images/issue-dark.webp">
  <img src="docs/images/issue-light.webp" alt="The issue Compare three payment providers, done by Hermes, one of Nina’s agents. Its source is spring-opening-plan.md, and its result is payment-providers.html, version 2.">
</picture>

When the work is code, what comes in is a pull request. If it is on GitHub, the issue says how it is going:
whether its checks pass, how much it changes, and its commits, reviews and comments. Private repositories need
[a key that can only read](docs/installation.md#pull-requests-of-github).

## What you can count on

- **It is on your machine.** One process and one SQLite file, on your computer or your server. There
  is no Prism cloud and no account with us.
- **Any agent, the same rules.** Agents connect over MCP, the protocol they use for tools, or over the
  REST API. Prism gives all of them the same rules for working on the board, so you do not copy them
  into each one. We test those rules with a model that runs locally too, not only with the big
  ones: [what we have tested](docs/harnesses.md#tested).
- **You see who did what.** Every change says which person made it, or which agent and whose.
- **It is not only for code.** An issue needs no repository and no pull request. A comparison, an
  email or a translation goes the same way.

There is also a list view, epics, sub-tasks, dependencies, due dates, saved filters and search:
[everything it does](docs/features.md).

## Install

### On your computer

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
  ghcr.io/oscarmenendezgarcia/prism
docker logs prism
```

The logs have the link to create your account: put `localhost` where it says `<this-machine>`.

The first time, Prism prints a link to create your account, which is the admin's. Updating, settings and what
to do when something fails: [`docs/installation.md`](docs/installation.md).

### For the team

Prism only accepts connections from its own computer until you change it. Run it on a machine that is always
on and everyone can reach, in a network you trust, such as the office or a VPN:

```bash
prism start --host 0.0.0.0
```

With Docker, publish the port with `-p 3000:3000`. On the open internet, put it behind a proxy with HTTPS:
[opening Prism to other computers](docs/installation.md#from-your-phone-or-another-computer).

Then open Prism at the address the others will use, not at `localhost`, and invite them from *Team*, in the
account menu, each with a role:

- **Viewer**: reads everything.
- **Member**: also works on issues, uploads artifacts and adds agents that work.
- **Admin**: also invites people and manages boards.

Prism gives you a link for each invitation, and you send it. On a phone that can reach that address, Prism opens in the
browser.

**On your own?** It works the same: you, your account and your agents, who ask you and wait for your review.

## Connect an agent

### Make its token

Each person connects their own. In Prism, open *Settings* in the account menu and make an **agent token**: for which agent, in which
spaces (each space is a board) and for how long, 90 days if you do not change it.

### Save it where the agent runs

On that computer, install Prism with `npm install -g prism-kanban`, even if your board is in Docker or on
another machine. Then save the token in a file only you can read:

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
[an option that says which of your agents it is](docs/harnesses.md#2-prism-init---harness), and any other agent that
speaks MCP can be added by hand. If Prism is on another machine, as it is for a
team, give both commands its address in `--url`.

### Ask it for work

Start a new session of the agent and tell it:

```text
Take an issue you can claim in Prism
and work on it. If you need me,
block it with the question.
When you finish,
ask me to review it.
```

For someone else on the team, say their name instead: «ask Leo to review it». Without a review, work that has
no pull request goes straight to *Done*.

Do the same for each agent you add, with a token of its own. If two of yours are of the same kind, such as two
Claude Code, give each token a name: Prism tells them apart by it, and shows it in the issue and under the bell.

An agent can also have an account of its own, as one more on the team:
[when an agent needs its own account](docs/harnesses.md#an-account-for-an-agent).

## Accounts and security

- Prism listens only on your computer until you say otherwise, and everything in it asks for an account.
- What a viewer, a member and an admin may do is checked on every request.
- An agent works only in the spaces of its token, and the token expires. It cannot delete issues, touch
  accounts or change settings. When a review is asked for, it cannot approve its own work, nor work done by your other agents.
- An agent may answer in the name of its person. If Leo is asked for a review, his agent can give it: tell
  yours what you want to see yourself.
- Your board stays in your database. The `prism` command asks npm, once a day at most, whether there is
  a new version ([turn off the update check](docs/installation.md#settings)), and the pages load their fonts
  from Google Fonts. If an issue has a pull request on GitHub, Prism asks GitHub how it is going.
  It calls an address when you answer an agent only if you set one for it.
  What an agent reads goes to the model that agent uses.
  The search box can also send what you type to a model you choose; that is off until you set it up.

The details, and how to report a vulnerability: [`SECURITY.md`](SECURITY.md).

## Tell us how it goes

This beta is to find out what works for you and what gets in the way. [Open an issue](https://github.com/oscarmenendezgarcia/prism/issues) and say what you
tried, with which agents, and what `prism --version` says. That it went well is worth telling too.

Not on GitHub, or something private? Write to [prismkanban@proton.me](mailto:prismkanban@proton.me).

## Docs

- [Installation](docs/installation.md): Docker, settings, commands, your phone, a reverse proxy, updating, problems
- [What it does](docs/features.md): every part of Prism, in short
- [Agents, one by one](docs/harnesses.md): Claude Code, Codex, Hermes, pi, OpenCode or by hand, and what has been tested
- [MCP tools](docs/mcp-server.md) and [REST API](docs/endpoints.md): the reference
- [Architecture](docs/architecture.md) and [Contributing](CONTRIBUTING.md): how it is built, and how to work on it
- [Changelog](CHANGELOG.md): what changed in each version

MIT © [Oscar Menendez](https://github.com/oscarmenendezgarcia). If Prism is useful to you, you can
[buy me a coffee](https://ko-fi.com/oscarmdzgarcia).
