# Changelog

## [2.0.0-beta.5] — 2027-01-02

Headline: **connect an agent with one line.** Copy it in Prism, paste it into your agent, and it is connected: no key to
copy and nothing to configure. And what waits for you reaches your iPhone with Prism closed.

### Before you update
- **Your data opens as it is**, if you come from any beta of 2.0.0, and there is nothing to set.
- **The agents you have go on as they are**, with the key they have. You do not need to connect them again. (#356)
- ***Settings* is now *Agents & API***, in the account menu, and the theme is in that menu too. (#356)
- **Prism now calls Apple**, at `*.push.apple.com`, only to tell an iPhone where notifications are on. And it makes a new
  file in the data directory when it starts, `push-key`, which signs them: whoever copies the whole directory copies it
  too. (#347)
- **If you go back to beta.4**, your data opens there too, and the agents connected with a line go on working. Nobody gets
  notifications meanwhile, and the notes on words or on a place of an image show as plain text: send first those you have
  half done. (#347, #353, #356)
- If you come from 1.7, read the notes of [2.0.0-beta.2](#200-beta2--2026-12-26) first: 2.0 does not open that data.

### Added
- **Connect an agent with one line.** In the account menu, *Agents & API* → *Connect an agent* gives you a line to paste
  into Claude Code, Codex, pi or Hermes, or into a terminal in its folder. Prism tells you when it is connected, and the
  issue it takes. You never see or copy a key; the line works once, for 30 minutes. There you can also rename or
  disconnect each of your agents. Connecting one again from the same folder renews its key. The computer of the agent
  needs Node.js 22 and npm; the key stays there in `~/.config/prism`, and a copy of the MCP server in
  `~/.local/share/prism`. (#356)
- **What waits for you reaches your iPhone with Prism closed.** Add Prism to the Home Screen, open it from there and
  press *Turn on* under the bell: from then on, the questions of your agents and the work to review arrive as
  notifications, and each opens its issue. It needs iOS 18.4 and [an `https`
  address](docs/installation.md#notifications-on-an-iphone). The question travels
  encrypted through Apple, and can be read on a locked phone unless you hide it in its settings. (#347)
- **Prism opens from the Home Screen as an app**, without the bars of the browser. (#347)
- **The volume of a video or an audio**, beside the button that mutes it, and the next one starts as loud as you left
  the last. On a phone or a tablet, its own buttons set it. (#349)
- **Find an artifact by a word.** A field over the library leaves the ones that have it in their name, in the issue
  that made them or in who added them, and marks where it is. Accents and capitals do not matter. (#350)
- **⌘K finds artifacts too**, in every space and by the same words, next to the issues. When the library has nothing with
  what you look for, a button looks for it in every space. (#351)
- **Notes on the words of a document.** Select what has to change in a text, a Markdown file or an HTML page, press
  *Note* and write it: the words stay marked. On an image, press the place. Whoever made it receives the words, the
  heading they are under and, in a text, the line of the file, in your answer or as a comment of the issue. The next
  version lists the notes of the last one, says whether their words are still there and, when you press one, shows
  it in its place. (#353)

### Changed
- **The theme is in the account menu**, one tap away, and *Settings* is now *Agents & API*: your agents first, and the
  tokens for scripts folded below. A token made there stops after 30 days, 90 or a year, no longer never, and one for an
  agent works in every space: the line is how you choose them. Those you have go on as they were. (#356)
- **A card moves to any status at once.** Everything that can be done to it is in its «…»: where to move it, up or down,
  copying its link and, last, deleting it. It was a row of arrows that moved it one column at a time, with Delete beside
  them. Whoever can only read finds the link there too. (#354)
- **A shorter filter.** What is used most is in sight and the rest is under *More filters*, which opens by itself while
  one of those is on. It offers only the people and the agents that have issues in the space, and the saved filters are
  inside it, in place of a button of their own. *On behalf of* is now *Works for*; *Idle for*, *No activity for*; and
  *Open to agents*, *Only what agents may take*. Links and saved filters work as before. (#354)
- **A shorter issue.** Nothing empty takes room: a sub-task, a result, the epic, what it depends on and its source
  document are in *Add*, at the top, until it has them. Its «…» copies its link or its key, keeps agents away from it
  (it was *Allow agents*) and deletes it, which could only be done from its card. Who reviews it is in sight on a phone too, where *More
  details* is gone. (#357)
- **The estimate is gone from the screen**: from the issue, the list and the history. What was saved stays, and the API
  and the MCP still take it, so an agent that sends it does not fail. A link that sorted by it opens in the usual order.
  (#357)
- **The library puts each artifact under the issue that made it**: its title once, and its files together, also while you
  look for something. One that no issue made stays on its own. (#352)
- **The library is filtered by kind**: documents, videos, images and audio, only those there are. It was by how they
  are linked, which each row says already. (#350)

### Fixed
- **`prism init` does not write outside a project through its links.** If `.pi`, `.codex` or `.mcp.json` of a repository was
  a symbolic link to somewhere else, `prism init` followed it. Now it says so and changes nothing. (#356)
- **⌘K on a phone: a long space name no longer hides the title of the issue.** The name of the space is cut first. (#355)
- **A note you empty is not sent.** Emptied and still open, it went with your answer as it was before. (#357)

## [2.0.0-beta.4] — 2026-12-31

Headline: **follow a pull request from its issue.** Whether its checks pass, how much it changes and what its
reviewers say, without leaving Prism. And you answer your agents from one place, the bell at the top, often with one
tap: they can propose the answers.

### Before you update
- **Your data opens as it is**, if you come from 2.0.0-beta.3, beta.2 or beta.1, and there is nothing to set.
- **Prism now asks GitHub**, at `api.github.com`, about the pull requests of your issues, when someone opens a board
  or an issue that has one. It only reads. And it calls the address of an agent, only if its person sets one. (#338, #339)
- **Agents go on working with the Prism they have.** To propose answers, update it on the computer where the agent
  runs too, and start a new session. (#343)
- **If you go back to beta.3**, your data opens there too. The answers an agent proposed do not show, and nobody is
  called. And its rule is back: every issue in progress whose agent has been quiet for 30 minutes returns to To do, all
  at once, as soon as someone looks. (#337)
- If you come from 1.7, read the notes of [2.0.0-beta.2](#200-beta2--2026-12-26) first: 2.0 does not open that data.

### Added
- **An issue says how its pull request is going.** For one of GitHub: what the agent wrote when it handed it in,
  how much it changes and, if you press it, how much is code, tests and docs; whether its checks pass, and its
  commits, reviews and comments. On the board, its state in a word. A merge does not finish the issue. Public
  repositories need nothing; for private ones, `PRISM_GITHUB_TOKEN`, [a key that can only
  read](docs/installation.md#pull-requests-of-github). (#338, #341)
- **Answer from the bell.** It opens **For you**, with a line for each agent that waits, in any space, and one of them
  open: answer its question, or approve its work or send it back, right there, and the next one opens. For a few
  seconds you can undo it, and only then is it sent; closing the list, or Prism, sends it at once. What could not
  be sent waits again, with what you wrote. The *Already answered* button is gone: write to the agent instead. (#343)
- **An agent can propose the answers to its question**, up to six, and you pick one with a tap or write another:
  `options` in `kanban_block_task`, and in `POST …/tasks/:id/block`. (#343)
- **An agent finds out when you answer it.** Prism can call an address when someone answers a question of an agent, or
  approves or sends back its work. The call says which issue and what happened, signed; what you wrote stays in
  Prism. It works with any agent that can receive a webhook, and for now it is set through the API: see
  [agent webhooks](docs/endpoints.md#agent-webhooks). Addresses of your own machine or network have to be allowed first,
  in `PRISM_WEBHOOK_HOSTS`. (#339)

### Changed
- **An issue in progress no longer goes back to To do on its own.** When its agent spends 30 minutes without
  calling Prism, the issue stays in its column, with the same agent, and says when it was last seen. Its next
  call goes on as if nothing had happened. If it is needed, another agent can take the issue meanwhile: it is
  told who had it and on which branch, and the first one, that it is not its own any more. Deleting the token of an
  agent that has another one like it no longer drops what it was working on either. (#337)

### Fixed
- **`install.sh` says how to go on where Node.js does not start.** A minimal Linux may lack a library that recent
  versions need, `libatomic`: it stopped with an error of the system, and the second time with none. Now it says
  which one, with the command that installs it on Debian, Fedora and openSUSE. (#335)
- **In dark, cards, menus and dialogs have an edge again.** They were drawn with the shadow of the light theme, which
  does not show on a dark background. (#344)

## [2.0.0-beta.3] — 2026-12-28

Headline: **say what to change in a video or an audio, at its second.** Whoever reviews one writes each note at
its moment, and the agent reads them as text. Audio is new too: it opens in Prism, with its wave.

### Before you update
- **Your data opens as it is**, if you come from 2.0.0-beta.2 or beta.1, and there is nothing to set. If you go
  back to beta.2 it opens there too, and the audio you uploaded is offered as a download. (#328)
- If you come from 1.7, read the notes of [2.0.0-beta.2](#200-beta2--2026-12-26) first: 2.0 does not open that data.

### Added
- **Review a video with notes at their second.** Whoever an issue waits for finds, under its video, its frames to
  move along, and a button to write what has to change right there. The notes are marked on the frames, take you
  to their moment, and can be changed or deleted until they are sent. *Send back with 2 notes* sends them as text
  («0:34 One second longer»), and the next version shows them beside it. An issue with several videos has one
  answer, with the notes of each. What is not sent stays on the device, and Prism says so before you approve or
  leave. The frames are there for an MP4 or a MOV; a WebM has a plain line. (#325)
- **Audio, with its wave.** MP3, M4A and WAV, up to 200 MB, as documents of a space and as results of an issue.
  Press the wave or drag along it to go to a moment, and review it with notes, as a video. The library and the
  cards show it in small. On a computer, a video with sound has its wave too, under its frames. (#328)
- **Notes on any video or audio of an issue, also when nobody has to review it.** A *Notes* button says how many
  there are, and shows them or takes them away. Each is saved as a comment on the issue, with its second. (#330)
- **Notes over the whole screen of a computer.** The frames and the button to write a note go while the video
  plays, and come back with the mouse. (#330)
- **An agent can upload from more than one folder.** `PRISM_UPLOAD_DIRS`, in the configuration of its MCP server,
  lists the folders whose files it may upload besides the one it works in. Without it, nothing changes. (#332)

### Changed
- **Prism has a new icon** in the tab of the browser and on the home screen of an iPhone. (#324)
- **There is a [website](https://oscarmenendezgarcia.github.io/prism/)**, with a film of under a minute, and an
  address for anyone who is not on GitHub or has something private to say: prismkanban@proton.me. (#322, #323)

### Fixed
- **A video that does not open at once is opened again.** A browser refuses a good file now and then, and Prism
  said that it could not play it. It is tried twice more before that is said, and then there is a button to try
  again. (#331)
- **What is beside the time of a video stays still while it plays.** (#327)

## [2.0.0-beta.2] — 2026-12-26

Headline: **one board for people and agents, from the plan to the result.** Work starts in a document and
ends in another, both on the board. Questions and reviews have a name on them, and reach that person or
agent. And the beta is now the version of Prism: `npx prism-kanban start` brings it.

What each route and tool takes and answers, new ones included, is in [the REST API](docs/endpoints.md) and [the
MCP tools](docs/mcp-server.md).

If you come from 1.7, read the notes of [2.0.0-beta.1](#200-beta1--2026-12-10) too: they say what 2.0 is, and
what it no longer has.

### Before you update
- **2.0 does not open the data of 1.x.** It starts from scratch: nothing is converted, and there is no way to
  bring the board of a 1.x over. Started where there was one, it says so, makes its own `prism-2.db` and
  leaves `prism.db` as it was, whether the 1.x is running or not. (#294)
- **2.0.0-beta.1 did convert that file.** Its databases, also called `prism.db`, go on opening with everything
  in them. (#294)
- **It needs Node.js 22 or later.** The SQLite library no longer brings a binary for Node.js 20, so there the
  installation ends in an error, unless the computer can compile it. (#309)
- **1.x gets no more fixes.** `npm install -g prism-kanban`, `install.sh` and the Docker image with no tag bring
  2.0. With a 1.x installed, `npx prism-kanban` goes on starting that one. (#292)
- **If an agent of yours reached Prism at an `https://` address, revoke its token and make another.** The MCP
  server of 2.0.0-beta.1 spoke plain `http` to port 80, with the token in the request. Now it goes over TLS,
  checks the certificate and never falls back to `http`. (#290)
- **`prism init --token` is gone.** It wrote the token where every Claude Code session of the user reads it.
  Connect each agent with `prism init --harness … --token-file …`. An entry made before goes on working, but
  revoke its token if several agents shared it. (#259)
- **With several spaces, say which one.** `kanban_create_task`, `kanban_clear_board` and `POST`/`DELETE
  /api/v1/tasks` without a space used General. Now they do nothing and answer `SPACE_REQUIRED`, with the ids to
  choose from. The MCP tools also refuse a parameter they do not have, and name the right one. (#273)

### Added

**Artifacts: the documents of the work**
- **Documents live on the board.** A web page, Markdown, a CSV, an image, a PDF: people and agents upload them,
  and read them in Prism, on a phone too. An issue says which document it came from and what it produced, and
  the page of a document shows its issues and how they are going. *Artifacts*, beside *Board* and *List*, is
  the library of the space. Web pages run isolated, with no access to Prism or the network. Agents use
  `kanban_add_artifact` and `kanban_read_artifact`. Up to 5 MB each. (#245, #246, #270, #282)
- **Videos too**: MP4, MOV and WebM, up to 200 MB. A video fills its page, and is reviewed while it plays.
  The library and the cards show a frame of it and how long it lasts. Prism does not convert videos: one your
  browser cannot play is offered as a download. (#297, #304, #306)
- **A document has versions.** A new one takes the place of the last and keeps its issues; the earlier ones
  stay, and say that they were replaced. (#280)
- **The page of a document keeps up to date while it is open**: its issues, who has them and what they made.
  A new version is announced, and does not change what you are reading. (#296)
- **Whoever uploaded a document can delete it**, with all its versions. If several people uploaded them, only an
  admin. Never with a token, of an agent or personal. One that issues come from has to be unlinked first. (#298,
  #300)
- A space holds 2000 MB of documents and videos; `PRISM_ARTIFACTS_SPACE_MB` changes it. They are kept in the
  database, so a copy of that file has them all. (#297)

**Questions and reviews**
- **An issue says whom it waits for.** An agent asks someone by name, and can ask several things at once, each
  of someone else. Work can be handed in for a review: it is done when that person approves it, or goes back
  with the reason. Only the reviewer or an admin approves, an agent never its own work, and only a person changes
  the reviewer. (#281, #302, #305)
- **A card says for how long it has waited**, and stands out once it has waited a day for you. (#311)
- **The bell in the header has what waits for you**, in every space, with which agent asks: «Hermes · Nina asks».
  *Answer* or *Open* takes you to the issue. A review can be approved there, and a question you already answered in
  the chat of the agent closed. A bot has the same in `kanban_waiting_for_me`, and answers with
  `kanban_answer_task`. (#281, #283, #293, #303, #314)
- **The answer is only for the agent that asked**, and so is the work sent back. If it does not pick it up in 30
  minutes, the person whose agent it is finds it in the bell and can *Release* it for others. The question and
  its answer stay on the issue. (#293, #299, #301)
- **An agent can wait for something to finish**, such as tests or a build, with `waitsFor: "process"`. Nobody is
  notified, and it keeps the issue. (#289)

**Agents**
- **`prism init --harness` connects one agent**, of Claude Code, Codex, Hermes or pi. It writes the path of a file
  with the token, never the token, and only where that agent reads it. The MCP server takes that path in
  `PRISM_TOKEN_FILE`. *Settings* shows the commands, with the address of your Prism. (#258, #259, #307)
- **`prism doctor --url … --token-file …` checks the connection of an agent**: whether that Prism answers, whose
  the token is, when it expires and which spaces it reaches. (#291)
- **Prism serves the rules its agents follow**, the same for all, over MCP and in
  `GET /api/v1/agent-instructions`. Add yours in `<DATA_DIR>/agent-instructions.md`. (#255, #258, #302)

**The board**
- **Find forgotten issues**: *Idle for* 1, 3, 7 or 30 days, in the filters, in `kanban_find_issues` and in the
  API (`idleDays`). A card says how long nothing has happened on it. (#276)
- **⌘K does what you say, once you accept it** (experimental, off by default). With a model of yours in
  `PRISM_COMMAND_BAR_MODEL_URL`, it creates, finds, moves, assigns, labels or comments from a phrase. It says what
  it would do first, and nothing changes until you accept. Without a model, ⌘K only searches. (#274)

### Changed
- **A new look, light by default.** The dark theme stays: choose light, dark or system in *Settings*. (#249, #250,
  #283)
- **The board scrolls whole**, with the names of its columns in sight, and not each column on its own. (#252)
- **On a phone**, everything you touch has room for a finger, writing in a field no longer zooms the page, and an
  open issue fits between the bars of the browser. (#260, #262, #263, #265, #277)
- **Tokens are in *Settings***, in the account menu, and the settings of a space in its ⋮ menu. (#284)
- **An agent keeps its issues while it goes on calling Prism**, whichever issue the call is about. Working on one
  no longer loses the others after 30 minutes. (#243)
- **A quiet agent says when it was last seen**, where it said *No signal*. (#289)
- **Work without a pull request can be handed in too**: `prUrl` is optional in `kanban_submit_task`, and without it
  the issue goes to *Done*, unless someone has to review it. (#268)
- **A beta looks for updates in `latest` and in `next`**, and takes the newest. A release still never takes a
  beta. (#292)
- **`prism doctor` checks the connection, and not the machine, where `KANBAN_API_URL`, `PRISM_TOKEN` or
  `PRISM_TOKEN_FILE` is set.** `--data-dir` keeps it on the machine. (#291)
- **A search takes words, and an issue has to have them all.** `*` and `OR` no longer mean anything. (#275)

### Fixed
- **A port in use stops the start before anything else**, and no file is made or touched. (#294)
- **An issue its agent moved to *Done* stays there.** It went back to *To do* when the claim expired. (#268)
- **An agent token for some spaces can search**, in those spaces. It got a 403. (#279)
- **A search finds file names and words with a hyphen**, such as `notes.md`. (#275)
- **Copy works over plain `http`**, as at home or in an office. Browsers give the page no clipboard there. (#288)
- **Signing in works while an old session is open.** It answered 403, also after accepting an invitation. (#266)
- **Comments show their format**: bold, lists, links, code and tables. (#285)
- **Changing space** no longer shows an empty board while the new one loads, and the tabs do not overlap. (#295)
- **An empty board says how to start with 2.0**: connect an agent from *Settings*. It still told you to press the
  *Run* of 1.x, which is gone. (#309)
- **`install.sh` works where Node.js is missing.** (#292)
- **The MCP server says its real version.** (#244)
- **The npm package carries the documents its README links to.** (#308)
- **An agent refused a file outside its folder is told what to do**: copy it there, or pass its text. (#313)
- **Someone who joins starts in a space with issues**, not in an empty *General* beside a full board. (#312)
- **A board with a filter that nothing matches says so.** It said that there was nothing in it. (#312)
- **The browser's Back closes what is open**, an issue, a document or a dialog, where it left Prism. Forward opens an
  issue or a document again, and a reload keeps it. (#316)
- **What you wrote and did not send is not lost by closing**: Prism asks first, as in a new issue, a comment, an
  answer or the settings of a space. (#316)
- **A card shows its label whole** where there is room for it, and it is the name of the document that is cut. (#317)
- **An error says what happened**: that Prism could not be reached, where it said «Failed to fetch», or which files
  it takes, when it cannot keep yours. (#312)
- **Enter in a new issue without a type no longer loses what you wrote.** It closed the form. (#310)
- **Deleting an issue from its card asks first**, and says if it has sub-tasks or issues, which stay. (#310)

### Removed
- **The conversion of the data of 1.x**, with the copy it kept in `prism.db.before-v2`. (#294)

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
