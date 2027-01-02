# Prism — API Endpoints

> Maintained by agents. Update when endpoints are added, changed, or removed.
> Base URL: `http://localhost:3000/api/v1`

## Spaces

| Method | Path | Description |
|--------|------|-------------|
| GET | `/spaces` | List all spaces |
| POST | `/spaces` | Create a space `{ name, key?, workingDirectory? }` |
| GET | `/spaces/:id` | Get a space |
| PUT | `/spaces/:id` | Rename/update a space `{ name?, key?, workingDirectory?, pinned?, pinnedRank? }` |
| DELETE | `/spaces/:id` | Delete a space and all its tasks |

## Tasks (space-scoped)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/spaces/:spaceId/board` | What the board shows: `{ columns: { [statusId]: { tasks, total, rankBefore?, rankAfter? } }, epics }`. The first 100 cards of a column, the last 50 of a done one, in rank order. Params: `?limits=<statusId>:<n>,...` (max 2000), the filters of `/issues`, `?include=<id>,...` (max 20: cards to bring past the limit of their column, not added to `total`), `?totals=1` (just `{ totals: { [statusId]: n } }`). Cards carry `epic`, `parentKey`, `progress`, `lastActivityAt` and at most 400 characters of description (`descriptionTruncated`), and no comments. Answers with an `ETag`, and 304 to an `If-None-Match` that still holds |
| GET | `/spaces/:spaceId/issues` | A page of the issues that match: `{ tasks, total }`, with what a card carries and without descriptions. Filters, any of the values of a field, and fields together: `?status=`, `?assignee=`, `?type=`, `?priority=`, `?epic=`, `?label=`, repeated for several (an empty `assignee` or `epic` means none; an epic holds itself, its issues and their sub-tasks); `?due=overdue\|week\|none` with `?today=YYYY-MM-DD` for the day of whoever asks; `?idleDays=N` (1 to 365: open issues, epics apart, where nothing has happened for N days of 24 hours, counted from their `lastActivityAt`: the last change, claim, progress, block or delivery by a person or an agent, or the last comment; not what Prism does on its own, such as ending a claim, nor the place in the column); `?q=` (title or key); of agents `?claimable=1` (an agent could take it now: to do, `agentsAllowed`, no live claim, nothing open it waits for, not an epic; asked with an agent token, not assigned to another harness), `?waiting=1` (an agent waits for an answer nobody gave yet), `?harness=` (working on it now, or delivered it) and `?workingFor=<member id>` (working on it now), the last two repeated for several. `?sort=key\|title\|status\|priority\|assignee\|type\|epic\|estimate\|due\|updated\|created`, `?dir=asc\|desc` (default `key`, `desc`; no value goes last), `?offset=`, `?limit=` (default 100, max 200). `ETag` and 304 as the board. `?fields=id` gives `{ ids, total }` of the first 500 |
| GET | `/spaces/:spaceId/issues/labels` | The labels in use: `{ labels }` |
| GET | `/spaces/:spaceId/issues/people` | Who has issues there: `{ assignees, harnesses }`, as the filters by assignee and by harness take them |
| PATCH | `/spaces/:spaceId/tasks/bulk` | Change up to 500 issues, all or none, each with its history: `{ ids, changes: { statusId?, assigned?, priority?, addLabels?, removeLabels? } }`, where an empty `assigned` unassigns. Answers `{ updated }`, those that changed. What stops one stops them all and says which: 404 with `missing`, the ids that are not there; 400; or 409 `TASK_RUN_ACTIVE` |
| GET | `/spaces/:spaceId/filters` | The saved filters someone can use, their own and the team's: `{ filters: [{ id, name, shared, filters, mine, canChange }] }` |
| POST | `/spaces/:spaceId/filters` | Save a filter `{ name, filters, shared? }`, where `filters` has the fields of `/issues` as lists, and `due` and `q`. Up to 100 per person and space. `shared` needs a member. 409 `NAME_TAKEN` if they already have one with that name |
| PUT | `/spaces/:spaceId/filters/:id` | Change `{ name?, filters?, shared? }`. Only whoever made it; an admin can rename one the team sees |
| DELETE | `/spaces/:spaceId/filters/:id` | Delete it: whoever made it, or an admin if the team sees it |
| GET | `/spaces/:spaceId/tasks` | List issues grouped by status id. Params: `?status=` (or `?column=`), `?category=todo\|in-progress\|done`, `?assigned=`, `?limit=` (default 50, max 200), `?cursor=` |
| GET | `/spaces/:spaceId/tasks?parent=<id>` | The issues under one, without descriptions: `{ tasks, done, total }`. `?limit=` (default 200, max 1000) |
| GET | `/spaces/:spaceId/tasks?ids=<id>,<id>` | Issues by id, in any column: `{ tasks, total }` (max 100) |
| POST | `/spaces/:spaceId/tasks` | Create issue `{ title, type, statusId?, priority?, labels?, parentId?, dueDate?, estimate?, description?, assigned?, attachments?, dependsOn? }`. `type` may be `epic`. `assigned` is a person on the team or a harness by id or name (`codex`, «Claude Code»), kept as the board names it («Codex»): only an agent of that harness can claim it. «Other» is not assignable. Starts in the first to-do status |
| DELETE | `/spaces/:spaceId/tasks` | Clear all tasks in space |
| GET | `/spaces/:spaceId/tasks/:id` | Get an issue, with its `children` and its `results [{ id, name }]`, the documents it produced, when it has any. Every route here takes the key (`WEB-142`) in place of the id |
| GET | `/spaces/:spaceId/tasks/:id?view=panel` | The whole issue with its `isBlocked`, `blockedByCount`, `parent` and `progress` (`{ done, total }` of the issues under it), no attachment content and no `children`. `ETag` and 304 as the board |
| GET | `/spaces/:spaceId/tasks/:id/history` | What changed, newest first: `{ history: [{ id, actor, field, oldValue, newValue, createdAt, actorMeta, actorKind, memberId, harness, model, requestId, trusted, correctsId }] }`. `actorMeta` is `{ harness, harnessLabel, member: { id, name }, model, label }` when an agent did it, else null. `actorKind` is `member`, `agent`, `command_bar` or `system` (Prism on its own), from the session or token, never from the request: `X-Prism-Actor` does not change it. `model` is the one the agent claimed with. `requestId` is what the client sent in `X-Prism-Request-Id` (letters, digits, `-`, `_`, up to 64), to group the acts of one order. `trusted` is false on a server without accounts, where `memberId` is null. `correctsId` is the id of the change of an agent or the command bar that this one, by a person, corrects (fields of content only, not the status). Agent events: `claimed`, `progress`, `blocked`, `released` (`newValue` `moved` or `no-token`, or the reason), `submitted`, and `expired` in histories made by 2.0.0-beta.3 or older. `claimed` has in `oldValue` the agent it was taken from, if it was quiet. Of whom it waits for: `review-asked` (`newValue`, the reviewer), `approved`, `returned` and `answered` (`oldValue`, whose work or question it was; `newValue`, the text), `review-dropped` (`oldValue`, the reviewer: it was moved elsewhere). `blocked` has in `oldValue` whom it waits for |
| GET | `/history/corrections` | Admins only. Each correction by a person of what an agent or the command bar set, across spaces, as JSON Lines (`application/x-ndjson`): `{ taskId, spaceId, field, proposal: { value, actorKind, harness, model, requestId, at }, correction: { value, memberId, at } }`. Only rows that are `trusted` |
| GET | `/issues/:key` | Find an issue by key in any space. Old keys keep working |
| GET | `/tasks/search?q=&limit=` | Issues of every space with all the words of `q`, best match first, or the one with that key or id: `{ query, count, results: [{ task, spaceId, spaceName, column }] }`. `limit` 1–50, default 20. An agent token for some spaces gets only what is in them |
| GET | `/artifacts/search?q=&limit=` | Documents of every space with all the words of `q` in their name, the issue that made them or who added them; neither accents nor capitals count. First those with them in their name, and the newest first; of each, its last version: `{ query, count, results: [{ artifact: { id, name, createdBy, createdAt, producer }, spaceId, spaceName }] }`. `limit` and agent tokens, as above |
| GET | `/worker-harnesses` | The harnesses an agent token can be made for: `{ harnesses: [{ id, label }], executor }` (`claude-code`, `codex`, `opencode`, `pi`, `hermes`, `codync`, `cursor`, `gemini`, those added with `PRISM_HARNESSES="aider:Aider,goose:Goose"`, and `other` last); `executor` is whether this server runs agents itself (`PRISM_EXECUTOR=1`). Not `/harnesses`, which is about the CLIs Prism runs |
| GET | `/agent-instructions` | The rules every agent follows when it works with Prism (card first, more work on a delivered card, links between cards, claim, progress, block with a reason, deliver with a PR or without, who approves, one summary, feedback; and the three of artifacts): `{ text }`, Markdown. The same text the MCP server gives in the `instructions` of `initialize`. The source is `src/agent-instructions.md`; what `<DATA_DIR>/agent-instructions.md` holds goes after it, under «On this Prism», read on every call. Anyone signed in, any agent token whatever its spaces, and the token of a run. When that file cannot be read, the rules go out without it and the server logs why. Claude Code cuts a server's instructions at 4,096 characters: keep what the installation adds short |
| GET | `/command-bar/tools` | What the ⌘K bar's model may call: `{ version, tools }`, `tools` in OpenAI's `tools` format, cut to the fields of [the contract](command-bar-contract.md). `version` is the short sha256 of `tools`. Whether or not a model is set |
| GET | `/command-bar` | Whether the ⌘K bar has a model on this server: `{ model }`. Anyone signed in |
| POST | `/command-bar/interpret` | `{ spaceId, text, taskId? }` → what the ⌘K bar's model (`prism-2b`) suggests for the phrase, **without running it**: `{ id, result, action, issue, confidence, question?, reason?, problem?, latencyMs }`. `result` is `ok` (then `action` is `{ tool, args }`, a tool of the contract with `spaceId` set), `invalid`, `unresolved` (a task, person or status the space does not have, in `problem`; when several tasks match, the one chosen goes back in `taskId`), `clarify` (with `question`) or `none`. Every call is logged. 404 `COMMAND_BAR_MODEL_OFF` unless `PRISM_COMMAND_BAR_MODEL_URL` is set; 504 `COMMAND_BAR_MODEL_TIMEOUT`, 502 `COMMAND_BAR_MODEL_ERROR`. Members and admins; no agent tokens. See [the contract](command-bar-contract.md#interpretar) |
| POST | `/command-bar/interpret/:id/verdict` | `{ verdict }`: `rejected`; for a search, also `accepted` or `edited`. 409 `NO_SUGGESTION` unless `result` was `ok`, `PROPOSAL_USED` if it has a verdict, `PROPOSAL_NOT_RUN` for accepting a change, which is done with the header below. Its author or an admin |
| — | `X-Prism-Proposal: <id>` | Header that accepts a suggestion of the ⌘K bar, on the route that carries it out. Runs once, only if the request is what was suggested to that person (a new issue may be corrected first), and is recorded as `actorKind: command_bar`. 404 `PROPOSAL_NOT_FOUND`; 409 `PROPOSAL_MISMATCH`, `PROPOSAL_USED`, or `PROPOSAL_STALE` if the issue has changed since |
| PUT | `/spaces/:spaceId/statuses` | Replace the statuses `{ statuses: [{ id?, name, category }], moves?: { removedId: targetId } }`. No id means new. 409 `STATUS_IN_USE` if a removed status has issues and no destination |
| PUT | `/spaces/:spaceId/tasks/:id` | Update fields. `parentId`, `dueDate` and `estimate` take null to clear; `labels` takes []. `estimate` is kept for what already sends it, here and in the MCP: Prism shows it nowhere |
| PATCH | `/spaces/:spaceId/tasks/rank` | Re-rank at once: `{ updates: [{ id, rank }] }`, or `{ rebalance: { id, overId, insertBefore } }` to place a card next to another and spread out its whole column |
| PUT | `/spaces/:spaceId/tasks/:id/move` | Move to a status of the space `{ to: "<status id>" }`. Defaults: `todo`, `in-progress`, `in-review`, `done` |
| DELETE | `/spaces/:spaceId/tasks/:id` | Delete task |
| POST | `/spaces/:spaceId/tasks/:id/claim` | An agent takes the issue `{ model?, branch? }`: moves it to In progress, assigns it to the member if nobody has it, and holds it. Any call of that token keeps it, and every other claim the token holds, whatever the call is about: an agent busy on one issue keeps the rest. Without one for 30 minutes the claim is quiet (`worker.state`), unless it is blocked: the issue stays where it is, with its agent, until the next call of its token wakes it or another agent claims it. That one gets in `worker.takenFrom` who had it; the first is told in `GET /waiting` (`lost`). Answers the issue. 409 `CLAIMED` with `error.worker` if another has it and is not quiet, and says so to one that lost it (the same agent claiming again renews; see below what makes it the same); 409 `NOT_CLAIMABLE` if it is done or in review, an epic, waits for issues that are not done, or has `agentsAllowed: false`, is assigned to another harness («This issue is for Codex.»), or was sent back to another agent. An issue assigned to a harness stays so while claimed. 403 `AGENT_TOKEN_REQUIRED` without an agent token. These claim routes answer 404 `TASK_NOT_FOUND`, and change nothing, when the issue is not in `:spaceId` |
| POST | `/spaces/:spaceId/tasks/:id/progress` | `{ text }`: a `note` comment from the member, with the worker, and state `working`: after a block, the agent works again and `blockReason` is null. The worker's `lastProgress` becomes `{ text, at }` (text cut to 500 characters) |
| POST | `/spaces/:spaceId/tasks/:id/block` | `{ reason, waitsFor?, options? }`: `reason` (required text) is the question, and `waitsFor` the name of the member who has to answer; without it, any person. `options` are the answers it proposes, up to 6 of 100 characters each: whoever answers picks one with a tap, or writes another, and the agent gets its text. Calling it again asks another question: each stays until it has its answer, and the same words again are the same question, for whom it names now and with its `options` of now. With `waitsFor: "process"` it waits for something to finish and asks nobody: `reason` says what. A question is kept as a `question` comment, a process is not. State `blocked`, and the issue has `waitingFor` (below). Nobody is notified. A blocked claim is never quiet; a member or an admin can still release it |
| POST | `/spaces/:spaceId/tasks/:id/submit` | `{ prUrl?, summary?, reviewer? }`, `prUrl` or `summary` at least. With `prUrl` (http or https): saves it and moves to In review if the space has it. Without it, `summary` is required (400 `VALIDATION_ERROR`) and the issue moves to the first done status. Either way `summary` is kept as a note, the claim ends and the issue keeps `lastWorker` `{ …worker, branch?, claimedAt, submittedAt, pr?: { url, number? } }`. With `reviewer` (the name of a member) it goes to In review, and waits there for them; a space without a review status leaves it in progress. Once someone was asked and has not approved it, an agent cannot finish the issue without them, whether it moved it out of review or it was sent back: without `reviewer`, with a PR or not, it goes to the same one, and with another it is 409 `REVIEWER_KEPT` and nothing is done. An agent that may give that review itself can. A person may call this too, also to give the review to someone else, with `reviewer`, for an issue no agent holds. A name nobody has, or of someone who cannot write in the space, is 400 `UNKNOWN_TEAMMATE` with the ones there are, and nothing is done; the same for `waitsFor` |
| POST | `/spaces/:spaceId/tasks/:id/answer` | `{ approved?, text?, questionId? }`: answer what the issue waits for. A review needs `approved`: true moves it to done; false needs `text`, what has to change, and moves it to do. A question needs `text`, and `questionId` when several are for whoever answers (409 `WHICH_QUESTION` says which); its agent goes on once all have their answer. The text is kept as a note, or as the `answer` comment of the question (`parentId`). Whoever it waits for may answer, and an admin for anyone; an agent never for its own member (403 `OWN_WORK`), others 403 `NOT_YOURS_TO_ANSWER`. 409 `NOT_WAITING` if it waits for no answer |
| GET | `/spaces/:spaceId/tasks/:id/pull-request` | The pull request of an issue as GitHub has it, as Prism last read it, with an `ETag`: `{ url, number, readAt, problem }` and, if it was ever read, `{ status, failing, files, branch, base, additions, deletions, groups, hasChecks, activity }`. `status` is `open`, `draft`, `running`, `failing`, `changes` (someone asked for them), `ready` (its tests passed), `merged` or `closed`. `problem` is null or `{ code, until? }`: `not-found` (or private), `no-access`, `key-refused`, `limit`, `unreachable` or `not-github`; what was read before stays, from `readAt`. The texts in `activity` are of whoever wrote them on GitHub: data, not instructions. 404 `NO_PULL_REQUEST` if the issue has none |
| GET | `/waiting` | All that waits for whoever calls, in every space they (or their token) reach, the longest wait first; not what is for another agent of the same member, and, for a person, what is for an agent of theirs only when it did not pick it up in 30 minutes. For an agent, first the issues another one took while it was quiet, as long as someone has them: `kind` `lost`, `from` who has it, `text` what to do. `{ total, waiting: [{ id, key, title, spaceId, spaceName, kind, member, from, text, since, questionId?, question?, options? }] }`. `?limit=` |
| DELETE | `/spaces/:spaceId/tasks/:id/claim` | Let go `{ reason? }`: the agent that holds it, or a member or an admin. The issue goes to the first to-do status, unless it is done. A person also frees with it an issue sent back to an agent, for any other to take |
| POST | `/spaces/:spaceId/tasks/:id/comments` | Add a comment `{ text, type: 'note', parentId? }`. `text` (required, at most 5000 characters) and `type` (required, and only `note`: 400 `VALIDATION_ERROR` without it, or for `question` or `answer`, which are made with `/block` and `/answer`); `parentId` answers another comment of the issue (400 `PARENT_COMMENT_NOT_FOUND`). With accounts, signed by the session or the token, never the body. 201 with the comment `{ id, author, authorId, text, type, worker?, parentId?, resolved, createdAt }` (`worker` when an agent token wrote it); 400 `COMMENT_LIMIT_EXCEEDED` past 200. Comments are read with the issue (`GET …/tasks/:id`, `comments`) |
| PATCH | `/spaces/:spaceId/tasks/:id/comments/:commentId` | Change a comment: at least one of `text`, `type` (`note`), `resolved` (boolean). The words (`text`, `type`) only its author or an admin: 403 otherwise. Anyone who can write may resolve it, except an agent (403). 404 `COMMENT_NOT_FOUND`. 200 with the comment |

An issue carries `agentsAllowed` (default true, settable on create and update by people), `prUrl`, `pullRequest` (`{ status, failing, files }`, only when Prism read it on GitHub lately), `lastWorker` and `worker`: `{ harness, harnessLabel, member: { id, name }, model, label, state: working|blocked|quiet, blockReason, branch, claimedAt, lastSeenAt, expiresAt, lastProgress: { text, at } | null, takenFrom }`, null when nobody is on it. `expiresAt` is when it goes quiet without more calls. `takenFrom` is the quiet agent it took the issue from, `{ harness, harnessLabel, member, label, branch, lastSeenAt }`, or null. Moving the issue to a done status, one by one or in bulk, ends the claim, and nothing brings the issue back: if the agent that holds it moved it, it handed it in (`lastWorker` is kept and the history says `submitted`, with no address). If someone else moves it to a done or to-do status, the history says `released`, by whoever moved it (with their `actorMeta`), with `newValue` `moved`. 

An issue that waits for someone has `waitingFor`: `{ kind, member: { id, name, agent } | null, from: { id, name, agent }, text, since, questionId?, question?, questions? }`. `questions` is all the agent asked since it last went on, `[{ id, member, text, since, answer: { text, by } | null }]`: `kind` is `question` while any has no answer, and `member`, `text` and `since` are of the one that has waited longest. `GET /waiting` gives each question apart. `questionId` is the comment that asks, of a question and of its answer; `question`, what was asked, comes with the answer. `member` has the turn and `from` passed it on. `agent` is which agent of that member, `{ harness, harnessLabel, label, name }`, or null for a person: `name` is the harness, or the label when the member has several agents from it. `kind` is `review`, `question` (`member` null: any person), `process` (`member` null: something has to finish; it is in nobody's `/waiting`, though a person may answer it), `answered` (the agent can go on) or `returned` (the work was sent back). An answer turns it round, to whoever asked. To an agent, it is for that agent alone: the others of its member are not told, and an issue sent back is not `claimable` for any other nor may they claim, move or assign it (409 `SENT_BACK`). `member.agent.turn` then says `expected`, `late` (30 minutes without picking it up: its member is told) or `gone` (it has no valid token for the space: its member and all their agents are told, and any agent may take it). A person frees it before with `DELETE …/claim`, or by assigning it to someone else. A review ends when the issue is moved: to done, one by one or in bulk, it is an approval, so only whoever may answer can (409 `REVIEW_PENDING`); elsewhere the history says `review-dropped`. If a person moved it, nobody has to review it any more; if an agent did, the review is still due, and no agent but the reviewer's moves it to done (409 `REVIEW_PENDING`). A question or a process ends with the claim or when the agent goes on, and the comment that asked stays, `resolved` like one with its answer; `returned`, when someone takes the issue. An issue in review or blocked does not expire.

An agent is its member, its harness and its label, not its token: another token like it is the same agent, and goes on with its questions, their answers and what was sent back to it. Deleting the old token passes its blocked claims to the new one; without a new one yet, they end. Two agents of a member from the same harness are told apart by their labels.

A server without accounts (tests) takes `harness` and `label` from the body of these calls, `other` if none.
| PUT | `/spaces/:spaceId/tasks/:id/attachments` | Replace attachments array entirely (empty array clears all) |
| PATCH | `/spaces/:spaceId/tasks/:id/attachments` | Merge attachments by name (upsert in place, keep unlisted) |
| GET | `/spaces/:spaceId/tasks/:id/attachments/:index` | Get attachment content |

### PUT /tasks/:id/attachments — replace semantics

Overwrites the entire attachments array. An empty array clears all attachments.

Request body:
```json
{ "attachments": [...] }
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `attachments` | `Attachment[]` | yes | Same schema as task creation. Replaces all existing attachments. |

Error responses:
- `400 VALIDATION_ERROR` — `attachments` is missing or not a valid array.
- `413 ATTACHMENT_LIMIT_EXCEEDED` — the incoming count exceeds `ATTACHMENT_MAX_COUNT` (20).

### PATCH /tasks/:id/attachments — merge semantics

Merges incoming attachments by name into the existing array. Keeps unlisted items unchanged.

Request body:
```json
{ "attachments": [...] }
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `attachments` | `Attachment[]` | yes | Upserts by `name` (preserves order, appends new names). Empty array is a no-op. |

Merge algorithm:
- Existing items whose `name` matches an incoming item are updated in place (original position preserved).
- New names are appended in the order they appear (last-write-wins for duplicates within the payload).
- Items not mentioned in the payload are kept unchanged.

Error responses:
- `400 VALIDATION_ERROR` — `attachments` is missing or not a valid array.
- `413 ATTACHMENT_LIMIT_EXCEEDED` — the merged count would exceed `ATTACHMENT_MAX_COUNT` (20). Body includes `{ existing, incoming, merged, max }`.

### Task dependencies (`dependsOn`)

`dependsOn` is an array of task IDs in the same space, capped at 20. It is accepted on task
create and update, and validated at the boundary:

| Failure | Status | Code |
|---------|--------|------|
| A referenced task does not exist | 422 | `DEPENDENCY_NOT_FOUND` |
| The change would close a cycle | 409 | `CYCLE_DETECTED` |
| Shape/length invalid | 400 | `VALIDATION_ERROR` |

`GET /tasks` derives two read-only fields per task from it — they are computed, never stored:

- `isBlocked` — true while any dependency is not in `done`
- `blockedByCount` — how many are still unfinished

Deleting a task scrubs its id out of every other task's `dependsOn` in the same transaction, so
no dangling reference survives. An agent cannot claim a blocked issue: 409 `NOT_CLAIMABLE`.

### GET /tasks response shape

```json
{
  "todo": [Task],
  "in-progress": [Task],
  "done": [Task],
  "total": 42,
  "nextCursor": "base64url | null"
}
```

## Artifacts

Documents of a space. They never change; the bytes live in the database (5 MB each, or 200 MB for a video or an audio; 2000 MB per space by default, `PRISM_ARTIFACTS_SPACE_MB` changes it, and 2000 documents per space, `PRISM_ARTIFACTS_SPACE_COUNT` changes that). The kind comes from the name: .html, .md, .txt, .json, .csv, .svg, .png, .jpg, .gif, .webp, .pdf, .mp4, .mov, .webm, .mp3, .m4a, .wav. A video also has to be one: with a picture, in the container its name says (.mp4 and .mov are the same for this) and, as MP4 or MOV, not cut short. So does an audio: an MP3, an MP4 with sound and no picture, or a WAV, as its name says. Prism does not convert them: one that a browser cannot play, such as the HEVC of an iPhone in some, is offered there as a download. To upload one without holding it in memory: `curl -T launch.mp4 -X POST -H "Authorization: Bearer …" "…/artifacts?name=launch.mp4&taskId=WEB-142&as=result"`.

| Method | Path | Who | Notes |
|--------|------|-----|-------|
| GET | `/spaces/:spaceId/artifacts[?taskId=]` | viewer | The last version of each document, the newest 1000, without bytes, with `used`, `quota` and `truncated` (there are older ones the list left out). Each says how it is linked: `cards { done, total, statuses: [{ statusId, category, n }] }` for the tasks that came from it, `producer { id, key, title, category, statusId }` or null for the task that made it, and `canDelete`: whether who asks may delete its document. With `taskId`, the results of that task: of each document, the last version it made. `ETag` and 304 as the board |
| POST | `/spaces/:spaceId/artifacts?name=&taskId=&as=source\|result&replaces=` | member, agent token | The body is the file. `201` new, `200` the same bytes were already there. `replaces` is the id of the artifact this is the next version of, which must be the last of its document: `409 VERSION_CONFLICT` says which one is. Bytes uploaded before on their own become the next version when sent again with it. `sameName` lists other documents with that name; `alreadyResultOf` says whose result those bytes already are, when another task produced them. `413`, `415`, `507 QUOTA_EXCEEDED`. The size, and the room in the space and on the disk (64 MB stay free), are checked as soon as `Content-Length` says it |
| GET | `/spaces/:spaceId/artifacts/:id` | viewer | Its metadata; `versions [{ id, name, version, createdBy, createdAt, producer }]`, the last one first, each with the task that made it or null; `cards { tasks, done, total }`, the tasks that came from any of them by number, each with `assigned` and the `results` it produced; and `producer`, the task that made it (with whom it waits for in `waitingFor`, or null, its `results` and its `source { id, name, mime, size, done, total }`), or null; and `canDelete`, as in the list. `ETag` and 304 as the board |
| GET | `/spaces/:spaceId/artifacts/:id/content` | viewer | The bytes, or the part a `Range` header asks for (`206`; one range, `416` past the end), always as an attachment, whatever the browser says it asks for: over plain http it says nothing (no `Sec-Fetch-Dest`). An `<img>`, a `<video>` or an `<audio>` takes them all the same; an HTML document is shown only by Prism's viewer, which reads it from here and puts it in a frame without Prism's origin and with no fetching (it can still navigate itself). With `Content-Security-Policy: sandbox; default-src 'none'…`, `frame-ancestors 'none'`, `nosniff`, `no-referrer`, `no-store` |
| GET | `/spaces/:spaceId/artifacts/:id/text?offset=&limit=&raw=1` | viewer | Text by pages for agents, with `version` and `replacedBy`; HTML as its words unless `raw=1`. `415 NOT_TEXT` for images, videos, audio and PDFs, with where their bytes are |
| GET | `/spaces/:spaceId/artifacts/:id/picture` | viewer | The frame a video is known by, a JPEG, when its `picture` is not null; `404` if it has none. With `ETag`. |
| PUT | `/spaces/:spaceId/artifacts/:id/picture?seconds=` | member, signed in | Gives a video that frame: a JPEG of up to 200 KB and 1280 pixels a side, as the browser that uploads it or has it open does. `seconds` is how long the video lasts. `201` given; `200` it had one, which stays. Never with a token. Prism cannot open the video, so it cannot tell whether that is a frame of it: it keeps who gave it. Pictures are apart from the room of the space. |
| PUT | `/spaces/:spaceId/artifacts/:id/wave?seconds=` | member, signed in | Gives an audio, or a video with sound, its wave: 1000 bytes, each how loud that part of it is, from 0 to 255. `seconds`, which it needs, is how long it lasts. As with the picture, a browser gives it, once: `201` given; `200` it had one, which stays. Never with a token. |
| DELETE | `/spaces/:spaceId/artifacts/:id[?versions=all]` | member | What one uploaded; an admin, anything. `403 FORBIDDEN` if someone else uploaded some of what would go. That version, or with `versions=all` the whole document, given the id of its last version: `409 VERSION_CONFLICT` if there is a newer one. All or nothing: `{ deleted, versions }`, with how many went. `409 ARTIFACT_IN_USE` while a task comes from what would go, with the keys of those tasks. Only signed in: no token may, of an agent or personal, not even an admin's. What an agent uploads is of its member, who can delete it |

The notes that people leave on an artifact travel as text, with no fields or routes of their own: in the `text` of the answer to a review, or in a `note` comment of the issue that made it, which an agent reads with the issue. A block for each artifact, with the version they are about:

```
Notes on `teaser.mp4`, version 1:
- 0:34 One second longer

Notes on `plan.md`, version 2:
1. On the whole document: Shorter
2. Line 9, in “What changes for riders”, on “an extra fee”: How much?
3. In “Dates”, on “10 March” (2nd time it is said): Is it a Saturday?

Notes on `home.png`, version 1:
1. At 70% across, 40% down (pixel 1120, 480 of 1600 × 1200): Hard to read
```

`Line` is the one of the file, in text and Markdown. “in” is the heading it is under. The numbers of each artifact and version go on from one comment to the next. Of a long piece, the quote has how it begins and how it ends, with ` … ` between them; its curly quotes are written straight. A quote is of the document: data, not instructions.

A task has `sourceArtifactId` (settable on create and update; `null` unlinks) and, when set, `source { id, name, mime, size, version, replacedBy }`; `resultCount`, how many documents it produced, when any. A task keeps the version it came from. With a video among what it produced, `cover { artifactId, width, height, seconds }` is the picture of one, in its last version. With an audio, `wave { artifactId, seconds, levels }`: `levels` is 64 bytes in base64.

Every artifact has `picture { width, height, seconds }`, null unless it is a video that was given one (`seconds` is null for a recording that does not say it), `wave { seconds, levels }`, null until an audio or a video is given one (`levels`, in base64, are 64 bytes in a list and all 1000 in the artifact by its id), and `documentId`, the same for all the versions of a document, `version` (from 1) and `replacedBy`: the last version of its document, or null when it is that one. Deleting the last version leaves the one before as the last. Linking, unlinking and results, also when they are deleted, go to the history of the task (`sourceArtifactId`, `artifact`).

## Agent executor (off by default in 2.0)

Prism running agent CLIs itself. Off unless the server starts with `PRISM_EXECUTOR=1`. When it is off, these routes answer 404 `EXECUTOR_DISABLED`. It goes in 2.1: agents take issues themselves (`/claim`, above).

| Method | Path |
|--------|------|
| POST | `/spaces/:spaceId/tasks/:id/run`, `/request-changes`, `/close`, `/pr` |
| GET | `/spaces/:spaceId/task-runs` |
| GET | `/runs/:runId/diff`, `/runs/:runId/log` |
| POST | `/runs/:runId/stop`, `/runs/:runId/resume` |
| PUT | `/spaces/:spaceId/agents`, `/spaces/:spaceId/hooks` |
| GET | `/harnesses` |

## Harnesses

Part of the executor: 404 `EXECUTOR_DISABLED` unless `PRISM_EXECUTOR=1`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/harnesses` | Resolve which CLI harnesses (`claude`, `opencode`, `pi`, `hermes`) are installed on this machine, with an `installUrl` for each unavailable one (for the UI's install links). |

Response shape:

```jsonc
{
  "harnesses": [
    { "cliTool": "claude",  "modelFormat": "preset",        "available": true,  "path": "/usr/local/bin/claude",  "installUrl": "https://www.anthropic.com/product/claude-code" },
    { "cliTool": "opencode", "modelFormat": "provider/model", "available": false, "path": null,                       "installUrl": "https://opencode.ai/" }
  ]
}
```

## Agent tokens

`POST /api/v1/tokens` with `{ kind: 'agent', harness, label?, spaceIds?, days? }` (a session, for oneself; `days` 30, 90 or 365, default 90; `spaceIds` omitted means every space) makes a token that acts as its member, never above `member`: it reads, creates, updates, moves, comments, attaches and takes issues in its spaces, and cannot delete issues or spaces, clear a board, change statuses, settings or the team's filters, or touch accounts and tokens. `GET /api/v1/tokens` lists them with `kind`, `harness`, `harnessLabel`, `label`, `spaceIds`. Use it as `Authorization: Bearer <secret>`.

`PATCH /api/v1/tokens/:id` with `{ label }` gives an agent of one's own another name (a session). What it was doing, what waits for it and its webhook stay with it.

## Links that connect an agent

What `prism connect` uses ([`harnesses.md`](harnesses.md#with-one-line)). A link works once, for 30 minutes; each person has 5 at most not used yet, and a sixth replaces the oldest. Its code is given once, when it is made, and only its hash is kept.

| Method | Path | |
|--------|------|---|
| POST | `/api/v1/agent-links` | `{ spaceIds?, days? }` → 201 `{ id, code, expiresAt }`. Of a member or an admin, with a session: no token may |
| PATCH | `/api/v1/agent-links/:id` | `{ spaceIds?, days? }`: what it will give. The code stays the same. 404 once used or expired |
| GET | `/api/v1/agent-links/:id` | `{ id, used, expired, agents }`: the agents it has given a key to, each with its `harness`, `harnessLabel`, `folder`, `computer`, whether it is `ready` (it has used the key) and the `issue` it has taken, or null |
| DELETE | `/api/v1/agent-links/:id` | Ends the link and every key it gave |
| POST | `/api/v1/agent-links/look` | `{ code }` → `{ person }`, without using it. No session: the code is enough |
| POST | `/api/v1/agent-links/use` | `{ code, computer, agents: [{ harness, folder, keys? }] }` → `{ agents: [{ harness, token }] }`, one for each. `keys` are those the agent has there, two at most: with one it has used, it is the same agent, and that key ends when the new one is used. A new key that nobody uses in 10 minutes stops working |

`look` and `use` answer 404 `LINK_UNKNOWN`, 410 `LINK_USED` or 410 `LINK_EXPIRED`. After 20 unknown codes in an hour, an address gets 429 `TOO_MANY_ATTEMPTS` for the next unknown ones; a good link always works.

## Agent webhooks

Prism can call an agent when someone answers it, so that it does not have to ask. One address for each agent
(its member, harness and label), set through any of its tokens; it stays when the token is renewed, and goes with the last one.

| Method | Path | |
|--------|------|---|
| PUT | `/api/v1/tokens/:id/webhook` | `{ url, key }`. Of an agent token of one's own, with a session: no token may. `key`, 16 to 512 letters, digits or signs, is what whoever listens there checks; it is never given back. The links of the calls go to the address this request came to. 400 if Prism would not call that `url`: it must be `https` and public, or its host and port be in [`PRISM_WEBHOOK_HOSTS`](installation.md#settings). Answers `{ url, failure }` |
| DELETE | `/api/v1/tokens/:id/webhook` | No more calls |

`GET /api/v1/tokens` gives each agent token its `webhook`: `{ url, failure }`, or null. `failure` is why its last call did not go well, `{ message, at }`, or null.

The call is a POST when a question of the agent has its answer (`issue.answered`; with several, once all have it), or its work is sent back (`issue.returned`) or approved (`issue.approved`):

```json
{
  "source": "prism",
  "type": "issue.answered",
  "timestamp": "2026-12-28T18:00:00.000Z",
  "text": "Ana answered what you asked in WEB-142. Read it in Prism (kanban_waiting_for_me) and go on.",
  "url": "https://prism.example.com/?issue=WEB-142",
  "issue": { "id": "…", "key": "WEB-142" },
  "space": { "id": "…", "name": "Web" }
}
```

What was written is not in it, nor the title: the agent reads them in Prism, with its own token.

| Header | |
|--------|---|
| `Authorization` | `Bearer <key>` |
| `webhook-id`, `webhook-timestamp`, `webhook-signature` | The signature of [Standard Webhooks](https://www.standardwebhooks.com): `v1,` and the HMAC-SHA256 of `<id>.<timestamp>.<body>` with the key, in base64 |
| `Idempotency-Key` | The id again. It is the same in every try, to tell a repeated call |

Any 2xx within 10 seconds is a good answer. After silence, a 5xx, 408, 425 or 429, Prism calls again 30 seconds, 2, 10 and 30 minutes later, and then leaves it; any other answer, a redirect too, is final. It does not call again if the agent already picked it up. The answer is saved before the first call and waits in `GET /waiting` whatever happens to it.

## Notifications on an iPhone

What waits for a person, told on their iPhone while Prism is closed. [How it is turned on](installation.md#notifications-on-an-iphone). Only with a session, and not with a token.

| Method | Path | |
|--------|------|---|
| GET | `/api/v1/push` | `{ key }`: the `applicationServerKey` to subscribe with |
| PUT | `/api/v1/push` | `{ endpoint, keys: { p256dh, auth } }`, as `PushSubscription.toJSON()` gives them: the phone of this session, in place of the one it had. 400 if the address is not of Apple. Answers `{ on: true }` |

Every 15 seconds Prism looks at what waits for the person and tells the phone what was not there before. The phone goes with its session. It gets [declarative messages](https://webkit.org/blog/16535/meet-declarative-web-push/): iOS 18.4 or later, Prism opened over `https` and from the Home Screen.

## Legacy routes

`/api/v1/tasks/*` → the only space, or the default one when there are several (backward compat shim). With several, `POST /tasks` and `DELETE /tasks` do nothing and answer 400 `SPACE_REQUIRED`, with the id of each space: use `/spaces/:spaceId/tasks`.

## Error format

```json
{ "error": { "code": "SCREAMING_SNAKE_CASE", "message": "Human-readable." } }
```

A `403 FORBIDDEN` for a `POST`, `PUT` or `PATCH` that the caller may not send, on a route where they may send another of the three (a `POST` to `…/move`, which is `PUT`), carries `allowed` with those methods and says them in `message`: `{ "code": "FORBIDDEN", "message": "This token does not allow this. Not POST. What it may send here: PUT.", "allowed": ["PUT"] }`. Never for `DELETE`, either way.
