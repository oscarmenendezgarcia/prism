/**
 * Prism — who an issue waits for: whose turn it is, who passed it on, why and since when.
 *
 * One wait per issue at most, and one mechanism for them all:
 *
 *   review    someone has to approve the work, or send it back   (whoever handed it in asks)
 *   question  an agent cannot go on without an answer            (the agent that holds it asks)
 *   process   an agent waits for something to finish, not for an answer: for nobody's attention
 *   answered  the question has its answer: the agent can go on
 *   returned  the work was sent back: whoever did it has to fix it
 *
 * `member` has the turn and `from` passed it on, so answering turns a wait round: a question
 * becomes answered and a review becomes returned, both for whoever asked. So one query,
 * listFor, says all that waits for someone. A question without a member is for any person, who
 * may also answer what waits for a process.
 *
 * A question, its answer and a wait for a process last as long as the claim of the agent that asked (claims.js).
 *
 * Every call that changes something answers `{ task }` or `{ error: { code, message } }`.
 */

'use strict';

const crypto = require('crypto');
const { workerSnapshot } = require('../utils/workerHarnesses');
const { PROCESS } = require('../utils/teammates');

/** What the history, the lists and the cards keep of a text: whole, it is a note. */
const TEXT_MAX = 500;

const fail = (code, message) => ({ error: { code, message } });
const short = (text) => (text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1)}…` : text);

/**
 * Runs on every start. Also makes the waits agree with the issues, which a version from before
 * them may have changed: no question without its blocked claim, no review outside the work in
 * progress, nothing sent back that is not to do, and a question for each claim blocked meanwhile.
 */
function addWaitsSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS task_waits (
      task_id     TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL CHECK (kind IN ('review', 'question', 'answered', 'returned')),
      member_id   TEXT,
      member_name TEXT,
      from_id     TEXT NOT NULL,
      from_name   TEXT NOT NULL,
      text        TEXT,
      created_at  TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_task_waits_member ON task_waits(member_id);
    DELETE FROM task_waits WHERE kind IN ('question', 'answered')
      AND task_id NOT IN (SELECT task_id FROM task_claims WHERE state = 'blocked');
    DELETE FROM task_waits WHERE kind = 'review'
      AND task_id NOT IN (SELECT id FROM tasks WHERE column = 'in-progress');
    DELETE FROM task_waits WHERE kind = 'returned'
      AND task_id NOT IN (SELECT id FROM tasks WHERE column = 'todo');
    INSERT OR IGNORE INTO task_waits (task_id, kind, from_id, from_name, text, created_at)
      SELECT task_id, 'question', member_id, member_name, block_reason, last_seen_at FROM task_claims WHERE state = 'blocked';
  `);
}

/** The wait of an issue, as the lists read it along with the issue. */
const WAIT_COLUMNS = `tw.kind AS w_kind, tw.member_id AS w_member_id, tw.member_name AS w_member_name,
  tw.from_id AS w_from_id, tw.from_name AS w_from_name, tw.text AS w_text, tw.created_at AS w_created_at`;
const WAIT_JOIN = 'LEFT JOIN task_waits tw ON tw.task_id = t.id';
/**
 * How the table keeps a wait for a process: a question to any person, with PROCESS as the name of
 * nobody. The kinds of the table stay as they were, and an older Prism shows it as a question.
 */
const FOR_PROCESS = `(tw.member_id IS NULL AND tw.member_name IS '${PROCESS}')`;
/** Over WAIT_JOIN: whether an agent waits for an answer. */
const WAITS_FOR_ANSWER = `(tw.kind = 'question' AND NOT ${FOR_PROCESS})`;
/** Over WAIT_JOIN: whether someone, by name, has to review the issue or answer. */
const WAITS_FOR_SOMEONE = "(tw.member_id IS NOT NULL AND tw.kind IN ('review', 'question'))";

/** @returns {object|null} What an issue says of its wait. */
function waitOf(row) {
  if (row.w_kind == null) return null;
  const forProcess = row.w_member_id == null && row.w_member_name === PROCESS;
  return {
    kind: forProcess ? 'process' : row.w_kind,
    member: row.w_member_id == null ? null : { id: row.w_member_id, name: row.w_member_name },
    from: { id: row.w_from_id, name: row.w_from_name },
    text: row.w_text ?? null,
    since: row.w_created_at,
  };
}

/**
 * @param {object} deps - What the store has, which this adds to.
 * @param {import('better-sqlite3').Database} deps.db
 */
function createWaits({ db, getTask, getStatuses, moveTask, addComment, recordHistory }) {
  const stmts = {
    get:   db.prepare(`SELECT ${WAIT_COLUMNS} FROM task_waits tw WHERE tw.task_id = ?`),
    set:   db.prepare(`INSERT OR REPLACE INTO task_waits (task_id, kind, member_id, member_name, from_id, from_name, text, created_at)
      VALUES (@taskId, @kind, @memberId, @memberName, @fromId, @fromName, @text, @now)`),
    clear: db.prepare('DELETE FROM task_waits WHERE task_id = ?'),
    clearOfClaim: db.prepare("DELETE FROM task_waits WHERE task_id = ? AND kind IN ('question', 'answered')"),
    listFor: db.prepare(`
      SELECT t.id, t.title, t.number, t.space_id, s.key AS space_key, s.name AS space_name, ${WAIT_COLUMNS}, COUNT(*) OVER () AS total
      FROM task_waits tw JOIN tasks t ON t.id = tw.task_id JOIN spaces s ON s.id = t.space_id
      WHERE (tw.member_id = @memberId OR (@isPerson = 1 AND tw.member_id IS NULL AND NOT ${FOR_PROCESS}))
        AND (@isPerson = 1 OR tw.from_id <> @memberId OR tw.kind IN ('answered', 'returned'))
        AND t.space_id IN (SELECT value FROM json_each(@spaceIds))
      ORDER BY tw.created_at, t.rowid LIMIT @limit`),
  };

  const get = (taskId) => {
    const row = stmts.get.get(taskId);
    return row ? waitOf(row) : null;
  };

  /**
   * @param {string} taskId
   * @param {'review'|'question'|'process'|'answered'|'returned'} kind
   * @param {{ member: {id: string, name: string}|null, from: {id: string, name: string}, text?: string|null }} wait
   */
  function set(taskId, kind, { member, from, text }) {
    const forProcess = kind === 'process';
    stmts.set.run({
      taskId, kind: forProcess ? 'question' : kind, memberId: member?.id ?? null, memberName: forProcess ? PROCESS : member?.name ?? null,
      fromId: from.id, fromName: from.name, text: text ? short(text) : null, now: new Date().toISOString(),
    });
  }

  /** The claim of the agent that asked ended, or it went on. */
  const endWithClaim = (taskId) => { stmts.clearOfClaim.run(taskId); };

  /** Someone took the issue: what was sent back is being fixed. */
  const endOnClaim = (taskId) => { stmts.clear.run(taskId); };

  /**
   * The issue was moved. To done, its review is approved, by whoever moved it (the routes ask
   * approvalProblem first); anywhere else, nobody has to review it any more. What was sent back
   * waits only while it is to do. A question ends with its claim.
   */
  function endOnMove(taskId, category, { actor, actorMeta } = {}) {
    const wait = get(taskId);
    if (wait?.kind === 'review') {
      stmts.clear.run(taskId);
      if (category === 'done') recordHistory(taskId, actor, 'approved', wait.from.name, null, actorMeta);
      else recordHistory(taskId, actor, 'review-dropped', wait.member.name, null, actorMeta);
    } else if (wait?.kind === 'returned' && category !== 'todo') {
      stmts.clear.run(taskId);
    }
  }

  /**
   * Why someone may not answer what an issue waits for. Whoever it waits for may, and an admin
   * for anyone. An agent never answers its own member: not its work, nor its question.
   *
   * @param {{ id: string, isAdmin: boolean, worker: object|null }} who - `worker` when it is an agent.
   * @returns {{ code: string, message: string }|null}
   */
  function answerProblem(wait, who) {
    if (who.worker && who.id === wait.from.id) {
      return wait.kind === 'review'
        ? { code: 'OWN_WORK', message: `This is your own work: ${wait.member.id === who.id ? 'a person has to approve it' : `it waits for ${wait.member.name}`}.` }
        : { code: 'OWN_WORK', message: 'This is your own question: to go on without an answer, report progress.' };
    }
    if (who.isAdmin || (wait.member ? wait.member.id === who.id : !who.worker)) return null;
    return { code: 'NOT_YOURS_TO_ANSWER', message: wait.member ? `This issue waits for ${wait.member.name}: only ${wait.member.name} or an admin can answer.` : 'This issue waits for a person.' };
  }

  /** Why someone may not move this issue to done: it waits for the review of someone else. */
  function approvalProblem(taskId, who) {
    const wait = get(taskId);
    return wait?.kind === 'review' ? answerProblem(wait, who) : null;
  }

  /** What someone says, kept as a note on the issue. */
  function note(spaceId, taskId, who, text) {
    addComment(spaceId, taskId, {
      id: crypto.randomUUID(), author: who.name, text, type: 'note', resolved: false, createdAt: new Date().toISOString(),
      ...(who.worker && { worker: workerSnapshot(who.worker) }),
      ...(!who.id.startsWith('local:') && { authorId: who.id }),
    });
  }

  /**
   * Answer what an issue waits for. A review: approved, and it is done, or not, and it goes back
   * to do with the reason. A question: the text is the answer.
   *
   * @param {{ id: string, name: string, isAdmin: boolean, worker: object|null }} who
   * @param {{ approved?: boolean, text?: string }} answer
   */
  function answer(spaceId, taskId, who, { approved, text }) {
    return db.transaction(() => {
      if (!getTask(spaceId, taskId)) return fail('TASK_NOT_FOUND', `Task with id '${taskId}' not found`);
      const wait = get(taskId);
      if (!['review', 'question', 'process'].includes(wait?.kind)) {
        return fail('NOT_WAITING', wait ? `This issue is already answered: now it is ${wait.member.name}'s turn.` : 'This issue waits for no answer.');
      }
      const problem = answerProblem(wait, who);
      if (problem) return fail(problem.code, problem.message);
      const by = { actor: who.name, actorMeta: who.worker };

      if (wait.kind !== 'review') {
        if (!text) return fail('VALIDATION_ERROR', 'text is required: your answer.');
        note(spaceId, taskId, who, text);
        recordHistory(taskId, who.name, 'answered', wait.from.name, short(text), who.worker);
        set(taskId, 'answered', { member: wait.from, from: who, text });
        return { task: getTask(spaceId, taskId) };
      }

      if (typeof approved !== 'boolean') return fail('VALIDATION_ERROR', 'approved is required: true approves the work, false sends it back.');
      if (!approved && !text) return fail('VALIDATION_ERROR', 'text is required to send the work back: what has to change.');
      if (text) note(spaceId, taskId, who, text);
      const next = getStatuses(spaceId).find((s) => s.category === (approved ? 'done' : 'todo'));
      if (!approved) {
        // Before the move, which would take the review for one nobody answered.
        stmts.clear.run(taskId);
        recordHistory(taskId, who.name, 'returned', wait.from.name, short(text), who.worker);
      }
      moveTask(spaceId, taskId, next.id, by);
      if (!approved) set(taskId, 'returned', { member: wait.from, from: who, text });
      return { task: getTask(spaceId, taskId) };
    })();
  }

  /**
   * All that waits for someone, across these spaces, what has waited longest first. Not, for an
   * agent, what its own member asked for: only the person may answer that.
   *
   * @param {{ memberId: string, isPerson: boolean, spaceIds: string[], limit: number }} who
   * @returns {{ total: number, waiting: object[] }}
   */
  function listFor({ memberId, isPerson, spaceIds, limit }) {
    const rows = stmts.listFor.all({ memberId, isPerson: isPerson ? 1 : 0, spaceIds: JSON.stringify(spaceIds), limit });
    return {
      total: rows[0]?.total ?? 0,
      waiting: rows.map((row) => ({
        id: row.id, key: `${row.space_key}-${row.number}`, title: row.title,
        spaceId: row.space_id, spaceName: row.space_name, ...waitOf(row),
      })),
    };
  }

  return { get, set, note, endWithClaim, endOnClaim, endOnMove, approvalProblem, answer, listFor };
}

module.exports = { short, createWaits, addWaitsSchema, waitOf, WAIT_COLUMNS, WAIT_JOIN, WAITS_FOR_ANSWER, WAITS_FOR_SOMEONE };
