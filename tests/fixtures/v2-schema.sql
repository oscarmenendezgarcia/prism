-- The schema of a database made by origin/v2 (createStore at user_version 5), before agent
-- tokens and claims: what an upgrade starts from. Dumped from sqlite_master, without the
-- tables SQLite makes itself (sqlite_sequence, the shadow tables of tasks_fts).
PRAGMA user_version = 5;
CREATE TABLE spaces (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  working_directory TEXT,
  pipeline          TEXT,
  project_claude_md TEXT,
  agent_nicknames   TEXT,
  folio_backend     TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
, pinned INTEGER NOT NULL DEFAULT 0, pinned_rank INTEGER, stage_models TEXT, hooks TEXT, key TEXT, next_number INTEGER NOT NULL DEFAULT 1);
CREATE TABLE tasks (
  id          TEXT PRIMARY KEY,
  space_id    TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  column      TEXT NOT NULL CHECK(column IN ('todo','in-progress','done')),
  title       TEXT NOT NULL,
  type        TEXT NOT NULL,
  description TEXT,
  assigned    TEXT,
  pipeline    TEXT,
  attachments TEXT,
  comments    TEXT,
  arc         TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
, stage_models TEXT, depends_on TEXT, rank REAL DEFAULT 0, number INTEGER, status_id TEXT, priority TEXT NOT NULL DEFAULT 'medium', labels TEXT, parent_id TEXT, due_date TEXT, estimate REAL, created_by TEXT);
CREATE INDEX idx_tasks_space_column   ON tasks(space_id, column);
CREATE INDEX idx_tasks_space_assigned ON tasks(space_id, assigned);
CREATE INDEX idx_tasks_updated        ON tasks(updated_at);
CREATE TABLE pipeline_runs (
  run_id      TEXT PRIMARY KEY,
  space_id    TEXT NOT NULL,
  task_id     TEXT NOT NULL,
  status      TEXT NOT NULL,
  data        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX idx_runs_status      ON pipeline_runs(status);
CREATE INDEX idx_runs_task        ON pipeline_runs(task_id);
CREATE INDEX idx_runs_space       ON pipeline_runs(space_id);
CREATE INDEX idx_runs_updated     ON pipeline_runs(updated_at DESC);
CREATE INDEX idx_runs_task_status ON pipeline_runs(task_id, status);
CREATE VIRTUAL TABLE tasks_fts USING fts5(
  title,
  description,
  content='tasks',
  content_rowid='rowid'
);
CREATE TRIGGER tasks_fts_insert AFTER INSERT ON tasks BEGIN
  INSERT INTO tasks_fts(rowid, title, description)
    VALUES (new.rowid, new.title, COALESCE(new.description, ''));
END;
CREATE TRIGGER tasks_fts_delete AFTER DELETE ON tasks BEGIN
  INSERT INTO tasks_fts(tasks_fts, rowid, title, description)
    VALUES ('delete', old.rowid, old.title, COALESCE(old.description, ''));
END;
CREATE TRIGGER tasks_fts_update AFTER UPDATE ON tasks BEGIN
  INSERT INTO tasks_fts(tasks_fts, rowid, title, description)
    VALUES ('delete', old.rowid, old.title, COALESCE(old.description, ''));
  INSERT INTO tasks_fts(rowid, title, description)
    VALUES (new.rowid, new.title, COALESCE(new.description, ''));
END;
CREATE TABLE statuses (
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  id       TEXT NOT NULL,
  name     TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('todo','in-progress','done')),
  position INTEGER NOT NULL,
  PRIMARY KEY (space_id, id)
);
CREATE TABLE space_keys (
  key      TEXT PRIMARY KEY,
  space_id TEXT NOT NULL
);
CREATE TABLE comments (
  id             TEXT PRIMARY KEY,
  task_id        TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author         TEXT NOT NULL,
  text           TEXT NOT NULL,
  type           TEXT NOT NULL,
  parent_id      TEXT,
  resolved       INTEGER NOT NULL DEFAULT 0,
  change_request INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL,
  updated_at     TEXT
, author_id TEXT);
CREATE TABLE saved_filters (
  id         TEXT PRIMARY KEY,
  space_id   TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  owner_id   TEXT NOT NULL,
  name       TEXT NOT NULL,
  shared     INTEGER NOT NULL DEFAULT 0,
  filters    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_saved_filters_space ON saved_filters (space_id, owner_id);
CREATE TABLE task_history (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  actor      TEXT NOT NULL,
  field      TEXT NOT NULL,
  old_value  TEXT,
  new_value  TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_comments_task ON comments(task_id, created_at);
CREATE INDEX idx_history_task  ON task_history(task_id, id);
CREATE INDEX idx_tasks_status  ON tasks(space_id, status_id);
CREATE INDEX idx_tasks_parent  ON tasks(parent_id);
CREATE UNIQUE INDEX idx_tasks_number ON tasks(space_id, number);
CREATE INDEX idx_tasks_board         ON tasks(space_id, status_id, rank, created_at);
CREATE INDEX idx_tasks_parent_progress ON tasks(parent_id, space_id, column);
CREATE INDEX idx_tasks_epics         ON tasks(space_id) WHERE type = 'epic';
CREATE TABLE users (
    id            TEXT PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('admin', 'member', 'viewer')),
    active        INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL,
    last_seen_at  TEXT
  );
CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    used_at    TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE TABLE account_links (
    id         TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    kind       TEXT NOT NULL CHECK (kind IN ('invite', 'reset')),
    email      TEXT NOT NULL,
    role       TEXT,
    user_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
    created_by TEXT NOT NULL,
    created_by_id TEXT,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
CREATE TABLE api_tokens (
    id           TEXT PRIMARY KEY,
    token_hash   TEXT NOT NULL UNIQUE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    access       TEXT NOT NULL CHECK (access IN ('full', 'read')),
    created_at   TEXT NOT NULL,
    last_used_at TEXT,
    expires_at   TEXT
  );
CREATE INDEX idx_api_tokens_user ON api_tokens(user_id);
CREATE TABLE run_tokens (
    run_id        TEXT PRIMARY KEY,
    token_hash    TEXT NOT NULL UNIQUE,
    space_id      TEXT NOT NULL,
    task_id       TEXT NOT NULL,
    task_key      TEXT,
    agent         TEXT NOT NULL,
    started_by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at    TEXT NOT NULL
  );
