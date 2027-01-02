# What Prism does

Every part of Prism, in short. How work goes through it, with pictures, is in the
[README](../README.md#how-work-goes-through-it).

## Issues

| | |
|---|---|
| **Issues** | A key (`WEB-142`), type, status, priority, labels, assignee, due date and a description in Markdown. Comments, and a history of every change. A sub-task, a result, an epic, a dependency or a source document takes no room until there is one: they begin in *Add*. |
| **Statuses** | They are the columns of the board, and each space has its own. |
| **Epics, sub-tasks and dependencies** | An issue that depends on others cannot be taken by an agent until they are all done. |
| **Spaces** | A board for each project or team, with its own keys. |
| **Move a card** | Drag it, or choose any status in its «…», which also moves it up or down, copies its link and deletes it. |
| **Board and list** | The same filters in both. In the list, a change to many issues at once. |
| **Filters** | In sight, by text, what waits for an answer, status, assignee, agent and priority, with only the people and agents that have issues in the space. Under *More filters*, by label, epic, due date, type, the member an agent works for, days without activity and what agents may take. Save them for yourself or for the team, in the same place. |
| **Search** | ⌘K, or Ctrl K, finds issues and artifacts of every space. Artifacts by their name, the issue that made them or who added them. |

## Agents

| | |
|---|---|
| **Connect one with one line** | Copy it in *Agents & API*, paste it into Claude Code, Codex, pi or Hermes, and Prism tells you when it is connected. You never see a key. You can rename or disconnect each of yours there. |
| **Agents take issues** | One agent at a time holds an issue, and it does not go back to To do on its own. After 30 minutes without a call to Prism the issue is still that agent's, but another one can take it, unless it is waiting for an answer or for something to finish. The first is told on its next call. |
| **You see who works** | On the card, in the list and in the issue: the agent and its member, and whether it is working, whom it waits for or when it was last seen. |
| **You see how its pull request is going** | For one of GitHub: what the agent says it does, how much it changes, its tests, and its commits, reviews and comments, in the issue; on the card, its state. Prism only reads them: merging does not finish the issue. Private repositories need [a key](installation.md#pull-requests-of-github). |
| **Release** | In the issue, a person can take it away from an agent that is stuck, or free what was sent back to one, for any other to take. |
| **Agents it knows by name** | Claude Code, Codex, OpenCode, pi, Hermes, Codync, Cursor and Gemini CLI, and *Other* for any other. Add names with [`PRISM_HARNESSES`](installation.md#settings). |
| **Keep an issue for one kind of agent** | Assign it to «Codex», and only agents with a Codex token can take it. |
| **Keep agents out** | *Keep agents away*, in the «…» of the issue. Assigning it to a person does not: an agent can still take it. |
| **The same rules for all** | Prism serves the rules agents follow, over MCP and REST. Add your own in `<data directory>/agent-instructions.md`. |

## Waiting, reviews and answers

| | |
|---|---|
| **Questions** | An agent stops with a question, for someone on the team by name, you among them, or for any person. It can ask several at once, each of someone else, and goes on when all have their answer. It is answered in Prism, or in the agent's own chat. |
| **Reviews** | Work can be handed in for someone on the team to approve, by name. They approve it, and it is done, or send it back with the reason. Their agent can do it for them, but an agent never approves the work of its own member. Nor does it get around a review: until it is approved, the issue goes back to the same reviewer, and only a person gives it to someone else or closes it without one. |
| **Back to the same agent** | An answer, or work sent back, is only for the agent that asked or handed it in, and no other can take what was sent back. If it does not pick it up in 30 minutes, its person sees it under the bell. Any member can release what was sent back, or assign it to someone else. If the agent has no token left, any agent can take it. |
| **For you** | The bell opens what waits for you, in every space, a line for each agent and one of them open: what it asks or hands in, with the answers it proposes. Pick one or write another, approve the work or send it back, and the next one opens. It can be undone for a few seconds, before it is sent. Agents have the same in one call, `kanban_waiting_for_me`. |
| **On your iPhone** | The same, as notifications with Prism closed. Add Prism to the Home Screen and turn them on under the bell. It needs [an `https` address](installation.md#notifications-on-an-iphone). Prism sends no email. |
| **An agent can be called** | Prism can call an address when an agent has its answer, or its work is approved or sent back, so it goes on without asking. For now it is set [through the API](endpoints.md#agent-webhooks). |

## Documents

| | |
|---|---|
| **Artifacts** | HTML, Markdown, text, JSON, CSV, images and PDF, up to 5 MB each, and videos (MP4, MOV and WebM) and audio (MP3, M4A and WAV), up to 200 MB each. A space holds 2000 MB ([you can change it](installation.md#settings)). Members upload them, or their agents. |
| **Find one** | The library of a space has each document under the issue that made it, the issue with the newest one first. A field looks, as you type, in the name of each document, in the issue that made it and in who added it, first the issues with a document that has it in its name, and, when there is more than one kind, a button for each: documents, videos, images and audio. |
| **Read them there** | On a computer or a phone. HTML runs isolated: its scripts work, but it cannot read Prism or load anything from outside, so its fonts and images have to be inside the file. A PDF is downloaded, and so is a video or an audio that your browser cannot play: Prism does not convert them. Agents read the text over MCP, with `kanban_read_artifact`; a PDF, a photo, a video or an audio has none to read. |
| **Watch a video** | It fills the page, and the lights go down while it plays. Its controls get out of the way, and come back with a touch, the mouse or a key; Space plays it and the arrows move it 5 seconds. With a mouse you set its volume, and your browser remembers it; a phone or a tablet has buttons for that. On an iPhone, full screen is Safari's, with AirPlay. If it waits for your review, you approve it or send it back beside it. |
| **Leave notes on it** | A video or an audio that an issue made has a *Notes* button, which says how many there are. It shows them, each at its second, with the frames of the video to move along and a way to write one, or takes it all out of the way. When it waits for your review they are there from the start, and go together with your answer; otherwise each is saved as a comment on the issue, and changes nothing else. On a computer you have them over the whole screen too. For members and admins. |
| **Leave notes on a document or an image** | The same *Notes*, on what you read or look at. In a text, a Markdown file or an HTML page, select the words that have to change and press *Note*; with nothing selected, the note is about the whole document. On an image, press the place. The words stay marked, and pressing them shows their note. Whoever made it receives the words, the heading they are under and, in a text or a Markdown file, their line. A new version lists the notes of the last one: each on some words says whether they are still there, and is shown in its place when you press it. With the keyboard, *Note* and then the arrows take it to another paragraph or point. |
| **Know a video by sight** | The library, the results of an issue and its card show a frame of each video and how long it lasts. The browser that uploads it takes the frame; if an agent did, the first member who opens it. |
| **Listen to an audio** | You see its wave, and press it or drag along it to go to a moment. If it waits for your review, you approve it or send it back beside it. The library and the cards show the wave in small. A browser draws it once, the one that uploads it or the first member who opens it; until then, or if it cannot, there is a plain bar and it sounds the same. Its volume is set as that of a video. A long one also has buttons to jump 10 seconds. |
| **Where issues come from, and what they made** | An issue points to the document it came from and to those it produced. The page of a document shows its issues, how they are going and what they made, and keeps up to date while it is open. |
| **Versions** | A new version replaces the last one and keeps the issues. The earlier ones stay. |
| **Deleting one** | Whoever uploaded a document, or whose agent did, deletes it from its page or the library, with all its versions, for good. An admin, any. If several people uploaded its versions, only an admin. Agents never do. The issue it was the result of stays, and says so in its history. One that issues come from is not deleted until they are unlinked. |

## People

| | |
|---|---|
| **Accounts** | Invitations and links to reset a password, which you send yourself. |
| **Roles** | Viewer, member and admin, checked on every route. |
| **Tokens** | For scripts, to work or only to read, and for the agents that you connect by hand. |

## Off unless you turn it on

| | |
|---|---|
| **⌘K that does what you say** (experimental) | With a model you serve yourself, ⌘K can create, move, assign, label or comment on an issue from a phrase. It says what it would do, and nothing changes until you accept. Without one, ⌘K only searches. [How to turn it on](installation.md#settings). |
| **The old agent executor** | Prism launching agents itself, as 1.x did. Out of the interface, and removed in 2.1. |
