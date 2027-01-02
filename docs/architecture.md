# Prism — Architecture

> Maintained by agents. Update this file when architectural decisions change.

## Stack

- **Backend:** Node.js native HTTP, no framework — `server.js`, routes in `src/routes/index.js`,
  handlers in `src/handlers/`
- **Persistence:** SQLite via `better-sqlite3`, one file: `<dataDir>/prism-2.db` —
  `src/services/store.js`. `prism.db` is of a 1.x, and is left alone, or of the first beta of 2.0,
  and is opened (`src/utils/databaseFile.js`)
- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 + Vite + Zustand (`frontend/`), built
  into `dist/` and served by the backend
- **MCP server:** `mcp/mcp-server.js` (stdio), a client of the REST API through
  `mcp/kanban-client.js`

## A request

1. **Access** (`src/utils/access.js`). On loopback, the `Host` header must name this machine
   or be in `ALLOWED_HOSTS` (DNS rebinding); a browser `Origin` must be same-origin or in
   `ALLOWED_ORIGINS`.
2. **Who** (`src/handlers/auth.js`). A session cookie, or `Authorization: Bearer <token>`. A
   token counts for that request alone; a wrong one does not fall back to the cookie.
3. **May they** (`src/utils/permissions.js`). The least role for every route. What is not
   listed: anyone signed in reads, only an admin writes. Agent tokens go through
   `agentMayRequest` instead.
4. **The router** and its handler.

Who signs a change comes from the session or the token — `readActor(req)`, and
`readWorker(req)` for an agent — never from the request body or headers.

## Data model

| Table | Holds |
|-------|-------|
| `spaces`, `space_keys` | Spaces and their issue keys (`WEB`); old keys keep resolving |
| `statuses` | The statuses of each space, each in a category: todo, in-progress, done |
| `tasks` | Issues: key, status, rank, type (an epic too), parent, dependencies, labels, priority, due date, estimate, Markdown description, attachments, `agentsAllowed`, `prUrl`, `lastWorker` |
| `task_claims` | The claim an agent holds on an issue: one per issue, `working` or `blocked` |
| `pull_requests` | What GitHub last said of the pull requests of the issues. All of it can be read again |
| `task_history` | Every change of every issue, with who made it |
| `comments` | Notes on issues |
| `saved_filters` | Filters of a person, or shared with the team |
| `users`, `sessions`, `account_links` | Accounts, sessions, invitations and reset links |
| `api_tokens` | Personal and agent tokens (`kind`, `harness`, `label`, `space_ids`) |
| `agent_links` | The links that connect an agent: a hash of the code, whose it is, what it will give and when it was used |
| `push_phones` | The iPhones that are told what waits, each with the session it was turned on from. The key that signs is not here: it is the file `push-key` |

Passwords are scrypt hashes. Session, link and API token secrets are stored only as SHA-256
hashes (`src/services/accounts.js`).

## Accounts

Roles: viewer, member, admin. The first account is the admin, made with the setup code the
server prints on its first run (`<dataDir>/setup-code`). Admins invite people; a person makes
their own API tokens. `prism reset-password <email>` makes a reset link from the server's
shell.

## Agents

An external agent, from any harness, works with an **agent token** that a member makes for a
harness and a set of spaces. The token acts as that member, at most a member, and only in its
spaces; the harness is what the member declared. The contract is in
[`agent-contract.md`](agent-contract.md).

- **Claims** (`src/services/claims.js`): claim → progress → block → submit, or release. A claim
  is a 30 minute lease that any call of the agent renews, for every issue it holds. After it the claim is
  quiet: the issue stays where it is, with its agent, and another agent may take it. The one that lost
  it is told on its next call. Nothing runs on a timer: quiet is read from the dates. A blocked claim
  is never quiet. Deleting the last token of an agent ends its claims. Moving the issue to done or to do
  ends it. An issue that is done stays done, whichever way the claim on it ends.
- **Waits** (`src/services/waits.js`): whose turn an issue is, one row per issue in `task_waits`,
  with the member and the agent on each side. An agent is its member, harness and label, so a new
  token does not lose what waited for the old one. An answer is for the agent that asked alone,
  until it is late or has no token left.
- **Webhooks** (`src/services/webhooks.js`): the address of an agent to call when a wait gives it back its
  turn, or its work is approved. The answer leaves a row in `webhook_deliveries`, in the same transaction; the call is
  made afterwards, and what is left when the server stops goes on at the next start. Which addresses
  may be called is in `src/utils/webhookAddress.js`.
- **Push** (`src/services/push.js`): what waits for someone, told on their iPhone. It reads the same list as the
  bell every 15 seconds and tells what is new; nothing else calls it. A phone hangs from its session.
- **Pull requests** (`src/services/issuePullRequests.js`): what GitHub says of the one an agent handed in,
  asked with `GET` by `src/services/github.js` and to its API alone. Nothing runs on a timer here:
  it is read when someone looks and what is kept is old, with its `ETag`, and a board leaves half of the
  hour's requests for the issues someone opens. It changes nothing of the issue: a merge does not move it.
- **Harnesses** (`src/utils/workerHarnesses.js`): a known list, plus `PRISM_HARNESSES` per
  installation. Assigning an issue to a harness by name («Codex») means only agents of that
  harness may claim it.
- **Typed actor.** Each history entry says whether a member, an agent, the command bar or the
  system made it (`actorKind`), with member, harness and model, all from the session or token.
  The command bar's come only from accepting one of its suggestions (`X-Prism-Proposal`), which
  the server checks: see [the contract](command-bar-contract.md#interpretar).
  When a person corrects what an agent set, the pair is kept; an admin exports them from
  `GET /api/v1/history/corrections` as JSON Lines.

## Frontend

The app polls the board (and the list, when it is open) every 3 seconds. The board loads what is on
screen (`GET /spaces/:id/board`, a page per column) and answers with an `ETag`, so an unchanged
board costs a 304. A component that shows something else of the server, such as the page of a
document, asks for it in the same poll while it is on screen, with `usePolled` and a route that
answers with an `ETag`.

## Legacy agent executor

Prism launching agent CLIs on the server itself (`src/services/taskRunner.js`, with run tokens
from `createRunToken` limited by `runMayRequest`, and people's text wrapped by `untrusted()` in
its prompts). Out of the UI and off by default: its routes answer 404 `EXECUTOR_DISABLED` unless
the server starts with `PRISM_EXECUTOR=1`. Removed in 2.1.

## Removed in 2.0

Pipelines, Folio and the terminal.

## Key decisions

| Decision | Why |
|----------|-----|
| Native Node.js HTTP, no framework | Few dependencies; the server is small |
| One SQLite file | No database server to run |
| Agents take issues; Prism does not run them | Harnesses bring their own sub-agents and models. Prism keeps the board and shows who works |
| A claim is a lease, checked when read | No timers or workers to keep in step |
| Who acts comes from the session or token | A request cannot sign as someone else |
