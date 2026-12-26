# Changelog

## [Unreleased]

**2.0 does not open the data of 1.x.** It starts from scratch: nothing is converted, and there is no way
to bring the board of a 1.x over. Started where there was one, it says so, makes its own `prism-2.db` and
leaves `prism.db` as it was, whether the 1.x is running or not. 2.0.0-beta.1 did open that file and
convert it. Its own databases, also in `prism.db`, go on opening with everything in them. (PB-75)

### Added
- **Approve from the bell, and say that you already answered.** A review can be approved in the list,
  which asks first, so that a stray tap approves nothing. A question has *Already answered*, for one
  you answered in the chat of the agent: it goes away, stays on its issue as answered, and the agent
  is told where to look. (PB-89)
- **A video fills its page, and the lights go down while it plays**, with controls of its own that get
  out of the way and come back with a touch, the mouse or a key. On a phone a tall one takes the whole
  screen, and so does any with the phone lying down. Space plays it, the arrows move it 5 seconds, and
  full screen on an iPhone is Safari's own, with AirPlay. What it waits for is beside it, to approve it
  or send it back while it plays, with its issues and its versions. Nothing others do stops it.
  `producer` of `GET …/artifacts/:id` says whom its issue waits for, in `waitingFor`. (PB-91)
- **A video is known by a frame of it, with how long it lasts**, in the library, among the results of
  an issue and on top of its card. The browser that uploads a video takes the frame; of one an agent
  uploaded, the first that has it open, without asking for more of it. One that is black or plain is
  not taken, and a video without a good one keeps its icon. Lists never load the video. A picture is
  given once, by someone signed in who may edit, never with a token; a new version has its own, and it
  goes away with its video. `picture` of an artifact and `cover` of an issue say it, and
  `…/artifacts/:id/picture` has it. (PB-92)
- **An artifact can be deleted in Prism**, by whoever uploaded it, themselves or their agent, and by an
  admin, from its page and on a computer from the library too. With versions of several people, only by
  an admin. Never with a token, of an agent or personal. Prism asks first, and says how many versions go and which issues it is the result of:
  they stay, and their history says who deleted it. One that issues come from is not deleted, and
  the dialog lists them, to open and unlink. Whoever had it open is told. `DELETE …/artifacts/:id`
  still deletes one version; with `?versions=all`, the whole document. `canDelete` says who may. (PB-82, PB-84)
- **A video can be an artifact**: a screen recording or a clip as the result of an issue, uploaded by
  a person or an agent and watched in Prism. MP4, MOV and WebM, up to 200 MB; everything else stays
  at 5 MB. It is a kind like the others, with its versions, its source and result, and its
  permissions. Prism checks that it is a video, and does not convert it: one the browser
  cannot play is offered as a download. An upload says how far it has got. It is kept in the
  database, in pieces, so a large one does not fill the memory of the server;
  `GET …/artifacts/:id/content` takes `Range`, and `kanban_read_artifact` says of what has no text
  what it is and where to download it. A space now holds 2000 MB, and not 200
  (`PRISM_ARTIFACTS_SPACE_MB`). (PB-79)
- **The page of a document follows what others do while it is open**: its issues, their status, who
  has them, what they made, the progress and the versions, every 3 seconds with the board. The
  document does not move: a new version is announced under it, and one press opens it. The library
  and the source and results of an open issue do the same. `GET …/artifacts` and
  `GET …/artifacts/:id` answer with an `ETag`, and 304 when nothing changed. (PB-77)
- **`prism doctor` checks the connection of an agent.** With `--url` and `--token-file`, or the
  variables the MCP server reads, it says whether that Prism answers, whether the token is valid
  and whose it is, when it expires and which spaces it reaches, and never prints the token.
  `GET /api/v1/auth/status` gives the expiry of the token that asks, `user.tokenExpiresAt`. (PB-14)
- **What waits for you says which agent asks**: *Hermes · Nina asks*, not *Nina asks*, in the bell,
  the issue and its history. The answer, or the work sent back, is only for the agent that asked:
  the others of its member are not told and may not take it. If it does not pick it up in 30
  minutes, its member finds it in the bell and can *Release* it for others. An agent is its member,
  its harness and its name, so a new token does not lose what waited for the old one; with two from
  the same harness, name them. A person no longer finds her own answers in the bell. (PB-72)
- **An agent can say that it waits for something to finish**, such as tests or a build:
  `waitsFor: "process"` in `kanban_block_task`. The card reads *Waiting: …* in grey, nobody is
  notified and the claim does not expire. The rules now tell agents to block whenever they have
  to stop and wait, not only for an answer. (PB-70)
- **Agents are told how to link issues to the document they come out of.** When one uploads a page
  or Markdown, `kanban_add_artifact` answers with the `sourceArtifactId` to create them with, or
  with the issues the document already has, so that a new version of a plan does not repeat them.
  `kanban_get_task` and `GET …/tasks/:id` give the documents an issue produced (`results`, with
  their ids): until now a plan someone else had uploaded could not be found from its issue. (PB-60)
- **An issue says whom it waits for.** Work can be handed in for a review (`reviewer` in
  `kanban_submit_task`, *Reviewer* on the card): it stays in In review until that person or bot
  approves it, or sends it back with the reason to whoever did it. A block can name who has to
  answer (`waitsFor` in `kanban_block_task`). The bell in the header, *Notifications*, lists what
  waits for you in every space; a bot has the same in one call, `kanban_waiting_for_me`, and
  answers with `kanban_answer_task`. Only the reviewer or an admin approves, never an agent its
  own work, and the history says who did. Without a reviewer nothing changes. (PB-54, PB-55)
- **A document has versions.** An upload can say which artifact it replaces (`replaces` in
  `kanban_add_artifact` and the API, *New version* on the page of the document) and becomes its
  next version. Artifacts still never change: the library, the issues and the cards show the last
  version, its page lists the earlier ones, and an old one says it was replaced, to people and to
  agents (`kanban_read_artifact`). The issues of a document are those of all its versions. (PB-56)
- **Forgotten issues can be found.** The filters have *Idle for* (1, 3, 7 or 30 days), and
  `kanban_find_issues` and the API have `idleDays`: open issues where no person or agent has
  changed, claimed, reported or commented anything for that long. A card says how long from a week
  on, or sooner when that is the filter. Nobody gets a message. (PB-57)
- **The ⌘K bar does what you say, once you accept it.** On a server with a model for it
  (`PRISM_COMMAND_BAR_MODEL_URL`), ⌘K still searches as you type, and its first option sends the
  phrase: Prism says in one sentence what it would do, on which issue and in which space, and
  nothing changes until you accept. It creates (you can correct the issue first), finds, moves,
  assigns, labels and comments, with your own permissions; the history says it came through ⌘K.
  It runs once, and not if the issue has changed meanwhile. Without a model, ⌘K is as before. (PB-51)
- **Prism serves the rules its agents follow.** One text, `src/agent-instructions.md` (card
  first, claim it, report progress, block it with a reason, deliver it with its PR or without
  one, friction as a card; and the three of artifacts), goes in the `instructions` of the MCP
  server's `initialize` and in `GET /api/v1/agent-instructions` for agents on the REST API. An
  installation adds its own in `<DATA_DIR>/agent-instructions.md`. No bot keeps a copy. (PB-24)

### Changed
- **An agent is told of each new thing that waits for it**, at the end of its next call to Prism, and once
  each: until now only of what there was when its session began. (PB-89)
- **The rules for agents say that what waits for a person goes in Prism**, not only in the chat, also when the
  work had no issue yet; and that what is answered in the chat is noted on its issue, so that it stops
  waiting. Their length is the same. (PB-89)
- **While 2.0 is in beta, the beta is the version of Prism.** `npm install -g prism-kanban` and the Docker
  image with no tag bring it, and so does `install.sh`. 1.7 gets no more fixes. (PB-63)
- **A beta looks for updates in `latest` too**, not only in `next`, and takes the newest: another beta, or
  the release. A release still never takes a beta. (PB-63)
- **`prism doctor` where `KANBAN_API_URL`, `PRISM_TOKEN` or `PRISM_TOKEN_FILE` is set** checks that
  connection and not the machine, and says so. `--data-dir` keeps it on the machine; `--json` has
  `target`, `connection` or `machine`. (PB-14)
- **A quiet agent says when it was last seen.** *Last seen 28 min ago*, on the card, in the list and
  in the detail, where it said *No signal*, which read as a fault. When it shows does not change:
  after 10 minutes without a call. (PB-70)
- **The rows at the top have one size.** Every button of the header, the spaces and the view bar is
  36px tall, with an 18px icon and 8px to the next; the account was 32, *New issue* a 44px oval on a
  phone, the views 42. The bar of a document follows it too. On a phone the main action comes
  first: *New issue*, search, bell, account. (PB-67)
- **Artifacts has its word on a phone again**, by the same rule as *Board* and *List*. The little
  progress bar gives its place there; the count stays. (PB-67)
- **The theme is in Settings**, in the account menu: light, dark or system. The button of the
  header is gone; the pages before signing in keep theirs. (PB-62)
- **API tokens are in Settings too**, under the theme: yours in *API tokens*, those of your agents in
  *Agent tokens*. They work as before; a token just made comes into view, selected to copy. (PB-64)
- **The settings of a space are in its ⋮**, as *Space settings* (it was *Edit*). The gear at the end
  of the row of spaces opened the same dialog, and is gone. (PB-64)
- **The rules for agents say how to go on with delivered work.** What fixes or completes it goes on
  the same card, back in To do; something new, on a card that depends on it. They also say when to
  use `dependsOn`, `parentId` and `dueDate`, what to do when someone else has to approve the work,
  and that the summary is written once, on the card. Their length is the same. (PB-53)
- **A claim lives while its agent does.** Any request of an agent token renews every claim it
  holds, whatever the request is about: an agent busy compiling or reviewing for one issue no
  longer loses the others after 30 minutes. A claim that already expired stays expired. (PB-6)
- **Work without a pull request is handed in too.** `prUrl` is optional in `kanban_submit_task`
  and `POST …/submit`: without it, `summary` says what came out and the issue moves to Done. (PB-39)
- **`prism --help` says what Prism is with the same words as the README and npm.** It reads them from
  `package.json`, so they cannot drift apart. (PB-9)

### Fixed
- **Settings no longer tells you to write a token in a command**, where it stays in the history of the
  terminal and any program of the same user sees it. To connect an agent it shows how to save the token
  in a file and `prism init --token-file`, with the address of this Prism. `PRISM_TOKEN` still works. (PB-69)
- **An agent can ask several things at once.** A second question took the place of the first, which was
  closed with no answer, and the agent went on with one. Now each stays at the top of the issue and in the
  bell of whoever has to answer it, with its own place to write, and the agent is told when all have
  their answer, of all of them together. `POST …/answer` and `kanban_answer_task` take `questionId`, and
  `waitingFor` has `questions`. (PB-89)
- **An agent cannot get around a review.** It could move its issue out of In review, claim it and hand it in
  with no reviewer, and it was done without anyone approving it. Now the review is due until it is given:
  handed in again, with a pull request or without, the issue goes back to the same reviewer, also after
  being sent back. No agent but the reviewer's moves it to done, nor changes the reviewer (`REVIEWER_KEPT`).
  People still move their issues and change the reviewer, and work that nobody was asked to review is
  done as before. (PB-89)
- **Once you answer an agent, nothing says that it waits for an answer.** The issue, its card and its row
  say «Answered, not resumed yet», in grey, until the agent goes on. Its claim, which does not end
  meanwhile, is «Kept until the agent resumes». (PB-90)
- **The question of an agent no longer goes away when you answer it.** It stays among the comments of the
  issue, whole, with who asked and when, and your answer under it. It also stays when the agent goes on
  without an answer, lets go of the issue or someone releases it. While it is open it is only at the top.
  The agent gets its question with the answer, in `kanban_waiting_for_me` and in `waitingFor.question`.
  Questions open when you update are kept too; those answered before are in the history. (PB-86)
- **`install.sh` works where Node.js is missing.** The installer of nvm has to run with `bash`, and it was
  given to `sh`. At the end it says how to stop Prism and start it again, with the options it was given. (PB-63)
- **A port in use stops the start before anything else.** `prism start` opened the database first, and with
  a 1.7 on that port it converted its data under it. Now it says that the port is taken, ends, and makes or
  touches no file. `prism init` says it at once too, and that a 1.x is running in the same folder, where it
  waited for 6 seconds or said that Prism was already running. (PB-75)
- **Changing space.** The tabs no longer end up under the button of the ones that do not fit, nor
  are spaces hidden that would fit: the row is measured with the tabs as they are now, also after
  renaming one. While the board of a space arrives it says so, instead of *Your board is empty*;
  a move still on its way in the space you left no longer holds up the new one, nor does a load
  that failed there give a warning; and going back to a space in List always loads it. (PB-74)
- **An agent reaches a Prism behind HTTPS, encrypted.** With an `https://` address the MCP server
  spoke plain `http` to port 80, with the agent's token in the request. It now goes over TLS, checks
  the certificate and never falls back to `http`. If an agent of yours was set up with an `https://`
  address, revoke its token and make another. (PB-71)
- **Copy copies over `http://` too.** Without HTTPS, as at home or by the name of the machine,
  browsers have no clipboard for the page, and *Copy* did nothing on a new token, an invite link, an
  attachment and *Copy raw*. Every copy button now shares one way that works there; if a browser
  still refuses, it says so and shows the text selected. (PB-66)
- **Done and Revoke answer to a finger, and keep the keyboard in the window.** They have a 44px zone on
  a phone, looking the same, and leave the focus on the list of tokens (of people, in *Team*). (PB-66)
- **Comments show their format.** Bold, lists, links, code and tables of a comment, and of what an
  issue waits for, showed as raw Markdown. They read as the description does, with the same
  protections (no images, HTML as text), every line stays a line, and a wide table scrolls inside
  its box. Where only the start shows (cards, the list, *Notifications*, the history, ⌘K), it is
  text without symbols. (PB-65)
- **An agent token for some spaces can search.** `kanban_search_tasks` and `GET /api/v1/tasks/search`
  refused it with a 403, though the rules tell every agent to search first. Now it gets what is in
  its spaces, and nothing of the others, by key or id either. (PB-59)
- **A search finds file names and words with a hyphen.** What was typed went to the database as a
  query in its own language, where the dot of `notes.md` is an error: ⌘K, *Depends on* and
  `kanban_search_tasks` found nothing and did not say why. Now it is words, and an issue has to
  have them all; `*` and `OR` no longer mean anything. (PB-53)
- **On a phone, an open issue fits between the browser's bars.** Its height was a share of the window
  without the bars, so it went under both, with no margin and its last line cut. Now it is a share of
  what is in sight, also with the keyboard open and with the phone on its side, and the field being
  typed in stays in view. The other dialogs, the sheet and the filters measure the same way. (PB-58)
- **An issue made without saying its space no longer lands in General unseen.** With several spaces,
  `kanban_create_task`, `kanban_add_artifact`, `kanban_clear_board` and `POST`/`DELETE /api/v1/tasks`
  without one do nothing and answer `SPACE_REQUIRED`, with the ids to choose from; with one space
  they use it, even if it is not the default. And the MCP tools no longer ignore a parameter they do
  not have: they name the right one (`space_id` → `spaceId`). (PB-50)
- **An HTML artifact shows over plain http too.** Its frame asked the server for the document,
  which only knows a frame from a page of its own by `Sec-Fetch-Dest`, and browsers send that over
  https and on localhost only: at any other http address the frame got a download and stayed blank.
  Now the viewer reads the document and hands it to the frame, isolated as before, and
  `GET …/artifacts/:id/content` is always a download (`?download=1` is gone, as it changes nothing).
- **An issue its agent moved to Done stays there.** The claim outlived the move, and when it
  expired the issue went back to To do, unassigned. Moving it to Done now hands
  it in. An issue in review no longer goes back either when its agent goes quiet. (PB-39)
- **The MCP server says the right version.** `serverInfo.version` comes from the package, not
  a number written in the code (it said 2.3.0 in 2.0.0-beta.1). (PB-12)
- **The npm package carries its documentation.** `README.md` and `mcp/README.md` linked to `docs/`, the
  changelog, the security policy and the contributing guide, and none of those files was in the package.
  The pictures stay out, as npm shows the README with those of the repository. (PB-13)
- **Publishing no longer makes npm correct `repository.url`**: it is written as npm wants it. (PB-16)

### Removed
- **The conversion of the data of 1.x**, with the copy it kept in `prism.db.before-v2`, and the script that
  changed the card types of 1.2. (PB-75)

## [2.0.0-beta.1] — 2026-12-10

Headline: **the board where your team and its agents, from any harness, take work — and you
always see who is behind it.** Prism stops running agents itself. Agents from Claude Code,
Codex, OpenCode, pi, Hermes, Codync or any other harness claim issues through the MCP server
or the API, with a token per member, and every card says «Codex · Pam» while they work.

**A new install.** 2.0 starts on a clean database: there is no migration from 1.x and no
upgrade guide. 1.7 stays on npm as `prism-kanban@1`.

### Added
- **Agents from any harness take issues.** A member makes an agent token (*user menu → API tokens*)
  for a harness and the spaces it may work in. The agent claims an issue, reports progress,
  blocks with a reason when it waits for a person, and submits a PR. A claim is exclusive and
  lapses after 30 minutes without a sign, unless it is blocked. Questions and answers stay in
  the harness, not in Prism. Contract: `docs/agent-contract.md`. MCP: `kanban_claim_task`,
  `kanban_report_progress`, `kanban_block_task`, `kanban_submit_task`, `kanban_release_task`,
  `kanban_find_issues` with `claimable`. (#231)
- **You see who works.** A worker chip — harness monogram, «Harness · Member» and its state in
  words (Working, Waiting for you, No signal) — on cards, in the list (an Agent column, sortable)
  and in the detail («Working now», with model, branch and Release). Filters by harness and by
  member, and a *Waiting for you* shortcut, all savable. (#232)
- **Assign an issue to a harness.** Assigning «Codex» means any agent working from Codex may take
  it, and no other. The list of harnesses grows per installation with `PRISM_HARNESSES`. (#234, #236)
- **A typed actor in the history.** Each change says whether a person, an agent or Prism made
  it, with member, harness and model, from the session or token — never from the request. When
  a person corrects what an agent set, the pair is kept; admins export them as JSON Lines. (#237)
- **Issues.** Tasks became issues with keys (`WEB-142`), statuses as columns, epics, sub-tasks,
  dependencies, labels, priorities, due dates, estimates and a history of every change. The
  description renders as Markdown, safely. (#230)
- **A team.** Accounts, sessions, invitations and reset links; roles (viewer, member, admin) on
  every route; personal API tokens; assignees are people. Two people editing the same field are
  told before one overwrites the other.
- **A list of issues** with the board's filters, changes to many at once, and **saved filters**,
  for yourself or for the team.
- **A board that loads what is on screen** and asks for the rest; one motion system for cards.

- **A Docker image** on GHCR, `ghcr.io/oscarmenendezgarcia/prism`: `:next` for the beta, for
  amd64 and arm64, with the data in a `/data` volume. (#235)

### Changed
- **Prism listens on localhost by default**, and asks for an account beyond it.
- **`prism init` registers the MCP server where Claude Code reads it** (`~/.claude.json`), with
  the agent token (`--token`, or `PRISM_TOKEN`) and the address of the server (`--url`, or the
  port it started on) in the entry's env. Writing a token into that file brings it to `0600`. (#229, #238)
- **`prism update` follows the channel you installed from** — `next` for a beta, `latest` for a
  release — and never crosses it: a release install is not carried onto a prerelease, and 2.0
  starts on a clean database. It installs the version it compared, and when your channel has
  nothing newer it tells you what the other one has. (#238)
- **`prism doctor` treats a missing `claude` CLI as a warning**, since only the executor needs it. (#238)
- **The agent executor leaves the UI and is off by default.** Its routes answer 404
  `EXECUTOR_DISABLED` unless the server starts with `PRISM_EXECUTOR=1`; its code goes in 2.1.
  (#233)

### Removed
- **Pipelines** (multi-stage runs, gates, the manager), **Folio**, the **terminal**, and the
  question-and-answer loop of runs. Harnesses bring their own sub-agents; Prism keeps the board.

## [1.7.1] — 2026-08-28

### Fixed
- **The published package shipped `mcp/node_modules`** — 3,486 of its 3,594 files, 17.4 MB
  unpacked. It was not an oversight: `@modelcontextprotocol/sdk` was declared only in
  `mcp/package.json`, which npm never installs, so bundling the folder was what kept the MCP
  server working for installed users. The dependency moves to the root `package.json`, where npm
  manages it, and `mcp/node_modules` is excluded. **108 files, 2.6 MB installed.** Beyond the
  weight: the bundled copy was frozen, so a security patch in that chain could never reach a
  user who upgraded Prism. Verified by installing the tarball into a clean directory and
  completing an `initialize` + `tools/list` handshake against the packaged server.

## [1.7.0] — 2026-08-28

Headline: **Work that stops being lost.** Three things a run could silently drop — a review
verdict, a human answer, and the fact that a card is not actually done — now have a mechanism
behind them instead of prose in a prompt. Plus the local-harness stages you can finally watch
while they run.

### Added
- **Manager-driven feedback gate.** A gate agent emits a `prism-gate` verdict block inside its
  own artifact and the *manager* parses it and decides the back-edge, replacing the
  `stage-<N>.inject` signal file the agent had to write by hand — into a path it built relative
  to a throwaway worktree, which is why verdicts were being lost in silence. Any stage can be a
  gate by declaring `gate:` frontmatter. Ambiguity (two disagreeing blocks, an unbalanced fence,
  a block truncated by a nested one, a missing `pass:`) collapses to "no verdict" and fails the
  run loudly rather than guessing. (#197)
- **Merge gate.** The pipeline stops moving a card to `done` when the run produced a PR URL.
  Three cards had been sitting in `done` for weeks with ~2,400 lines of tested code stranded in
  unmerged branches. (#198)
- **Answer a blocking question from the UI**, and **re-injection of the agent that asked.**
  Previously the only action was "resolve", which unblocked the run *without delivering the
  answer* — and by then the stage process had already exited, so nobody was listening anyway.
  The manager now re-runs the asking agent with the answer in its prompt. (#206, #209)
- **Task dependencies.** `dependsOn` with DFS cycle detection, derived `blocked` state, and a
  409 on starting a run against a blocked task — the board used to promise those were skipped
  while nothing enforced it. (#200, #202, #203, #207)
- **JSON Schema 2020-12 in the MCP tool schemas** — `$ref` reuse, an `anyOf` filter object on
  `kanban_list_tasks`, `oneOf` attachment items. Legacy flat params still work. (#204)
- **Live stage logs for opencode and pi.** Both switch to their structured output mode and the
  normalizer learns both formats. A `pi` stage used to write nothing until it exited: its log
  sat at 0 bytes for the whole run. (#210)

### Changed
- `stage-<N>.inject` is **retired**. The artifact verdict block is the only channel. (#197)
- Agent run discipline: commit as you go rather than at the end, skip the PR step on a
  remote-less repo, and QA no longer patches production code to make a build pass. (#201)

### Fixed
- **The stall watchdog killed harnesses that do not stream.** It read an un-growing stage log as
  a dead stage, which is only true for a harness that streams; `pi` buffers until exit, so every
  pi stage died at the 15-minute mark by construction — one of them with its work already
  committed and pushed. (#208)
- **Consolidation was borrowing the comment resolver's 5-minute budget.** Measured at 6m00s for
  a real run: it was completing correctly and being killed for being 60 seconds late. It has its
  own timeout now, and the harness label it reports is the adapter's rather than a hand-rolled
  copy. (#205)
- `ws` floor raised to `^8.21.0` (installed: 8.21.3). The declared range still allowed a clean
  install elsewhere to resolve below the patched line. `npm audit` on the backend is clean; the
  9 findings that exist are all in the frontend **dev** toolchain, which `prism-kanban` does not
  ship — tracked separately.
- A blocking question was invisible until you reloaded the page — the poller and the run
  indicator disagreed about which statuses count as active. (#199)

## [1.6.0] — 2026-08-09

Headline: **Bring your own harness.** The Agents & Routing stack lets every agent in the
pipeline run on its own CLI + model — Claude Code, **opencode**, **pi**, **hermes**, or an
arbitrary **custom** command — resolved per stage with a per-agent **fallback** harness that
activates when the primary CLI is missing or a stage fails at runtime, plus in-UI **harness
discovery** that surfaces install links for CLIs not yet on the machine.

### Added
- **Pluggable CLI-harness adapter registry.** A stage's `cliTool` is resolved through a
  registered adapter instead of a hard-coded branch, so new harnesses plug in without touching
  the pipeline core. (#188)
- **`pi` and `hermes` CLI harnesses.** Beyond Claude Code and opencode, agents can now route to
  the `pi` and `hermes` CLIs (both `provider/model` style), each with its own spawn adapter. (#189)
- **`custom` cliTool — arbitrary command template.** Route a stage to any executable/command
  string with its own model, for harnesses or wrappers without a first-class adapter. (#190)
- **Per-agent fallback harness (advanced).** The *Agents & Routing* UI now has a collapsed
  *Fallback (advanced)* section per agent: pick a secondary CLI + model used when the primary
  harness can't run — the binary isn't installed, or a stage fails and is retried once on the
  fallback. (#191, #194)
- **Runtime fallback retry.** A stage that fails at runtime (non-zero exit) is re-spawned once
  on its fallback harness before the pipeline marks it failed. (#191)
- **Harness discovery — `GET /api/v1/harnesses`.** The backend reports which CLIs
  (`claude`, `opencode`, `pi`, `hermes`) are installed, with install links for the ones that
  aren't; the UI renders unavailable harnesses as install links instead of dead options. (#194)
- **Harness identity in the UI.** The *Agents & Routing* panel renames **Model → Harness** to
  reflect that the setting is a CLI harness + model pair, and shows harness names in mono. (#194)

### Changed
- **`autoTask` and the Launcher now use adapter routing** — the same `cliTool`/model resolution
  the pipeline uses, closing gaps where those entry points previously hard-coded Claude. (#192)
- **Design hardening** of the Agents & Routing panel (a11y, tokens, contrast) from an
  independent Opus design review. (#195)

### Fixed
- Harness adapters, fallback, and health-check correctness across the routing stack. (#188, #189, #190, #191, #192, #194)

## [1.5.0] — 2026-08-04

Headline: **Pipeline runs become legible to agents** — a canonical `kanban_*_run`
tool family plus `kanban_get_run_logs`, so an agent CLI can read what a run
actually did instead of only knowing whether it finished. Alongside it, a set of
fixes for runs that reported success while silently dropping work.

### Added
- **`kanban_get_run_logs` MCP tool** — returns the per-stage logs of a pipeline
  run in agent-readable form, resolvable by full run id or unique prefix. An
  agent can now diagnose a failed or looping run without shelling into
  `data/runs/`. (#181)
- **Canonical `kanban_start_run` / `kanban_stop_run` / `kanban_resume_run`.**
  The previous `kanban_*_pipeline` names remain registered as `[DEPRECATED]`
  aliases delegating to the same handlers, with identical schemas and return
  shapes — no breaking change for existing clients. Each alias call emits a
  single `deprecated_tool_call` WARN line. (#179)

### Changed
- Docs and the Folio lesson pages now reference the canonical run-verb tool
  names. (#179)

### Fixed
- **`kanban_get_run_logs` could not read any run on a live install.** The run
  resolver destructured a non-existent `openStore` export, threw, and fell back
  to `data/runs/<runId>/run.json` — a file that stopped existing once runs moved
  to SQLite. Every real run resolved to `RUN_NOT_FOUND` even though
  `kanban_get_run_status` found the same id. (#186)
- **Loop-injection signals were silently dropped at the last pipeline stage.**
  An agent writing `stage-<N+1>.inject` instead of `stage-<N>.inject` self-healed
  mid-pipeline but was permanently orphaned at the final stage — a QA agent
  requesting a developer re-run after a Critical bug got no re-run, and the
  pipeline reported success anyway. The last stage now falls back to the
  off-by-one filename, and consumed inject files are deleted so a reindexed
  stage can't re-read a stale signal. (#181)
- **Resumed runs stayed stuck as ACTIVE in the Runs panel.** (#182)
- **Folio stage injection was silently disabled by an FTS5 syntax error** —
  the search query threw, was swallowed, and stages ran with no injected
  context. (#183)
- **Tooltip descriptions overflowed the bubble on long text** — the description
  paragraph no longer carries `whitespace-nowrap` and wraps within the bubble's
  max width. (#184)
- Demo GIF: fixed a lingering icon-font race and raised capture quality
  (760 → 900px, less lossy). (#178)

## [1.4.0] — 2026-07-16

Headline: **Polish pass** — a batch of accessibility, consistency, and tech-debt
fixes across the board, plus a consolidated Preferences tab that removes a
redundant, partially-broken settings surface.

### Added
- **Keyboard-accessible in-column task reorder** — task cards are now focusable
  (`Tab`/`Shift+Tab`) with a visible focus ring, and a focused card responds to
  **`Alt+↑` / `Alt+↓`** to move one slot up or down within its column. The same
  action is available as discoverable **Move up / Move down** buttons in the
  card's action toolbar (also serving mouse users who prefer clicks to drag).
  Each reorder — and each boundary hit — is announced via a shared visually-
  hidden `aria-live` region for screen-reader users. Respects the active arc
  filter and, when arc grouping is on, stays within the card's arc group.
  Closes WCAG 2.2 AA gaps 2.1.1 (Keyboard), 2.4.7 (Focus Visible),
  2.5.7 (Dragging Movements), and 4.1.3 (Status Messages) for the board.
  Reuses the existing rank persistence (`reorderTask` +
  `PATCH /api/v1/tasks/:id/rank`) — no backend or API change.

- **Agent auto-sync on startup** — Prism now automatically syncs agent definition files
  (`agents/*.md`) to the runtime directory (`~/.claude/agents/` or `PIPELINE_AGENTS_DIR`)
  on every server startup. After `npm install -g prism-kanban@latest`, the updated agents
  are available immediately on the next restart — no `prism init` required.

  **Safe-sync guarantee:** A SHA-256 manifest (`.prism-manifest.json` inside the agents
  directory) records the hash of every file as last written by Prism. On sync, the
  destination file's current hash is compared against the manifest:
  - **Hash matches manifest** → Prism owns it → update if source has changed.
  - **Hash diverges from manifest** → user has edited the file → skip, never overwrite.

  **One-time migration note:** On the first restart after upgrading from a pre-manifest
  Prism version (≤ 1.1.0), all existing agent files are updated to the latest shipped
  version (migration-bias). This is a one-time event; the manifest is then written and
  protects user customisations on all subsequent syncs. Each updated file is logged with
  the `[agent-sync]` prefix.

  **`prism init`** still handles initial setup (fresh install). It now also writes the
  manifest after copying files, so the first auto-sync immediately operates in safe mode
  (Case 2) rather than migration mode (Case 3).

  **Observability:** All sync activity is logged under the `[agent-sync]` prefix:
  ```
  [agent-sync] installed: developer-agent.md
  [agent-sync] updated: senior-architect.md (prism v1.1.0 → v1.2.0)
  [agent-sync] skipped (user-modified): ux-api-designer.md
  [agent-sync] first-sync updated: qa-engineer-e2e.md (no prior baseline)
  [agent-sync] synced 3, skipped (user-modified) 1
  ```

- **Preferences tab in Config panel** — theme, prompt delivery method, pipeline
  defaults, agent-prompt defaults, and custom instructions now live in a single
  "Preferences" tab alongside "Agents & Routing" and "Files". (#176)
- **Touch-friendly in-column reorder** — ↑ / ↓ buttons in the card action menu
  work as a drag-and-drop alternative on touch devices, where the previous
  HTML5 drag handle never fired. (#175)
- Task rank is now included in the `POST /tasks` response body, so a newly
  created card appears in its correct position without a reload. (#175)

### Changed
- **Removed the standalone "Agent Settings" panel and its header button.**
  Its own copy claimed to govern Generate Tasks/Auto-tag, but those already
  routed through Agents & Routing's per-agent resolver — the panel only
  ever affected the ad-hoc prompt Launcher. (#176)
- **Removed the redundant global "AI Provider" (CLI tool) picker.** The
  Launcher now resolves each agent's CLI/model via the same per-agent
  resolver as the pipeline, Generate Tasks, and Auto-tag — one source of
  truth instead of two overlapping settings surfaces. Custom-binary support
  is dropped for now; it returns as a routing option in Agents & Routing.
  (#176)
- `isMutating` is now scoped to the specific task being moved/deleted
  instead of freezing every card on the board during a single mutation.
  (#175)
- Deduplicated column-label constants that were declared separately in
  6+ frontend files into a single `constants/columns.ts` module. (#175)
- Deleted the dead `RunHistoryPanel` component subtree (superseded by
  `RunsPanel`) and its orphaned task-filter UI. (#175)
- Extracted shared field-length validation between task create and update
  in `tasks.js`, replacing two near-duplicate implementations. (#175)
- Bumped dependencies within semver range: `better-sqlite3`, `ws` (root);
  `react`, `react-dom`, `zustand`, `tailwindcss`, `@tailwindcss/vite`,
  `@tanstack/react-virtual`, `fuse.js`, and related `@types/*` packages
  (frontend). Major-version bumps (`vite` 5→8, `vitest` 2→4, `typescript`
  5→7, `@xterm/xterm` 5→6, `@dnd-kit/sortable` 8→10) are deferred to a
  dedicated migration — left as `npm outdated`.

### Fixed
- Atomic batch rank rebalance for drag-to-reorder (and, in a follow-up fix,
  for the keyboard/button reorder path too) — a mid-batch failure could
  previously leave a column with a mix of old and new ranks. (#175)
- Stale drag-over indicator no longer stays pinned to the last card when
  dropping in the empty space below all cards in a column. (#175)
- Spanish copy leaking into the otherwise English-only header/search UI.
  (#175)
- Arc-strip banner (the coloured storyline label at the top of a card) now
  bleeds flush to both edges — it previously left a gap on the left side
  because it only compensated for the card's symmetric padding, not the
  extra left padding reserved for the drag handle.
- Drag-handle icon is now centred within its own gutter and on the card
  body's height (excluding the arc-strip banner), instead of centring on
  the whole card and nearly overlapping the title text.

## [1.3.0] — 2026-07-08

Headline: **Per-stage model & CLI routing** — every pipeline agent can now run on a
different model and CLI, including **opencode** against any OpenAI-compatible endpoint
(local, self-hosted, or third-party), not just Claude.

### Added
- **Agents & Routing panel** — configure each agent's CLI tool + model from the UI, with
  resolved source shown (global / space / task) and inline editing. (#155)
- **opencode support** — a second, model-agnostic CLI alongside Claude Code. Routing
  resolves per stage: task override → space override → global setting → the agent's own
  frontmatter default. (#155)
- Isolated pipeline stages get the worktree as their actual process `cwd`, not just a
  prompt instruction — fixes a stage on a non-Claude CLI silently operating on the base
  checkout instead of its isolated branch. (#155)
- Pipeline stage logs now render real content for non-Claude ("plain" source) stages
  instead of an empty summary card, and update live instead of freezing at the first
  poll. (#155)

### Changed
- `resolveAgent` now searches a project's `.claude/agents/` before falling back to the
  global directory, so a project can override an agent definition without touching the
  user's global config. (#159)
- README rewritten to document per-stage routing and opencode setup — it previously
  assumed Claude Code as the only CLI. (#160)

## [1.2.0] — 2026-06-22

Headline: **Arc** — narrative grouping for tasks, plus space pinning, per-run worktree
isolation, and a working-directory file browser.

### Added
- **Arc field** — an optional narrative grouping label on tasks, independent of type.
  - Per-arc tinted **strip** at the top of each card, coloured deterministically so
    same-arc cards read as a group at a glance.
  - **Arc bar** above the board to filter by arc or **Organize** (group cards by arc in
    each column); filtering and grouping are mutually exclusive.
  - Editable in the create modal and task detail via a combobox that suggests existing
    arcs (derived client-side) and accepts free-text new labels.
  - Inferable by the tagger; exposed on the REST API and `kanban_create_task` /
    `kanban_update_task` MCP tools. (#146)
- **Space pinning + responsive tab bar** — pin spaces, redesigned overflow, and tab-bar
  actions (+N / +) anchored to the right edge. (#137, #151)
- **Search pill in the header** — a visible ⌘K entry point for global search. (#142)
- **Working-directory file browser** — inline file tree to pick a space's working
  directory; `DirectoryPicker` gains file/directory modes. (#132, #136)
- **Per-run worktree isolation** — every pipeline run executes in its own git worktree. (#140)

### Changed
- Pipeline PRs target the run's **base branch** instead of always `main`. (#141)
- Pipeline prompt-block alignment + continuous folio compaction. (#133)
- Test setup sweeps stale `prism-test-config-*` fixtures. (#148)
- README: Folio demo GIF + layout redesign. (#134)

### Fixed
- Blank screen on mobile caused by `crypto.randomUUID` throwing outside secure contexts. (#138)
- Docker build failing on npm package lifecycle hooks. (#135)

## [1.1.0] — 2026-06-07

Headline: **Folio** — a navigable, augmentable knowledge base shared between you and your agents.

### Added
- **Folio v1** — a per-space knowledge base so agents stop starting every task from zero.
  - **Folio → Chapter → Page** structure stored as human-readable markdown with YAML
    frontmatter; the index is browsable and editable in the UI.
  - **Co-authored** — both you and agents write pages; every agent write is tagged
    `author='agent'` so it can be filtered and pruned.
  - **`[[chapter/page]]` and `[[chapter/page#section]]` references** between pages.
  - **FTS5/BM25 full-text search** over all pages.
  - **Stage-aware injection** — relevant pages are pulled into each pipeline stage by
    keying the BM25 query on the task description + the stage's role (no `stage→chapters`
    table to maintain).
  - **Agent write-back** — a single conservative consolidation step at the end of a run
    records a decision, a lesson, and/or a state update — only high-signal knowledge.
  - **Bootstrap from repo** — on the first pipeline run in a git-backed space, the folio is
    materialized automatically from the repo; opt-in and lazy everywhere else.
  - **Folio MCP server** (`mcp/folio-mcp-server.js`) exposing `folio_search`,
    `folio_get_page`, `folio_list_chapters`, `folio_create_page`, `folio_update_page`,
    `folio_list`, `folio_create`, attachments, and export/import.
  - **Pluggable storage backend** — file backend (markdown on disk) or SQLite, sharing the
    same FTS5 index.
- **Responsive space tab bar** — tabs collapse into an overflow dropdown when they no longer
  fit, with clearer active-tab emphasis.
- **Ko-fi support button** in the README.

## [1.0.0] — 2026-05-29

First stable release.

### Added
- **`prism doctor` subcommand** — runs a checklist of offline environment/dependency assertions
  and prints pass/fail per item. Exit 0 if all pass, 1 if any fail.
  - `node-version`: Node.js major ≥ 20
  - `spawn-helper`: `node-pty` spawn-helper has executable bit (reuses `bin/postinstall.js` logic)
  - `better-sqlite3`: native module loads and can open an in-memory database
  - `claude-cli`: `claude --version` exits 0 within 2 s (`spawnSync`, `shell: false`)
  - `data-dir-writable`: data directory exists and is writable
  - `server-status`: PID file absent ("stopped") or pointing to a live process (stale = fail)
- **`--json` flag** for `prism doctor` — machine-readable `{ ok, checks: [...] }` output for CI
  pipelines and automated installers (`prism doctor --json | jq`).
- `src/utils/doctor/checks.js` — six pure check functions with `ctx.deps` injection for unit
  testing; no network calls.
- `bin/doctor.js` — runner and text/JSON formatters; ANSI colors disabled when `!isTTY` or
  `NO_COLOR` is set.

### Changed
- `PUT /api/v1/spaces/:spaceId/tasks/:id/attachments` (and `kanban_update_task` MCP tool): default
  attachment-update semantics changed from **replace** to **merge-by-name**. Incoming items are
  upserted in place; unlisted existing attachments are retained. Pass `mode: "replace"` to restore
  the previous replace behaviour (including empty array to clear all attachments).
- `mcp/kanban-client.js` `updateAttachments`: accepts new optional `mode` parameter forwarded to the
  REST endpoint.
- `mcp/mcp-server.js` `kanban_update_task`: exposes optional `mode` parameter; description updated
  to document the new default.
- `docs/endpoints.md` and `docs/mcp-server.md`: document the new `mode` field, merge semantics,
  and `ATTACHMENT_LIMIT_EXCEEDED` error response.

Replaces JSON file persistence with a single SQLite database (`data/prism.db`).
All read/write operations are now atomic and serialised at the DB level —
eliminating the race conditions inherent in the previous read-file / write-file
pattern.  See `agent-docs/sqlite-migration/ADR-1.md` for the full rationale.

### Added
- `src/services/store.js`: SQLite Store (28 unit tests in `tests/store.test.js`)
  — WAL mode, foreign keys, prepared statements for all CRUD operations.
- `src/services/migrator.js` (rewrite): idempotent migration runner; imports
  existing JSON files into SQLite on first startup, then becomes a no-op.
- `scripts/migrate-to-sqlite.js`: standalone migration helper for manual runs.
- `tests/concurrency.test.js`: 3 regression tests that fire 20 concurrent
  PUT /tasks/:id/move requests and assert zero lost updates.
- `better-sqlite3` dependency (native, compiled via node-gyp).

### Changed
- `src/services/spaceManager.js`: all space CRUD now delegates to Store.
  Accepts `Store | string` for backward compatibility with existing tests.
- `src/handlers/tasks.js`: createApp now receives a Store instance instead of
  reading/writing column JSON files directly.
- `src/handlers/comments.js`: reads and writes comments via `store.updateTask`
  instead of column files.
- `src/handlers/autoTask.js`: `appendTasksToColumn` delegates to `store.insertTask`.
- `src/handlers/tagger.js`: `readSpaceTasks` reads via `store.getTasksByColumn`.
- `src/routes/index.js`: router factory accepts and threads the `store` instance.
- `server.js`: initialises Store via `migrate(dataDir)` at startup; calls
  `store.close()` in graceful shutdown handler.
- `Dockerfile`: updated builder-stage comment to document that `python3 make g++`
  are required for both `node-pty` and `better-sqlite3` native compilation.
- `tests/spaceManager.test.js`: 5 filesystem-based assertions updated to verify
  SQLite store state instead of directory/file existence.

---

### Added
- `frontend/src/components/agent-launcher/RunIndicator.tsx`: componente unificado que reemplaza `AgentRunIndicator` + `PipelineProgressBar`. Lee exclusivamente de `pipelineState`. Bifurcación null | SingleAgentDot | StepNodes | PausedBanner. STAGE_DISPLAY incluye `code-reviewer`.
- `frontend/__tests__/components/RunIndicator.test.tsx`: 42 tests (null, single-agent, multi-stage, paused, timer, accessibility).

### Changed
- `src/pipelineManager.js`: `spawnStage` usa `detached: true`; `deleteRun` y timeout handler usan `process.kill(-child.pid, 'SIGTERM')` + log con pid/pgid.
- `frontend/src/components/layout/Header.tsx`: centro del header usa un único `<RunIndicator />` en vez de `<AgentRunIndicator /> + <PipelineProgressBar />`.

### Removed
- `frontend/src/components/agent-launcher/AgentRunIndicator.tsx` (git rm)
- `frontend/src/components/agent-launcher/PipelineProgressBar.tsx` (git rm)
- `frontend/__tests__/components/AgentRunIndicator.test.tsx` (git rm)
- `frontend/__tests__/components/PipelineProgressBar.test.tsx` (git rm)

---
## [pipeline-field-per-card]

### T-001 — Extract validatePipelineField helper
- feat: `validatePipelineField(value)` exported from `src/handlers/tasks.js`
- Validates `pipeline` is `string[] | undefined`, max 20 elements, each ≤ 50 chars
- Empty array → `{ valid: true, data: undefined }` (clear semantics)
- Reused by create, update, and auto-task paths

### T-002 — Extend handleCreateTask with pipeline field
- feat: `POST /spaces/:id/tasks` now accepts optional `pipeline: string[]`
- Stored inline on task object when non-empty; omitted when absent or empty
- Structured log: `task.pipeline_field_set` emitted on every set

### T-003 — Extend handleUpdateTask with pipeline field
- feat: `pipeline` added to `UPDATABLE_FIELDS` in `handleUpdateTask`
- Non-empty array → replaces field; empty array → deletes key; absent → no change
- Structured log: `task.pipeline_field_set` emitted on every update

### T-004 — Extend handleCreateRun resolution chain
- feat: `handleCreateRun` now resolves `task.pipeline` between explicit stages and `space.pipeline`
- Resolution chain: explicit `stages` > `task.pipeline` > `space.pipeline` > `DEFAULT_STAGES`
- `resolvedFrom: 'task' | 'space' | 'default'` included in 201 response (MCP path)
- Structured log: `run.pipeline_resolved` emitted on every run creation

### T-005 — Extend auto-task system prompt
- feat: `src/prompts/autotask-system.txt` extended with rule 5 and optional `pipeline` field in schema
- Known agent IDs documented to prevent hallucination; "omit when uncertain" explicit

### T-006 — Extend handleAutoTaskGenerate
- feat: AI-generated pipeline fields validated with soft-strip semantics
- Unknown agent IDs (not in `PIPELINE_AGENTS_DIR`) stripped silently
- Invalid type stripped and logged; task still created
- `handleAutoTaskConfirm` preserves valid pipeline fields through the confirm flow

### T-007 — Extend MCP kanban_update_task
- feat: `pipeline: z.array(z.string()).optional()` added to `kanban_update_task` schema
- Empty array = clear semantics documented in tool description

### T-008 — Extend Task type + openPipelineConfirm resolver
- feat: `Task.pipeline?: string[]` added to `frontend/src/types/index.ts`
- `UpdateTaskPayload.pipeline?: string[]` added
- `openPipelineConfirm` resolver updated: task.pipeline > space.pipeline > agentSettings > DEFAULT_STAGES

### T-009 — Add pipeline field editor to TaskDetailPanel
- feat: `PipelineFieldEditor` inline component in `TaskDetailPanel.tsx`
- Collapsed (absent): "(space default)" label + Configure button
- Collapsed (set): agent chain "a → b → c" + Edit + Clear buttons
- Edit mode: ordered list with ↑/↓/✕ per stage + add-stage select + Save/Cancel
- No inline styles; Tailwind tokens only; no auto-save

### T-010 — Backend tests
- test: 27 tests in `tests/pipeline-field.test.js`
- Covers: validatePipelineField (8 branches), create (5), update (5), resolution chain (4), soft-validation (5)

### T-011 — Frontend tests
- test: 11 new tests added to `frontend/__tests__/components/TaskDetailPanel.test.tsx`
- Covers: collapsed (absent), collapsed (set), Clear, Configure, Edit, Save, Cancel, remove stage, Save empty, disabled state

---

## [redesign-cards]

### Added
- `frontend/src/components/board/CardActionMenu.tsx`: extracted action toolbar (move-left, move-right, run agent, delete) into a standalone component. Renders 28×28px icon buttons using Material Symbols Outlined. Composes AgentLauncherMenu for the todo column only.
- `frontend/__tests__/components/CardActionMenu.test.tsx`: 19 tests — move-left/right column guards, delete disabled states, AgentLauncherMenu presence, aria-labels.
- `frontend/__tests__/components/TaskCard.test.tsx`: 41 tests — full rewrite for new design.

### Changed
- `frontend/src/components/board/TaskCard.tsx`:
  - Zone A: Badge + title (flex-1, line-clamp-2) + optional active-run dot (6px pulsing blue) + more_vert menu button. Active-run dot calls `openPanelForTask`.
  - Zone B: assigned avatar + name, attachment count pill (clickable), description preview (line-clamp-1). Zone B absent when all three conditions are false.
  - Hover overlay: CardActionMenu at top-2 right-2, opacity-0 group-hover:opacity-100; `[@media(pointer:coarse)]:opacity-100` for touch.
  - Padding reduced p-4 → p-3; gap reduced gap-2.5 → gap-2; added `group` and `relative` on article.
  - Timestamps and individual attachment chips removed from resting card.

---

## [redesign-bugfix]

### Fixed
- **BUG-001** [CRITICAL] Modal does not close after successful task creation — `frontend/src/components/shared/Modal.tsx`: added `else` branch to `useEffect([open])`; when `open` transitions to `false` externally, sets `isClosing=true`, waits 180ms, then sets `isVisible=false`. Test added in `Modal.test.tsx`.
- **BUG-002** [MEDIUM] Tab bar scroll-snap broken — `frontend/src/components/board/ColumnTabBar.tsx`: `scroll-snap-x-mandatory` → `snap-x snap-mandatory`; `scroll-snap-align-start` → `snap-start`.
- **BUG-003** [MEDIUM] Active tab pill fully saturated — `ColumnTabBar.tsx`: active tab classes → `bg-primary/15 text-primary font-semibold border-b-2 border-primary`; count badge → `bg-primary/20 text-primary`.
- **BUG-004** [MEDIUM] Last card hidden under FAB on mobile — `frontend/src/components/board/Column.tsx`: card list container now has `pb-20 sm:pb-3`.
- **BUG-005** [LOW] FAB aria-label incorrect — `frontend/src/components/board/Board.tsx`: `aria-label="New task"` → `aria-label="Create new task"`.
- **BUG-006** [LOW] Error toasts use wrong ARIA role — `frontend/src/components/shared/Toast.tsx`: error toasts use `role="alert"` + `aria-live="assertive"`; success keeps `role="status"` + `aria-live="polite"`. `Toast.test.tsx` updated.
- **BUG-007** [LOW] Column header background missing blur — `frontend/src/components/board/Column.tsx`: sticky header `bg-background` → `bg-background/80 backdrop-blur-md`.

---

## [pipeline-templates] — T-8

### Added
- `src/templateManager.js`: factory `createTemplateManager(dataDir)`. Persists templates to `data/pipeline-templates.json` with atomic `.tmp`+`renameSync` writes. Validation: name (required, max 100, case-insensitive unique), stages (non-empty string[]), checkpoints (boolean[], auto-padded/truncated), useOrchestratorMode (boolean). CRUD: listTemplates, getTemplate, createTemplate, updateTemplate (partial), deleteTemplate.
- REST routes in `server.js`: `PIPELINE_TEMPLATES_LIST_ROUTE`, `PIPELINE_TEMPLATES_SINGLE_ROUTE`; handlers wired before legacy shim. Error code → HTTP status: VALIDATION_ERROR=400, DUPLICATE_NAME=409, TEMPLATE_NOT_FOUND=404.
- `frontend/src/types/index.ts`: `PipelineTemplate`, `CreateTemplatePayload`, `UpdateTemplatePayload`.
- `frontend/src/api/client.ts`: `getTemplates`, `createTemplate`, `updateTemplate`, `deleteTemplate`.
- Zustand store: `templates: PipelineTemplate[]`, `loadTemplates`, `saveTemplate`, `deleteTemplate` added to `useAppStore`. `loadTemplates` called in `App.tsx` useEffect.
- `PipelineConfirmModal`: template load dropdown (populate stages, checkpoints, useOrchestratorMode) + Save as template form. All UI uses Tailwind-only tokens.
- `tests/pipeline-templates.test.js`: 19 tests (6 unit, 13 integration) — all pass. Covers list empty, create, 400/409 validation, checkpoints auto-pad, PUT partial update, PUT 404, stages reconcile, DELETE 200/404, persistence across restart.

---

## [modularize-server]

`server.js` was a monolithic 2636-line file. Split into 10 focused modules under `src/handlers/` and `src/utils/`, reducing `server.js` to 411 lines.

### Added
- `src/utils/http.js`: `sendJSON`, `sendError`, `parseBody`, `parseBodyWithLimit`.
- `src/constants.js`: `COLUMNS` (the three Kanban column identifiers).
- `src/handlers/tasks.js`: `createApp(dataDir)` — isolated task router per space. All task CRUD, move, attachment, and board-clear handlers.
- `src/handlers/static.js`: static file serving with SPA fallback (`dist/index.html` for extension-less routes).
- `src/handlers/settings.js`: `GET/PUT /api/v1/settings`, `readSettings`, `writeSettings`, `deepMergeSettings`. `readSettings` also consumed by the prompt handler.
- `src/handlers/config.js`: `buildConfigRegistry`, list/read/save handlers for `/api/v1/config/files[/:fileId]`.
- `src/handlers/agents.js`: agent file listing/reading for `/api/v1/agents[/:id]`. Exports `AGENTS_DIR` and `AGENT_ID_RE`.
- `src/handlers/prompt.js`: `POST /api/v1/agent/prompt`, CLI command builder, prompt text assembler, `cleanupOldPromptFiles()`.
- `src/handlers/agentRuns.js`: agent run history JSONL persistence and `GET/POST /api/v1/agent-runs` + `PATCH /api/v1/agent-runs/:runId`.
- `src/handlers/pipeline.js`: `POST/GET/DELETE /api/v1/runs[/:id]` and `GET /api/v1/runs/:runId/stages/:N/log`.

### Changed
- `server.js`: now contains only imports, route regex patterns, `startServer()` delegating to extracted handlers, and direct-invocation bootstrap. Pure refactor — no behavioral changes.

---

## [public-legacy-cleanup] — T-08

### Changed
- `docs/github-readiness.md`: T-08 status updated from `⏳ Pendiente` to `✅ Hecho`. Documented that `public/` was removed during the React migration and that `src/handlers/static.js` already serves from `dist/`.

### Notes
- `public/` did not exist on disk — already cleaned up prior to this task.
- `src/handlers/static.js` correctly sets `PUBLIC_DIR` to `dist/`; contains inline comment confirming removal.

---

## [Previous]

### Added
- Added `projectClaudeMdPath` field to space metadata
  - Spaces can now configure a path to their project CLAUDE.md file
  - Field is optional and defaults to undefined if not set
  - Supports relative paths from the space's data directory
  - Empty string clears the field (sets to undefined)

### Changed
- `buildPromptText()` now includes project CLAUDE.md content when configured
  - Reads the file from the configured path relative to data directory
  - Includes content in a new `## PROJECT CLAUDE.MD` section
  - Handles missing files gracefully with a warning log
- `createSpace()` and `renameSpace()` now accept optional `projectClaudeMdPath` parameter
- New API endpoint: `GET /api/v1/project/claude-md?spaceId={id}`
  - Returns project CLAUDE.md content with metadata (path, size, modifiedAt, content)
  - Returns 404 if no path configured or file doesn't exist
- New MCP tool: `kanban_get_project_claude_md`
  - Retrieve project CLAUDE.md content via space ID

### Security
- Path resolution is sandboxed to the space's data directory
- No path traversal attacks possible (uses path.resolve with dataDir as base)
- File path validation ensures absolute paths can't escape data directory
