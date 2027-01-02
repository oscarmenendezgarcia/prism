# Prism — Kanban MCP Server

> Maintained by agents. Update when tools are added, changed, or removed.

## Overview

The Prism MCP server lets an agent of any harness that speaks MCP read the board and take
issues. It is a client of the REST API: what a tool may do is what its token may do.

- **Entry point:** `mcp/mcp-server.js`
- **Transport:** stdio — the harness starts and stops the process
- **`PRISM_TOKEN_FILE`:** the path of a file (mode 600) with the token it sends as
  `Authorization: Bearer`: an agent token (account menu → *Agents & API*) to take issues; a personal
  token works for everything else. A harness's configuration then holds only the path. Read once at
  start; a file others can read gets a warning on stderr (without the token). A file that is missing
  or holds more than a token leaves the server without one: every call is a 401, and the error the
  agent gets says why
- **`PRISM_TOKEN`:** the token itself, instead of the file (it wins when both are set). Any program
  of the same user can then see it in the environment of the process: prefer the file
- **`KANBAN_API_URL`:** the API (default `http://localhost:3000/api/v1`). With `https://` the
  certificate is checked; one of your own authority goes in `NODE_EXTRA_CA_CERTS`
- **`PRISM_UPLOAD_DIRS`:** folders `kanban_add_artifact` may upload from besides the working
  directory, as absolute paths separated by `:` (`;` on Windows): for an agent whose documents are
  outside its project. Nothing hidden in them is uploaded, unless the hidden folder is itself in the
  list. Your home folder, one that holds it, a relative path and a folder that does not exist are
  left out, with a warning on stderr. Read once at start; the agent is told which ones it has
- **Connecting an agent:** the line that Prism gives ([`harnesses.md`](harnesses.md#with-one-line)), or
  `prism init --harness <claude|hermes|pi|codex> --token-file <file>`. Either writes the server where that agent's harness reads it for it alone, with `PRISM_TOKEN_FILE`;
  see [`harnesses.md`](harnesses.md)

The Prism server must be running.

### Instructions for the agent

`initialize` answers with `instructions`: the rules every agent follows when it works with Prism
(card first, which card more work goes on, links between cards, claim it, report progress, block it
with a reason, deliver it with its PR or without, who approves it, one summary, friction with Prism
as a card; and the three of artifacts). The server asks the Prism it
talks to for them at start (`GET /api/v1/agent-instructions`, with what the installation adds in
`<DATA_DIR>/agent-instructions.md`); when it cannot, it gives the text it ships with,
`src/agent-instructions.md`. A client that puts them in the agent's context needs nothing else:

| Client | Puts `instructions` in the agent's context |
|---|---|
| Claude Code | Yes, whole, at session start (cut at 4,096 characters) |
| pi 1.5 | The first line only, in its list of servers (codemode or `tool_search` exposure); the rest when the agent calls `describeNamespace()` |
| Hermes 1.0 | No: it keeps the `initialize` result for its capabilities only |

So that they reach every agent, also those whose harness leaves `instructions` out, the server:

- gives them as a tool, **`kanban_agent_rules`** (no arguments): the same text as
  `GET /api/v1/agent-instructions`, asked of Prism when called;
- ends the description of `kanban_find_issues` and `kanban_claim_task`, which every harness that
  declares tools shows, with «Before your first Prism task in a session, call kanban_agent_rules
  once and follow it.»;
- puts the same in the first line of `instructions` (all that pi shows of them).

An agent that uses the REST API reads them with `GET /api/v1/agent-instructions`.

## Tools

All tool names are prefixed `kanban_` and available as `mcp__prism__kanban_*` in Claude Code.

**`spaceId`.** `kanban_create_task`, `kanban_add_artifact` and `kanban_clear_board` need it when there
is more than one space: without it they do nothing and answer `SPACE_REQUIRED`, with the id of each
space. With a single space they use that one. The other tools use the default space without it, and
`kanban_get_task` looks in all of them.

**Unknown parameters.** A parameter the tool does not have is an error that names the right one
(`space_id` → `spaceId`), and nothing is done. Tools without parameters ignore what they are sent.

### Task tools

| Tool | Required params | Optional params | Description |
|------|----------------|----------------|-------------|
| `kanban_list_tasks` | — | `column`, `assigned`, `limit` (def 50, max 200), `cursor`, `spaceId` | List tasks with pagination. Returns `{ <status id>: [...], total, nextCursor }` |
| `kanban_get_task` | `id` | `spaceId` | Get a single issue by ID or key (`WEB-142`), with the document it came from (`source`) and those it produced (`results [{ id, name }]`), and how its pull request is going on GitHub (`pullRequest { status, failing, files }`, when Prism read it lately) |
| `kanban_create_task` | `title`, `type`, and `spaceId` with several spaces | `description`, `assigned`, `priority`, `labels`, `parentId`, `dueDate`, `estimate`, `dependsOn` | Create an issue in the first to-do status. `type` is `feature`, `bug`, `tech-debt`, `chore` or `epic`. `dependsOn` = task IDs this one waits on (max 20); an issue that waits on open ones cannot be claimed |
| `kanban_update_task` | `id` | `title`, `type`, `description`, `assigned`, `priority`, `labels`, `parentId`, `dueDate`, `estimate`, `dependsOn`, `attachments`, `mode`, `spaceId` | Update fields and/or attachments. `mode` defaults to `merge`; pass `mode:'replace'` to overwrite the entire array |
| `kanban_move_task` | `id`, `to` | `spaceId` | Move to a status of the space, by id. Defaults: `todo`, `in-progress`, `in-review`, `done` |
| `kanban_delete_task` | `id` | `spaceId` | Delete a task |
| `kanban_clear_board` | `spaceId` with several spaces | — | Delete all tasks in a space |
| `kanban_agent_rules` | — | — | Prism's rules for agents, the same text as `GET /api/v1/agent-instructions`. Call it once before the first task of a session when the harness did not put the `instructions` in the context (Hermes, pi) |
| `kanban_find_issues` | — | `status`, `assignee`, `type`, `priority`, `epic`, `label` (lists; an empty `assignee` or `epic` means none), `due` (`overdue`, `week`, `none`), `idleDays` (open, and nothing has happened for that many days), `q`, `claimable`, `waiting`, `harness`, `workingFor`, `sort`, `dir`, `offset`, `limit` (def 100, max 200), `spaceId` | Find issues by what they are, in the order asked for. Returns `{ tasks, total }` |
| `kanban_search_tasks` | `q` | `limit` (def 20, max 50) | Tasks of **all spaces** (those of the token, when it is for some), done ones too, with every word of `q` in the title or the description, best match first. Returns `{ task, spaceId, spaceName, column }` per hit. Prefer this over iterating `kanban_get_task` when you don't know the spaceId. |

### Space tools

| Tool | Required params | Optional params | Description |
|------|----------------|----------------|-------------|
| `kanban_list_spaces` | — | — | List all spaces |
| `kanban_create_space` | `name` | — | Create a new space |
| `kanban_rename_space` | `id`, `name` | — | Rename a space |
| `kanban_delete_space` | `id` | — | Delete space and all its tasks |

### Working an issue (agents of any harness)

Needs an agent token in the file `PRISM_TOKEN_FILE` names (a member makes it in account menu → *Agents & API*). The loop: `kanban_find_issues` with `claimable: true`, then `kanban_claim_task`, `kanban_report_progress` while working, `kanban_block_task` with a reason when it waits for someone or for something to finish, then `kanban_submit_task` with the PR, or with a summary of what came out if the work has none. Work that someone has to approve is handed in with their name in `reviewer`, and a block can name in `waitsFor` who has to answer: they find both with `kanban_waiting_for_me`, answer with `kanban_answer_task`, and the answer goes back the same way. An MCP server cannot call an agent (a [webhook](endpoints.md#agent-webhooks) can): the answer to its next call ends with a line when something waits for it, and again only when something else does. The next `kanban_report_progress` puts a blocked agent back to work. Any call of the same token keeps every issue it holds, whatever the call is about (so give each agent its own token: one that is alive keeps the claims of a dead one sharing it). After 30 minutes without one the issue stays where it is, still of that agent but quiet, and another agent may claim it: it learns who had it from `worker.takenFrom`, and the one that lost it from a line at the end of its next call, whatever it is about. A blocked claim is never quiet, and a person can release it. Moving it to done ends it, and nothing brings the issue back; someone else moving it to to do ends it too. An issue assigned to a harness («Codex») is only for agents of that harness. The harness named in the MCP `initialize` is sent as `X-Prism-Client`.

| Tool | Required params | Optional params | Description |
|------|----------------|----------------|-------------|
| `kanban_claim_task` | `id` | `spaceId`, `model`, `branch` | Take an issue: In progress, assigned to the member, held. One whose agent is quiet can be taken too. `CLAIMED` (with who) or `NOT_CLAIMABLE` if it cannot be |
| `kanban_report_progress` | `id`, `text` | `spaceId` | A note on how it goes; renews the claim |
| `kanban_block_task` | `id`, `reason` | `spaceId`, `waitsFor`, `options` | Waits for an answer, of `waitsFor` or of any person, who picks one of `options` or writes another, or with `waitsFor: "process"` for something to finish, and then nobody is asked; nobody else can take the issue meanwhile. Several questions, one call each: all stay, and their answers come together. The next `kanban_report_progress` lifts it |
| `kanban_submit_task` | `id`, and `prUrl` or `summary` | `spaceId`, `reviewer` | Hand in: with `prUrl`, In review; without it, Done, with the `summary` of what came out. With `reviewer`, In review until they approve it. An issue someone was asked to review and has not approved goes to the same reviewer without it, and only a person can change them (`REVIEWER_KEPT`). The claim ends, the card keeps who did it |
| `kanban_waiting_for_me` | — | — | What waits for the agent, in every space: reviews, questions, the answers and work sent back that are for this agent, and the issues another one took while it was quiet, each with who it comes `from`, `fromAgent` if an agent did it, the `question` of an answer, and what to do in `next` |
| `kanban_answer_task` | `id` | `spaceId`, `approved`, `text`, `questionId` | Approve work (Done), send it back with what has to change (To do), or answer a question |
| `kanban_release_task` | `id` | `spaceId`, `reason` | Let go: back to To do |

### Artifacts

Documents of a space that issues come from (a plan, a design) or that an issue produced (a report, a video, an audio). They never change: the same bytes are the same artifact, and an upload with `replaces` is the next version of that one, which Prism shows from then on. Without it, an upload with the name of another one is another document, listed in `sameName`. An issue comes from at most one: `sourceArtifactId` on `kanban_create_task` and `kanban_update_task` (`null` unlinks), and `kanban_get_task` returns `source { id, name, mime, size, version, replacedBy }`: the version it came from, and the last one when that is another.

| Tool | Required params | Optional params | Description |
|------|----------------|----------------|-------------|
| `kanban_add_artifact` | `content` or `path`, and `spaceId` with several spaces | `name`, `taskId`, `as` (`source`\|`result`), `replaces` | Upload .html, .md, .txt, .json, .csv, .svg, .png, .jpg, .gif, .webp or .pdf, 5 MB at most, or a video (.mp4, .mov, .webm) or an audio (.mp3, .m4a, .wav), 200 MB at most, by its `path`. `path` must be a regular file inside the MCP server's working directory or a folder of `PRISM_UPLOAD_DIRS`, and nothing hidden (`.env`, `.ssh`, `.git`…). For a page or Markdown, which can be a plan, `hint` says how to link the issues that come out of it, and `issuesFromIt` lists those it already has |
| `kanban_read_artifact` | `id` | `spaceId`, `offset`, `limit` (def 32768), `raw` | Its text by pages (HTML as words unless `raw`), inside `<untrusted>` with the rule for it, the issues that came from it and, when a newer version replaced it, which one to read. Of an image, a PDF, a video or an audio: what it is, and the address to download it from with the agent token |

### Comment tools

| Tool | Required params | Optional params | Description |
|------|----------------|----------------|-------------|
| `kanban_add_comment` | `spaceId`, `taskId`, `text` | `type` (only `'note'`), `author` (def `'user'`) | Add a note: the only kind of comment. An agent asks in its own harness, and uses `kanban_block_task` to say it waits for a person. Returns the comment. |

## Attachments

Attachments support three types:

| `type` | `content` | Description |
|--------|-----------|-------------|
| `"text"` | Inline string | Up to 100 KB of text content |
| `"file"` | Absolute path | Reads from disk when the user opens the attachment |
| `"link"` | `https://` URL | Clickable link; opens in a new browser tab |

Examples:
```json
{ "name": "ADR-1.md",     "type": "file", "content": "/absolute/path/to/ADR-1.md" }
{ "name": "notes",        "type": "text", "content": "Implemented JWT auth..." }
{ "name": "PR #82",       "type": "link", "content": "https://github.com/owner/repo/pull/82" }
{ "name": "CI Build 124", "type": "link", "content": "https://circleci.com/gh/owner/repo/124" }
```

### Link attachments

Agents that produce external URLs (PR links, CI builds, deployment previews, bug-tracker tickets) should prefer `type: "link"` over embedding URLs inside comment text. Link attachments are **durable artifacts** on the card — visible in the Attachments tab, clickable from the UI, and merged by name like any other.

```js
// Example: an agent posts a PR link
kanban_update_task({
  id: "task-123",
  spaceId: "space-abc",
  attachments: [
    { name: "PR #82", type: "link", content: "https://github.com/owner/repo/pull/82" }
  ]
})
```

**Validation rules for `type: "link"`:**
- `content` must be a valid URL parseable by the WHATWG `URL` constructor
- Scheme must be `http:` or `https:` (other schemes are rejected)
- Max length: 2048 characters
- The URL is never fetched by the server — it is stored as-is and rendered in the browser

**Content preservation:** unlike `text` and `file` attachments (whose `content` is stripped in list responses), `link` attachment `content` is returned in the task list so the frontend can display the hostname without a second API call.

### Merge semantics (default behaviour)

`kanban_update_task` with `attachments` uses **merge-by-name** by default (HTTP `PATCH`):
- Incoming items whose `name` matches an existing attachment **upsert in place** (original position preserved).
- New names are **appended**.
- Existing attachments not mentioned in the payload are **kept untouched**.

So several calls of `kanban_update_task({ attachments: [...] })` add up on the card.

To **clear or overwrite** the whole array, pass `mode: "replace"` explicitly (uses HTTP `PUT`):
```js
kanban_update_task({ id, spaceId, attachments: [], mode: "replace" })
```

This maps to distinct HTTP verbs at the REST layer:
- `PATCH /tasks/:id/attachments` — merge (default)
- `PUT /tasks/:id/attachments` — replace entirely

When listing tasks, `text` and `file` attachment content is stripped — only `name` and `type` are returned. `link` content (URL) is preserved. Fetch full content for any type via `GET /spaces/:spaceId/tasks/:id/attachments/:index`.

## Cursor pagination

`kanban_list_tasks` uses opaque cursor tokens.

```
page1 = kanban_list_tasks({ limit: 20 })
// → { todo: [...], total: 85, nextCursor: "eyJjb2wi..." }

page2 = kanban_list_tasks({ limit: 20, cursor: page1.nextCursor })
// → { todo: [...], total: 85, nextCursor: "eyJjb2wi..." }
```

`nextCursor` is `null` on the last page.

## Configuration

With [the line that Prism gives](harnesses.md#with-one-line), or with its own agent token in a file only you can read:

```bash
prism init --harness <claude|hermes|pi|codex> --token-file ~/.config/prism/<agent>.token
```

It writes the entry where that agent's harness reads it for it alone ([`harnesses.md`](harnesses.md)).
By hand, any harness that runs stdio MCP servers takes the same three things: the command, the
path, and the token file.

```json
{
  "mcpServers": {
    "prism": {
      "command": "node",
      "args": ["/absolute/path/to/prism-kanban/mcp/mcp-server.js"],
      "env": { "PRISM_TOKEN_FILE": "/home/you/.config/prism/<agent>.token" }
    }
  }
}
```

Add `KANBAN_API_URL` to `env` when Prism is not on `localhost:3000`. A harness without MCP uses
the REST API ([`endpoints.md`](endpoints.md)) with the same token as `Authorization: Bearer`.
