/**
 * Shared TypeScript types matching the Prism REST API contracts exactly.
 * ADR-002: migrate frontend to React + TypeScript.
 */

/** The id of a status, which is a column of the board. Each space has its own. */
export type Column = string;

/** What a status means, whatever it is called. */
export type StatusCategory = 'todo' | 'in-progress' | 'done';

export interface Status {
  id: string;
  name: string;
  category: StatusCategory;
}

export type Priority = 'urgent' | 'high' | 'medium' | 'low';

export type ModelCliTool = 'claude' | 'opencode' | 'pi' | 'hermes';

/** A space (project board). */
export interface Space {
  id: string;
  name: string;
  /** Prefix of its issues' keys, such as WEB in WEB-142. */
  key?: string;
  /** Its statuses, in the order of the board. */
  statuses?: Status[];
  /** Where an agent's finished work lands. */
  finishStatusId?: string;
  workingDirectory?: string;
  /** true when the space is pinned in SpaceTabs (always visible, never in overflow). */
  pinned?: boolean;
  /** zero-based position within the pinned zone. Absent for non-pinned spaces. */
  pinnedRank?: number;
  /** What follows the agent when it finishes a task. */
  hooks?: SpaceHooks;
  createdAt: string;
  updatedAt: string;
}

export interface SpaceHooks {
  /** Must pass in the worktree before the task is done. */
  checkCommand: string | null;
  autoPr: boolean;
  /** The status an agent's finished work moves to, when the space chose one. */
  finishStatus?: string;
  /** Which agents are on in this space. They start off. */
  agents?: SpaceAgents;
}

export type SpaceAgents = Partial<Record<ModelCliTool, { enabled: boolean; model?: string }>>;

/** Attachment metadata (content stripped in list responses, except for type='link'). */
export interface Attachment {
  name: string;
  type: 'text' | 'file' | 'link';
  /** Only present when type === 'link' (URL preserved for hostname extraction). */
  content?: string;
}

/** Full attachment content (only returned by the single-attachment endpoint). */
export interface AttachmentContent {
  name: string;
  type: 'text' | 'file' | 'link';
  content: string;
  /** Only present when type === 'file' */
  source?: string;
}

/**
 * Semantic task type.
 */
export type TaskType = 'feature' | 'bug' | 'tech-debt' | 'chore' | 'epic';

/**
 * A comment on a task: a note, what an agent asks when it blocks the issue, or its answer.
 * ADR-1 (task-comments): embedded in task.comments[].
 */
export interface Comment {
  id: string;
  author: string;
  text: string;
  type: 'note' | 'question' | 'answer';
  /** Of an answer, the question. */
  parentId?: string;
  /** Of a question, that nobody waits for its answer any more. */
  resolved: boolean;
  createdAt: string;
  updatedAt?: string;
  /** Set on what an agent wrote. */
  worker?: WorkerIdentity;
}

/** The harnesses an agent can work from: ids of GET /worker-harnesses. */
export type WorkerHarnessId = 'claude-code' | 'codex' | 'opencode' | 'pi' | 'hermes' | 'codync' | 'cursor' | 'gemini' | 'other';

/** Who works, or worked, on an issue: an agent of a harness, in the name of a member. */
export interface WorkerIdentity {
  harness: WorkerHarnessId;
  /** What the board calls it: «Codex», «Otro». */
  harnessLabel: string;
  member: { id: string; name: string };
  model: string | null;
  /** What the member called that agent, such as «Codex del portátil». */
  label: string | null;
}

/** Who has an issue now. Null when nobody does. */
export interface Worker extends WorkerIdentity {
  /**
   * blocked: it waits, for an answer or for a process (IssueWait). quiet: it gave no sign for 30
   * minutes; it still has the issue, but another agent may take it.
   */
  state: 'working' | 'blocked' | 'quiet';
  blockReason: string | null;
  branch: string | null;
  claimedAt: string;
  lastSeenAt: string;
  /** When it goes quiet if it gives no more signs. */
  expiresAt: string;
  /** The latest progress note of this claim, cut to 500 characters. Null until it reports one. */
  lastProgress: { text: string; at: string } | null;
}

/** The agent on one side of a wait. */
export interface WaitAgent {
  harness: WorkerHarnessId;
  harnessLabel: string;
  label: string | null;
  /** What to call it: its harness, or its own name when its member has several from there. */
  name: string;
  /** Of the one that has the turn: whether it is still to take it, did not in time, or has no key left to do it. */
  turn?: 'expected' | 'late' | 'gone';
}

/** One side of a wait: a member, in person or through an agent. Null agent, too, when it is from before Prism kept it. */
export interface WaitSide {
  id: string;
  name: string;
  agent: WaitAgent | null;
}

/** Something an agent asked, besides what else it may have asked before it goes on. */
export interface AskedQuestion {
  /** The comment that asks. */
  id: string;
  /** Null for any person. */
  member: WaitSide | null;
  text: string;
  since: string;
  /** The answers the agent proposes. */
  options?: string[];
  answer: { text: string; by: string } | null;
}

/**
 * Whom an issue waits for, and who passed it on: to review it, to answer a question, to go on now
 * that it has the answer, or to fix what was sent back. A process is for no one: something has to
 * finish.
 */
export interface IssueWait {
  kind: 'review' | 'question' | 'process' | 'answered' | 'returned';
  /** Null for a question to any person, and for a process. */
  member: WaitSide | null;
  from: WaitSide;
  /** What came out of the work, the question, what has to finish, the answer or what has to change. */
  text: string | null;
  since: string;
  /** The comment that asks, of a question and of its answer. */
  questionId?: string;
  /** Of one question: the answers its agent proposes. */
  options?: string[];
  /** What was asked, with its answer. */
  question?: string;
  /** All the agent asked since it last went on. The wait is a question while any has no answer, and shows the first. */
  questions?: AskedQuestion[];
}

/** An issue that waits for whoever is signed in, in any space. */
export interface WaitingIssue extends IssueWait {
  id: string;
  key: string;
  title: string;
  spaceId: string;
  spaceName: string;
}

/** Who delivered an issue, kept when the claim ends with a PR. */
export interface LastWorker extends WorkerIdentity {
  branch?: string;
  claimedAt: string;
  submittedAt: string;
  /** None when the work had no pull request. */
  pr?: { url: string; number?: number };
}

/** How a pull request is going, as its card says it. */
export interface PullRequestState {
  /** open: it has no tests, or Prism could not read it all. */
  status: 'open' | 'draft' | 'running' | 'failing' | 'changes' | 'ready' | 'merged' | 'closed';
  /** How many of its tests failed. */
  failing: number;
  /** How many files it changes. */
  files: number;
}

export interface PullRequestCheck {
  name: string;
  outcome: 'running' | 'passed' | 'failed' | 'cancelled';
  startedAt: string | null;
  completedAt: string | null;
}

/** Something that happened to a pull request. Its texts are of whoever wrote them on GitHub. */
export interface PullRequestEvent {
  kind: 'opened' | 'commit' | 'checks' | 'comment' | 'approved' | 'changes' | 'reviewed' | 'dismissed' | 'merged' | 'closed' | 'reopened';
  at: string | null;
  who?: string | null;
  text?: string;
  /** Of `opened`: how many commits it had by then. */
  commits?: number;
  /** Of `checks`: the first ones, of how many. */
  checks?: PullRequestCheck[];
  total?: number;
}

/** What a pull request changes of one kind of file. */
export interface PullRequestChanges {
  name: 'code' | 'tests' | 'docs';
  files: number;
  additions: number;
  deletions: number;
}

/** Why Prism could not read a pull request the last time. */
export interface PullRequestProblem {
  code: 'not-found' | 'no-access' | 'key-refused' | 'limit' | 'unreachable' | 'not-github';
  /** Of `limit`: when GitHub answers again. */
  until?: string;
}

/** What Prism read of a pull request. */
export interface PullRequestFacts extends PullRequestState {
  branch: string;
  base: string;
  additions: number;
  deletions: number;
  /** Null when GitHub does not list all its files. */
  groups: PullRequestChanges[] | null;
  /** Null when there may be some that Prism could not read. */
  hasChecks: boolean | null;
  /** The last first. */
  activity: PullRequestEvent[];
}

/** A pull request as the detail of its issue says it. Without its facts when Prism never could read it. */
export type PullRequestDetail = {
  url: string;
  number: number | null;
  readAt: string | null;
  problem: PullRequestProblem | null;
} & (PullRequestFacts | { status?: undefined });

/** A Kanban task. */
export interface Task {
  /** Whether agents may take it. Default true. */
  agentsAllowed?: boolean;
  worker?: Worker | null;
  lastWorker?: LastWorker | null;
  waitingFor?: IssueWait;
  /** The pull request an agent handed in. */
  prUrl?: string | null;
  /** How it is going on GitHub, when Prism read it lately. */
  pullRequest?: PullRequestState;
  /** Id of the account that created it. */
  createdBy?: string;
  id: string;
  /** Such as WEB-142. */
  key?: string;
  number?: number;
  statusId?: string;
  category?: StatusCategory;
  title: string;
  type: TaskType;
  priority?: Priority;
  labels?: string[];
  /** The epic it belongs to, or the issue it is a sub-task of. */
  parentId?: string | null;
  /** As YYYY-MM-DD. */
  dueDate?: string | null;
  /** In points. */
  estimate?: number | null;
  rank?: number;           // positional order within column (QOL-1)
  description?: string;
  assigned?: string;
  attachments?: Attachment[];
  /** Thread of comments (notes, questions, answers). Aditively returned by GET task. */
  comments?: Comment[];
  /** IDs of dependency tasks in the same space. Absent when empty. */
  dependsOn?: string[];
  /** Derived: true when at least one dep is not in 'done'. Only present when dependsOn is non-empty. */
  isBlocked?: boolean;
  /** Derived: count of non-done deps. Only present when dependsOn is non-empty. */
  blockedByCount?: number;
  // ── What the board's cards carry, since the rest of the space is not in the browser. ──
  /** Its epic, directly or through its parent. */
  epic?: { id: string; title: string } | null;
  /** The key of the issue it is a sub-task of. */
  parentKey?: string | null;
  /** How many issues directly under it are done. */
  progress?: { done: number; total: number };
  /** The description is only its beginning. Never to be saved back: see openDetailPanel. */
  descriptionTruncated?: boolean;
  /** In the detail panel: the issue it hangs from. */
  parent?: { id: string; key?: string; title: string; type: TaskType };
  /** The artifact of the space it came from, if any. */
  sourceArtifactId?: string | null;
  /** That artifact, and the last version of its document when that is another one. */
  source?: ArtifactRef & { replacedBy?: { id: string; name: string; version: number } | null };
  /** How many artifacts it produced, when any. */
  resultCount?: number;
  /** The picture of a video among them, as it is now. */
  cover?: VideoPicture & { artifactId: string };
  /** The wave of an audio among them, as it is now. */
  wave?: ArtifactWave & { artifactId: string };
  createdAt: string;
  updatedAt: string;
  /** When a person or an agent last did something to it, or commented. */
  lastActivityAt?: string;
}

/** The frame a video is known by, and how long it lasts when it says so. */
export interface VideoPicture {
  width: number;
  height: number;
  seconds: number | null;
}

/** How loud a sound, or a video that has it, is all along. */
export interface ArtifactWave {
  seconds: number;
  /** A byte for each part of it, from 0 to 255, in base64: fewer in a list or on a card than in its page. */
  levels: string;
}

/** What a task says about the artifact it came from. */
export interface ArtifactRef {
  id: string;
  name: string;
  mime: string;
  /** Its weight, when the board was told: it says how much there is to read. */
  size?: number;
  /** Which version of its document it is, from 1. */
  version?: number;
  /** Of a video, once a browser has taken it. */
  picture?: VideoPicture | null;
  /** Of a sound, or a video that has it, once a browser has heard it. */
  wave?: ArtifactWave | null;
}

/** One version of a document. */
export interface ArtifactVersion {
  id: string;
  name: string;
  version: number;
  createdBy: string;
  createdAt: string;
}

/** What an upload is: what a task comes from or made, or the next version of another artifact. */
export type ArtifactLink = { taskId: string; as: 'source' | 'result' } | { replaces: string };

/** How the viewer shows an artifact, from the end of its name. */
export type ArtifactView = 'html' | 'markdown' | 'text' | 'image' | 'video' | 'audio' | 'download';

/** A document of a space. It never changes. */
export interface Artifact extends ArtifactRef {
  spaceId: string;
  size: number;
  sha256: string;
  view: ArtifactView;
  createdBy: string;
  createdAt: string;
  /** The task that produced it, if one did. */
  resultOf: string | null;
  /** The same for every version of a document. */
  documentId: string;
  version: number;
  /** The last version of its document, when that is another one. */
  replacedBy: (ArtifactVersion & { mime: string; size: number; picture?: VideoPicture | null }) | null;
}

/** An issue as an artifact tells of it. */
export interface ArtifactIssue {
  id: string;
  /** Such as WEB-142. */
  key: string | null;
  title: string;
  category: StatusCategory;
  statusId: string;
}

/** An issue that came from an artifact, on the artifact's page. */
export interface ArtifactCard extends ArtifactIssue {
  assigned: string | null;
  /** What it produced. */
  results: Array<{ id: string; name: string }>;
}

/** How many of the issues that came from an artifact are in each status. */
export interface ArtifactStatusCount {
  statusId: string;
  category: StatusCategory;
  n: number;
}

/** An artifact of the library: what it is, and how it is linked. */
export interface ArtifactListItem extends Artifact {
  /** The issues that came from it. */
  cards: { done: number; total: number; statuses: ArtifactStatusCount[] };
  /** The issue that produced it. */
  producer: ArtifactIssue | null;
  canDelete: boolean;
}

/** An artifact on its own page. */
export interface ArtifactDetail extends Artifact {
  /** Every version of its document, the last one first, with the issue that produced each. */
  versions: Array<ArtifactVersion & { producer: ArtifactIssue | null }>;
  /** The issues that came from any of them, by number. */
  cards: { tasks: ArtifactCard[]; done: number; total: number };
  /** The issue that produced it, and the artifact that issue came from. */
  producer: (ArtifactCard & { waitingFor: IssueWait | null; source: (ArtifactRef & { size: number; done: number; total: number }) | null }) | null;
  /** Whether who is signed in may delete its document. Issues that come from it may still stop it. */
  canDelete: boolean;
}

/**
 * Where the page of an artifact was opened from, which is where its back button goes: the
 * library, a card of the board (marked on the page), or the detail of an issue (opened again).
 */
export type ArtifactOrigin =
  | { kind: 'artifacts' }
  | { kind: 'board'; taskId: string }
  | { kind: 'issue'; task: Task };

/** The page of an artifact on screen. */
export interface ArtifactPageState {
  id: string;
  origin: ArtifactOrigin;
}

export interface ArtifactUpload {
  artifact: Artifact;
  /** False when the same bytes were already there. */
  created: boolean;
  /** Other artifacts with the same name. */
  sameName: Array<{ id: string; createdAt: string }>;
  /** Asked as the result of a task, and another task's result it already is. */
  alreadyResultOf?: { id: string };
}

/** Board response — tasks grouped by status. */
export type BoardTasks = Record<Column, Task[]>;

/** An epic of the space, whether or not its card is loaded. */
export interface BoardEpic {
  id: string;
  key: string | null;
  title: string;
  statusId: string;
  category: StatusCategory;
  done: number;
  total: number;
}

/** A column of GET /spaces/:id/board: the cards loaded, and how many there really are. */
export interface BoardColumn {
  tasks: Task[];
  total: number;
  /** The rank of the card just before the first loaded, if there is one. */
  rankBefore?: number;
  /** The rank of the card just after the last loaded, if there is one. */
  rankAfter?: number;
}

export interface BoardResponse {
  columns: Record<Column, BoardColumn>;
  epics: BoardEpic[];
}

/** Board or list. */
export type ViewName = 'board' | 'list' | 'artifacts';

/** What a list or a board shows. Values of a field are any of them, and fields apply together. */
export interface IssueFilters {
  status?: string[];
  /** Names of people or agents. An empty one means unassigned. */
  assignee?: string[];
  type?: TaskType[];
  priority?: Priority[];
  /** Ids of epics. An empty one means in none. */
  epic?: string[];
  label?: string[];
  due?: 'overdue' | 'week' | 'none';
  /** Open, and nothing has happened to it for this many days. */
  idleDays?: number;
  q?: string;
  /** Working on it now, or delivered it. */
  harness?: WorkerHarnessId[];
  /** Ids of members whose agents work on it now. */
  workingFor?: string[];
  /** An agent could take it now. */
  claimable?: boolean;
  /** An agent is blocked and waits for an answer. */
  waiting?: boolean;
}

/** What the ⌘K bar's model may suggest, as the tools of the MCP server: docs/command-bar-contract.md. */
export type BarAction =
  | { tool: 'kanban_create_task'; args: { spaceId: string } & NewIssueFields }
  | { tool: 'kanban_update_task'; args: { spaceId: string; id: string; assigned?: string; labels?: string[] } }
  | { tool: 'kanban_move_task'; args: { spaceId: string; id: string; to: string } }
  | { tool: 'kanban_add_comment'; args: { spaceId: string; taskId: string; text: string; type: 'note' } }
  | { tool: 'kanban_find_issues'; args: { spaceId: string; sort?: ListSortField; dir?: ListSort['dir'] } & Pick<IssueFilters, 'status' | 'assignee' | 'type' | 'priority' | 'label' | 'due' | 'q' | 'harness'> };

export type FindAction = Extract<BarAction, { tool: 'kanban_find_issues' }>;
/** The ones that change something, so a person accepts them first. */
export type ChangeAction = Exclude<BarAction, FindAction>;

/** The fields of a new issue that the ⌘K bar fills. */
export type NewIssueFields = Pick<CreateTaskPayload, 'title' | 'type' | 'description' | 'assigned' | 'priority' | 'labels'>;

/** The issue a suggestion is about, as it was when suggested. */
export interface BarIssue {
  id: string;
  key: string | null;
  title: string;
  statusId: string;
  assigned: string | null;
  labels: string[];
}

/** What the phrase names and the space does not have, or has more than once. */
export interface BarProblem {
  kind: 'no_issue' | 'many_issues' | 'no_person' | 'no_status';
  /** As the phrase says it. Null when only the model said it. */
  said: string | null;
  /** To choose from, the first ones, and how many there are. */
  issues?: Pick<BarIssue, 'id' | 'key' | 'title'>[];
  total?: number;
}

/** What the ⌘K bar's model made of a phrase. Nothing has been done yet. */
export interface BarAnswer {
  id: string;
  result: 'ok' | 'invalid' | 'unresolved' | 'clarify' | 'none';
  /** With result ok. */
  action: BarAction | null;
  /** The one it changes: none for a new issue or a search. */
  issue: BarIssue | null;
  /** With result clarify: what is missing. */
  question?: string;
  /** With result unresolved. */
  problem?: BarProblem;
}

export type ListSortField = 'key' | 'title' | 'status' | 'priority' | 'assignee' | 'type' | 'agent' | 'signal' | 'epic' | 'estimate' | 'due' | 'updated' | 'created';

export interface ListSort {
  field: ListSortField;
  dir: 'asc' | 'desc';
}

export interface IssuesPage {
  tasks: Task[];
  total: number;
}

/** A filter someone kept, for themselves or for the team. */
export interface SavedFilter {
  id: string;
  name: string;
  shared: boolean;
  filters: IssueFilters;
  mine: boolean;
  /** Whether this person may rename or delete it. */
  canChange: boolean;
}

/** Changes to several issues at once. An empty assigned unassigns. */
export interface BulkChanges {
  statusId?: string;
  assigned?: string;
  priority?: Priority;
  addLabels?: string[];
  removeLabels?: string[];
}

/** One change in an issue's history. */
export interface HistoryEntry {
  id: number;
  actor: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
  /** Who it was, when an agent did it. */
  actorMeta?: WorkerIdentity | null;
  /** Who acted, typed from the session or token: never from the request. */
  actorKind?: 'member' | 'agent' | 'command_bar' | 'system';
  memberId?: string | null;
  harness?: string | null;
  model?: string | null;
  /** Groups the acts of one order. */
  requestId?: string | null;
  /** False on a server without accounts: nobody is known for sure. */
  trusted?: boolean;
  /** The change of an agent or the command bar that this one, by a person, corrects. */
  correctsId?: number | null;
}

/** Payload for POST /spaces/:spaceId/tasks */
export interface CreateTaskPayload {
  title: string;
  type: TaskType;
  /** Omit from body when empty — never send null. */
  assigned?: string;
  description?: string;
  priority?: Priority;
  labels?: string[];
  parentId?: string;
  dueDate?: string;
  estimate?: number;
  /** Optional dependency task IDs. Server validates existence + no cycles. */
  dependsOn?: string[];
  /** The artifact of the space it comes from. */
  sourceArtifactId?: string;
}

/**
 * Payload for PUT /spaces/:spaceId/tasks/:taskId — partial update.
 * All fields are optional; server applies only the keys present in the body.
 * ADR-1 (task-detail-edit): no new backend endpoint — existing PUT already
 * supports partial updates by checking `'key' in body`.
 */
export interface UpdateTaskPayload {
  /** What these fields said when the edit began, to find out if someone changed them since. */
  base?: Partial<Record<'title' | 'description', string>>;
  title?: string;
  type?: TaskType;
  /** Empty string deletes the field on the server. */
  description?: string;
  /** Empty string deletes the field on the server. */
  assigned?: string;
  /** Whether agents may take it. */
  agentsAllowed?: boolean;
  priority?: Priority;
  /** [] clears them. */
  labels?: string[];
  /** null removes it from its epic or parent. */
  parentId?: string | null;
  dueDate?: string | null;
  estimate?: number | null;
  /** The artifact it came from; null unlinks it. */
  sourceArtifactId?: string | null;
  /**
   * Dependency task IDs. [] clears all deps; omit to leave unchanged.
   * Server validates existence (422) and no cycles (409).
   */
  dependsOn?: string[];
}

/** Response from PUT /spaces/:spaceId/tasks/:id/move */
export interface MoveTaskResponse {
  task: Task;
  from: Column;
  to: Column;
}

/** Attachment modal state. */
export interface AttachmentModalState {
  open: boolean;
  spaceId: string;
  taskId: string;
  index: number;
  name: string;
  /** Full attachment list for the task — enables prev/next navigation. */
  attachments: Attachment[];
}

/** Space modal state. */
export interface SpaceModalState {
  open: boolean;
  mode: 'create' | 'rename';
  space?: Space;
}

/** Delete-space dialog state. */
export interface DeleteSpaceDialogState {
  open: boolean;
  spaceId: string;
}

/** Delete issue dialog state. Closed, it keeps the issue: its name stays while the dialog goes away. */
export interface DeleteTaskDialogState {
  open: boolean;
  task: Task;
}

/** Toast notification state. */
export interface ToastState {
  message: string;
  type: 'success' | 'error' | 'info';
  /** Optional action button rendered inside the toast. */
  action?: { label: string; onClick: () => void };
}

/** Markdown viewer modal state — used to show .md attachments rendered. */
export interface MarkdownModalState {
  open: boolean;
  /** Display title shown in the modal header. */
  title: string;
  /** Raw markdown string to render. */
  content: string;
  /** Optional source file path (shown in a footer banner). */
  source?: string;
}

// ---------------------------------------------------------------------------
// Global search types (ADR-1: global-search)
// ---------------------------------------------------------------------------

/** A single result row returned by GET /api/v1/tasks/search. */
export interface SearchResult {
  task:      Task;
  spaceId:   string;
  spaceName: string;
  column:    Column;
}

/** Response shape for GET /api/v1/tasks/search. */
export interface SearchResponse {
  query:   string;
  count:   number;
  results: SearchResult[];
}

/** A document found in any space: what the line of a result says of it. */
export interface ArtifactFound {
  artifact:  Pick<ArtifactListItem, 'id' | 'name' | 'createdBy' | 'createdAt' | 'producer'>;
  spaceId:   string;
  spaceName: string;
}

// -------------------------------------------------------------------------
// Working directory check
// -------------------------------------------------------------------------

/** Response from POST /api/v1/fs/validate. */
export interface ValidationResult {
  path: string;
  isValid: boolean;
  isGitRepo?: boolean;
  message?: string;
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export type Role = 'admin' | 'member' | 'viewer';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  createdAt?: string;
  lastSeenAt?: string | null;
}

export interface AuthStatus {
  needsSetup: boolean;
  user: User | null;
}

export interface Invite {
  id: string;
  email: string;
  role: Role;
  createdBy?: string;
  expiresAt: string;
}

export interface EditConflict {
  taskId: string;
  key?: string;
  field: 'title' | 'description';
  mine: string;
  theirs: string;
  /** What the field said when the edit began. */
  base: string;
  by: string | null;
  at: string | null;
}

export interface ApiToken {
  id: string;
  name: string;
  access: 'full' | 'read';
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  kind?: 'personal' | 'agent';
  /** Of an agent token. */
  harness?: WorkerHarnessId;
  harnessLabel?: string;
  label?: string | null;
  /** Null: every space. */
  spaceIds?: string[] | null;
}

/** What a connected agent may reach: spaces, null for all of them, and for how many days. */
export interface AgentReach { spaceIds: string[] | null; days: 30 | 90 | 365 }

/** An agent that got a key with the link of a person, and the issue it has taken, if any. */
export interface ConnectedAgent {
  id: string;
  harness: WorkerHarnessId;
  harnessLabel: string;
  folder: string;
  computer: string;
  /** It has used its key. If not, its command has not finished, or somebody else has the key. */
  ready: boolean;
  issue: { id: string; key: string; title: string } | null;
}

export interface AgentLinkStatus { id: string; used: boolean; expired: boolean; agents: ConnectedAgent[] }

export interface AgentTokenPayload {
  harness: WorkerHarnessId;
  label?: string;
  spaceIds?: string[];
  days?: 30 | 90 | 365;
}

export interface AccountLink {
  kind: 'invite' | 'reset';
  email: string;
  role: Role | null;
  createdBy: string;
}
