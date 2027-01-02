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
 * Both keep which agent of the member it was, if it was one. What is answered or sent back to an
 * agent is for that agent alone: the others are not told, nor may they take it. Its member is told
 * when it does not pick it up in time (utils/lease.js), and may release it for others. An agent
 * without a key left cannot come back, so what waited for it is for its member and all their
 * agents. So is what does not say which agent it was, from before Prism kept it.
 *
 * What people and agents say stays on the issue as comments, whatever becomes of the wait: also a
 * question, from when it is asked, and its answer under it. What a process is waited for is no
 * question, and only the history keeps it.
 *
 * An agent may ask several things, each of someone else, before the first is answered. They are in
 * task_questions, each with the answers its agent proposes, if any, for whoever answers to pick one or
 * write another. The wait is a question while any has no answer: it shows the one that has waited
 * longest. Once all have theirs, the wait is answered and the agent is told, of all of them at once.
 *
 * A question, its answer and a wait for a process last as long as the claim of the agent that asked (claims.js).
 *
 * A review asked for stays due until it is given or a person takes the issue out of review. An agent that
 * takes it out, or that had its work sent back, cannot finish the issue without it, nor choose another
 * reviewer: handed in again, it goes to the same one (dueReviewer). So that outlives the wait, in a
 * table of its own. Prism does not know which accounts are of bots, so it is the same for any reviewer.
 *
 * An agent that is answered, or whose work is approved or sent back, is also called if its member set
 * where (webhooks.js): `tell`.
 *
 * Every call that changes something answers `{ task }` or `{ error: { code, message } }`.
 */

'use strict';

const crypto = require('crypto');
const { addColumns } = require('../utils/addColumns');
const { harnessOfIssue } = require('../utils/agents');
const { leaseMs } = require('../utils/lease');
const { harnessLabel, workerSnapshot } = require('../utils/workerHarnesses');
const { PROCESS } = require('../utils/teammates');
const { keysOfAgent } = require('./accounts');

/** What the history, the lists and the cards keep of a text: whole, it is a comment. */
const TEXT_MAX = 500;

const fail = (code, message) => ({ error: { code, message } });
/** The id of the account of a member. A server without accounts has only names. */
const accountId = ({ id }) => (id.startsWith('local:') ? null : id);
const short = (text) => (text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1)}…` : text);

/**
 * Runs on every start. Also makes the waits agree with the issues, which a version from before
 * them may have changed: no question without its blocked claim, no review outside the work in
 * progress, nothing sent back that is not to do, a question for each claim blocked meanwhile, the
 * questions of each wait (keepQuestionsOfWaits), no comment of an external agent, which signs as a
 * worker, that still asks what nobody has to answer, and a review due for each one asked for, and
 * for nothing done.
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
    CREATE TABLE IF NOT EXISTS task_due_reviews (
      task_id       TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
      reviewer_id   TEXT NOT NULL,
      reviewer_name TEXT NOT NULL,
      from_id       TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS task_questions (
      id          TEXT PRIMARY KEY REFERENCES comments(id) ON DELETE CASCADE,
      task_id     TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      member_id   TEXT,
      member_name TEXT,
      answer_id   TEXT REFERENCES comments(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_task_questions_task ON task_questions(task_id);
  `);
  addColumns(db, 'task_waits', { member_harness: 'TEXT', member_label: 'TEXT', from_harness: 'TEXT', from_label: 'TEXT', question_id: 'TEXT' });
  addColumns(db, 'task_questions', { options: 'TEXT' });
  db.exec(`
    DELETE FROM task_waits WHERE kind IN ('question', 'answered')
      AND task_id NOT IN (SELECT task_id FROM task_claims WHERE state = 'blocked');
    DELETE FROM task_waits WHERE kind = 'review'
      AND task_id NOT IN (SELECT id FROM tasks WHERE column = 'in-progress');
    DELETE FROM task_waits WHERE kind = 'returned'
      AND task_id NOT IN (SELECT id FROM tasks WHERE column = 'todo');
    INSERT OR IGNORE INTO task_waits (task_id, kind, from_id, from_name, from_harness, from_label, text, created_at)
      SELECT task_id, 'question', member_id, member_name, harness, label, block_reason, last_seen_at FROM task_claims WHERE state = 'blocked';
    DELETE FROM task_due_reviews WHERE task_id IN (SELECT id FROM tasks WHERE column = 'done');
    INSERT OR REPLACE INTO task_due_reviews (task_id, reviewer_id, reviewer_name, from_id)
      SELECT task_id, member_id, member_name, from_id FROM task_waits WHERE kind = 'review' AND member_id IS NOT NULL;
  `);
  keepOpenQuestions(db);
  keepQuestionsOfWaits(db);
}

/**
 * The questions of each wait, as they were or as an older version, which knows of one at a time, left
 * them: if it asked another, that is the only one; if it answered one, the agent goes on without the rest.
 */
function keepQuestionsOfWaits(db) {
  db.exec(`
    DELETE FROM task_questions WHERE task_id NOT IN (
      SELECT tw.task_id FROM task_waits tw JOIN task_questions q ON q.id = tw.question_id WHERE tw.kind IN ('question', 'answered'));
    DELETE FROM task_questions WHERE answer_id IS NULL AND task_id IN (SELECT task_id FROM task_waits WHERE kind = 'answered');
    INSERT OR IGNORE INTO task_questions (id, task_id, member_id, member_name)
      SELECT question_id, task_id, member_id, member_name FROM task_waits WHERE kind = 'question' AND question_id IS NOT NULL;
    UPDATE comments SET resolved = 0 WHERE id IN (SELECT id FROM task_questions WHERE answer_id IS NULL);
    UPDATE comments SET resolved = 1 WHERE type = 'question' AND resolved = 0 AND worker IS NOT NULL
      AND id NOT IN (SELECT id FROM task_questions WHERE answer_id IS NULL);
  `);
}

/** An open question without its comment gets it: it was asked in a version that did not make them. */
function keepOpenQuestions(db) {
  const insert = db.prepare(`INSERT INTO comments (id, task_id, author, author_id, text, type, created_at, worker)
    VALUES (@id, @taskId, @author, @authorId, @text, 'question', @createdAt, @worker)`);
  const link = db.prepare('UPDATE task_waits SET question_id = ? WHERE task_id = ?');
  const open = db.prepare(`SELECT tc.*, tw.created_at AS asked_at FROM task_waits tw JOIN task_claims tc ON tc.task_id = tw.task_id
    WHERE ${WAITS_FOR_ANSWER} AND tw.question_id IS NULL`);
  db.transaction(() => open.all().forEach((claim) => {
    const id = crypto.randomUUID();
    const member = { id: claim.member_id, name: claim.member_name };
    insert.run({
      id, taskId: claim.task_id, author: member.name, authorId: accountId(member), text: claim.block_reason, createdAt: claim.asked_at,
      worker: JSON.stringify(workerSnapshot({ ...claim, member })),
    });
    link.run(id, claim.task_id);
  }))();
}

/** Over task_waits: whether the agent that has the turn has a key to come back with. */
const AGENT_CAN_COME = `EXISTS (${keysOfAgent({
  member: 'tw.member_id', harness: 'tw.member_harness', label: 'tw.member_label', space: '(SELECT space_id FROM tasks WHERE id = tw.task_id)',
})})`;
/** Over task_waits: whether the turn is of one agent alone. */
const IS_FOR_AN_AGENT = `(tw.member_harness IS NOT NULL AND ${AGENT_CAN_COME})`;
/** Over task_waits, with the parameters of agentParams: whether the turn is of that agent. */
const IS_ITS_TURN = '(tw.member_id = @memberId AND tw.member_harness = @harness AND tw.member_label IS @label)';
/** Over WAIT_JOIN, with the same parameters: whether the issue was sent back to another agent, which has to fix it. */
const SENT_BACK_TO_ANOTHER = `(tw.kind = 'returned' AND ${IS_FOR_AN_AGENT} AND NOT ${IS_ITS_TURN})`;
const agentParams = ({ member, harness, label }) => ({ memberId: member.id, harness, label: label ?? null });

/**
 * Whether the member of one side has more agents from the harness of theirs: then its name tells
 * it apart. Also by a key that expired, since what that agent asked may still be waiting.
 */
const isOneOfSeveral = (side) => `EXISTS (SELECT 1 FROM api_tokens k WHERE k.kind = 'agent' AND k.user_id = tw.${side}_id
  AND k.harness = tw.${side}_harness AND k.label IS NOT tw.${side}_label)`;
const sideColumns = (side) => `tw.${side}_id AS w_${side}_id, tw.${side}_name AS w_${side}_name, tw.${side}_harness AS w_${side}_harness,
  tw.${side}_label AS w_${side}_label, ${isOneOfSeveral(side)} AS w_${side}_several`;
/** The wait of an issue, as the lists read it along with the issue. */
const WAIT_COLUMNS = `tw.kind AS w_kind, ${sideColumns('member')}, ${IS_FOR_AN_AGENT} AS w_agent_can_come,
  ${sideColumns('from')}, tw.text AS w_text, tw.created_at AS w_created_at,
  tw.question_id AS w_question_id, (SELECT text FROM comments WHERE id = tw.question_id) AS w_question,
  (SELECT json_group_array(json(asked)) FROM (
    SELECT json_object('id', q.id, 'memberId', q.member_id, 'memberName', q.member_name, 'text', c.text, 'since', c.created_at, 'options', json(q.options),
      'answer', a.text, 'answeredBy', a.author) AS asked
    FROM task_questions q JOIN comments c ON c.id = q.id LEFT JOIN comments a ON a.id = q.answer_id
    WHERE q.task_id = tw.task_id ORDER BY c.rowid)) AS w_questions`;
const WAIT_JOIN = 'LEFT JOIN task_waits tw ON tw.task_id = t.id';
/**
 * A wait for a process is kept as a question to PROCESS, who is nobody: the kinds of the table stay
 * as they were, and an older Prism shows it as a question to any person. IS, and not =, because
 * such a question has no name, and NOT of a null is not true.
 */
const FOR_PROCESS = `(tw.member_id IS NULL AND tw.member_name IS '${PROCESS.name}')`;
/** Over WAIT_JOIN: whether an agent waits for an answer. */
const WAITS_FOR_ANSWER = `(tw.kind = 'question' AND NOT ${FOR_PROCESS})`;
/** Over WAIT_JOIN: whether someone, by name, has to review the issue or answer. */
const WAITS_FOR_SOMEONE = "(tw.member_id IS NOT NULL AND tw.kind IN ('review', 'question'))";

/**
 * Someone as a side of a wait: a member and, when an agent acts for them, which one.
 *
 * @param {{ id: string, name: string }} member
 * @param {{ harness: string, label?: string|null }|null} [worker]
 */
const asSide = ({ id, name }, worker = null) => ({ id, name, agent: worker && { harness: worker.harness, label: worker.label ?? null } });

/** How a side is named: «Hermes · Nina», or «Nina» in person. */
const sideName = ({ name, agent }) => (agent ? `${agent.name} · ${name}` : name);

/** One side of a wait, from its columns. Its agent goes by its harness, or by its own name if there are several from it. */
function sideOf(row, side) {
  const [id, name, harness, label] = ['id', 'name', 'harness', 'label'].map((column) => row[`w_${side}_${column}`]);
  if (id == null) return null;
  if (harness == null) return { id, name, agent: null };
  const byHarness = harnessLabel(harness);
  return { id, name, agent: { harness, harnessLabel: byHarness, label, name: (row[`w_${side}_several`] && label) || byHarness } };
}

/**
 * Whether the agent that has the turn is expected to take it: `expected`, `late` when it did not
 * in the time of a lease, or `gone` when it has no key to do it with.
 */
function turnOf(row) {
  if (!row.w_agent_can_come) return 'gone';
  return Date.parse(row.w_created_at) + leaseMs() > Date.now() ? 'expected' : 'late';
}

/** What an agent asked, for the wait of an issue: of whom, the answers it proposes, if any, and its answer once it has one. */
const questionOf = ({ id, memberId, memberName, text, since, options, answer, answeredBy }) => ({
  id, member: memberId ? asSide({ id: memberId, name: memberName }) : null, text, since, ...(options && { options }),
  answer: answer ? { text: answer, by: answeredBy } : null,
});

/** @returns {object|null} What an issue says of its wait. */
function waitOf(row) {
  if (row.w_kind == null) return null;
  const forProcess = row.w_member_id == null && row.w_member_name === PROCESS.name;
  const member = sideOf(row, 'member');
  if (member?.agent) member.agent.turn = turnOf(row);
  const questions = JSON.parse(row.w_questions ?? '[]').map(questionOf);
  return {
    kind: forProcess ? 'process' : row.w_kind,
    member,
    from: sideOf(row, 'from'),
    // What is asked is read whole where it is answered.
    text: (row.w_kind === 'question' ? row.w_question : null) ?? row.w_text,
    since: row.w_created_at,
    ...(row.w_question_id != null && { questionId: row.w_question_id }),
    ...(row.w_kind === 'answered' && row.w_question != null && { question: row.w_question }),
    ...(questions.length > 0 && { questions }),
  };
}

/** Of a wait with several questions, only one of them. */
function waitForOne({ questions, ...wait }, questionId) {
  const { member, text, since, options } = questions.find(({ id }) => id === questionId);
  return { ...wait, member, text, since, questionId, ...(options && { options }) };
}

/**
 * @param {object} deps - What the store has, which this adds to.
 * @param {import('better-sqlite3').Database} deps.db
 * @param {(taskId: string, event: { kind: string, to: object, by: string, at?: string }) => void} deps.tell
 */
function createWaits({ db, getTask, getStatuses, moveTask, addComment, recordHistory, tell }) {
  const stmts = {
    get:   db.prepare(`SELECT ${WAIT_COLUMNS} FROM task_waits tw WHERE tw.task_id = ?`),
    rename: ['member', 'from'].map((side) => db.prepare(`UPDATE task_waits SET ${side}_label = @to
      WHERE ${side}_id = @userId AND ${side}_harness = @harness AND ${side}_label IS @from`)),
    set:   db.prepare(`INSERT OR REPLACE INTO task_waits (task_id, kind, member_id, member_name, member_harness, member_label,
        from_id, from_name, from_harness, from_label, text, question_id, created_at)
      VALUES (@taskId, @kind, @memberId, @memberName, @memberHarness, @memberLabel, @fromId, @fromName, @fromHarness, @fromLabel, @text, @questionId, @now)`),
    clear: db.prepare('DELETE FROM task_waits WHERE task_id = ?'),
    dueReview: db.prepare('SELECT reviewer_id, reviewer_name, from_id FROM task_due_reviews WHERE task_id = ?'),
    setDueReview: db.prepare('INSERT OR REPLACE INTO task_due_reviews (task_id, reviewer_id, reviewer_name, from_id) VALUES (?, ?, ?, ?)'),
    clearDueReview: db.prepare('DELETE FROM task_due_reviews WHERE task_id = ?'),
    sentBackToAnother: db.prepare(`SELECT ${WAIT_COLUMNS} FROM task_waits tw WHERE tw.task_id = @taskId AND ${SENT_BACK_TO_ANOTHER}`),
    openQuestions: db.prepare(`SELECT q.id, q.member_id AS memberId, q.member_name AS memberName, c.text, c.created_at AS since
      FROM task_questions q JOIN comments c ON c.id = q.id WHERE q.task_id = ? AND q.answer_id IS NULL ORDER BY c.rowid`),
    ask: db.prepare('INSERT INTO task_questions (id, task_id, member_id, member_name, options) VALUES (@id, @taskId, @memberId, @memberName, @options)'),
    askAgain: db.prepare('UPDATE task_questions SET member_id = @memberId, member_name = @memberName, options = @options WHERE id = @id'),
    answerQuestion: db.prepare('UPDATE task_questions SET answer_id = ? WHERE id = ?'),
    closeQuestion: db.prepare('UPDATE comments SET resolved = 1 WHERE id = ?'),
    closeQuestions: db.prepare('UPDATE comments SET resolved = 1 WHERE id IN (SELECT id FROM task_questions WHERE task_id = ?)'),
    dropQuestions: db.prepare('DELETE FROM task_questions WHERE task_id = ?'),
    clearOfClaim: db.prepare("DELETE FROM task_waits WHERE task_id = ? AND kind IN ('question', 'answered')"),
    listFor: db.prepare(`
      SELECT t.id, t.title, t.number, t.space_id, s.key AS space_key, s.name AS space_name, ${WAIT_COLUMNS}, q.id AS asked_id, COUNT(*) OVER () AS total
      FROM task_waits tw JOIN tasks t ON t.id = tw.task_id JOIN spaces s ON s.id = t.space_id
        LEFT JOIN task_questions q ON q.task_id = tw.task_id AND q.answer_id IS NULL
        LEFT JOIN comments qc ON qc.id = q.id
      WHERE (IIF(q.id IS NULL, tw.member_id, q.member_id) = @memberId
          OR (@isPerson = 1 AND IIF(q.id IS NULL, tw.member_id, q.member_id) IS NULL AND NOT ${FOR_PROCESS}))
        AND (@isPerson = 1 OR tw.from_id <> @memberId OR tw.kind IN ('answered', 'returned'))
        AND (NOT ${IS_FOR_AN_AGENT} OR CASE @isPerson WHEN 1 THEN tw.created_at <= @lateSince ELSE ${IS_ITS_TURN} END)
        AND t.space_id IN (SELECT value FROM json_each(@spaceIds))
      ORDER BY COALESCE(qc.created_at, tw.created_at), t.rowid, qc.rowid LIMIT @limit`),
  };

  const get = (taskId) => {
    const row = stmts.get.get(taskId);
    return row ? waitOf(row) : null;
  };

  /**
   * Whom an issue waits for from now on, in place of what it waited for.
   *
   * @param {string} taskId
   * @param {'review'|'question'|'answered'|'returned'} kind
   * @param {{ member: object|null, from: object, text?: string|null, questionId?: string|null }} wait - Two sides
   *   (asSide), and the comment that asks, for a question or its answer.
   */
  function set(taskId, kind, { member, from, text, questionId = null, since = new Date().toISOString() }) {
    stmts.set.run({
      taskId, kind,
      memberId: member?.id ?? null, memberName: member?.name ?? null, memberHarness: member?.agent?.harness ?? null, memberLabel: member?.agent?.label ?? null,
      fromId: from.id, fromName: from.name, fromHarness: from.agent?.harness ?? null, fromLabel: from.agent?.label ?? null,
      text: text ? short(text) : null, questionId, now: since,
    });
    if (kind === 'review') stmts.setDueReview.run(taskId, member.id, member.name, from.id);
    if (kind === 'answered' || kind === 'returned') tell(taskId, { kind, to: member, by: from.name, at: since });
  }

  /** What an agent asked and has no answer yet, what has waited longest first. */
  const openQuestions = (taskId) => stmts.openQuestions.all(taskId).map(questionOf);

  /** The issue waits for the answer to the question that has waited longest. */
  function waitForAnswer(taskId, from) {
    const [{ id, member, text, since }] = openQuestions(taskId);
    set(taskId, 'question', { member, from, text, questionId: id, since });
  }

  /**
   * An agent asks something, besides what it asked before. The same words again are the same
   * question, for whom it names now and with the answers it proposes now.
   *
   * @param {{ id: string, name: string, worker: object }} who
   * @param {{ text: string, member: { id: string, name: string }|null, options?: string[] }} question - No member, any person.
   */
  function ask(spaceId, taskId, who, { text, member, options }) {
    const asked = openQuestions(taskId).find((question) => question.text === text)?.id;
    const question = { memberId: member?.id ?? null, memberName: member?.name ?? null, options: options?.length ? JSON.stringify(options) : null };
    if (asked) stmts.askAgain.run({ ...question, id: asked });
    else stmts.ask.run({ ...question, id: comment(spaceId, taskId, who, text, { type: 'question' }), taskId });
    waitForAnswer(taskId, asSide(who, who.worker));
  }

  /** An agent waits for something to finish. If someone still has to answer it, that is what the issue waits for. */
  function waitForProcess(taskId, { from, text }) {
    if (openQuestions(taskId).length > 0) return;
    stmts.dropQuestions.run(taskId);
    set(taskId, 'question', { member: PROCESS, from, text });
  }

  /** The claim of the agent that asked ended, or it went on. What it asked stays as comments. */
  function endWithClaim(taskId) {
    stmts.closeQuestions.run(taskId);
    stmts.dropQuestions.run(taskId);
    stmts.clearOfClaim.run(taskId);
  }

  /** Someone took the issue: what was sent back is being fixed. */
  const endOnClaim = (taskId) => { stmts.clear.run(taskId); };

  /** The issue was assigned to someone else: what was sent back is not for the agent that did it any more. */
  function endOnAssign({ id, waitingFor }, assigned) {
    const agent = waitingFor?.kind === 'returned' && waitingFor.member.agent;
    if (!agent || !assigned || assigned === waitingFor.member.name || harnessOfIssue(assigned)?.id === agent.harness) return;
    stmts.clear.run(id);
  }

  /** Why an agent may not take an issue, nor move or assign it so that others may: it was sent back to another agent. */
  function sentBackProblem(taskId, worker) {
    const row = worker && stmts.sentBackToAnother.get({ taskId, ...agentParams(worker) });
    return row ? `This issue was sent back to ${sideName(waitOf(row).member)}, who has to fix it. A person can release it for others.` : null;
  }

  /**
   * A person frees what was sent back to an agent, for others to take.
   *
   * @returns {string|null} The agent it was for, or null if there was nothing to free.
   */
  function release(taskId) {
    const wait = get(taskId);
    if (wait?.kind !== 'returned' || !wait.member.agent) return null;
    stmts.clear.run(taskId);
    return sideName(wait.member);
  }

  /**
   * The issue was moved. To done, its review is approved, by whoever moved it (the routes ask
   * approvalProblem first). Taken out of review by a person, nobody has to review it any more; by an
   * agent, the review is still due. What was sent back waits only while it is to do. A
   * question ends with its claim.
   */
  function endOnMove(taskId, category, { actor, actorMeta } = {}) {
    const wait = get(taskId);
    const takenOutByPerson = wait?.kind === 'review' && !actorMeta;
    if (category === 'done' || takenOutByPerson) stmts.clearDueReview.run(taskId);
    if (wait?.kind === 'review') {
      stmts.clear.run(taskId);
      if (category === 'done') {
        recordHistory(taskId, actor, 'approved', sideName(wait.from), null, actorMeta);
        tell(taskId, { kind: 'approved', to: wait.from, by: actor });
      } else recordHistory(taskId, actor, 'review-dropped', wait.member.name, null, actorMeta);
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
    return { code: 'NOT_YOURS_TO_ANSWER', message: wait.member ? `This issue waits for ${wait.member.name}: only ${wait.member.name} or an admin can answer.` : 'Only a person can answer this issue.' };
  }

  /**
   * Who has to review an issue before this agent may finish it, or null: nobody was asked, or the
   * agent may give that review itself.
   *
   * @param {{ id: string, worker: object }} who
   * @returns {{ id: string, name: string }|null}
   */
  function dueReviewer(taskId, who) {
    const due = stmts.dueReview.get(taskId);
    if (!due) return null;
    const reviewer = { id: due.reviewer_id, name: due.reviewer_name };
    const mayGiveIt = !answerProblem({ kind: 'review', member: reviewer, from: { id: due.from_id } }, who);
    return mayGiveIt ? null : reviewer;
  }

  /**
   * Why someone may not move this issue to done: it waits for the review of someone else, or an
   * agent took it out of that review. A person may take it out and close it.
   */
  function approvalProblem(taskId, who) {
    const wait = get(taskId);
    if (wait?.kind === 'review') return answerProblem(wait, who);
    const reviewer = who.worker && dueReviewer(taskId, who);
    return reviewer ? { code: 'NOT_YOURS_TO_ANSWER', message: `${reviewer.name} has not approved it: hand it in, and it goes back to them.` } : null;
  }

  /**
   * What someone says, kept as a comment on the issue.
   *
   * @param {{ id: string, name: string, worker?: object|null }} who - `worker` when it is an agent.
   * @param {{ type?: 'note'|'question'|'answer', parentId?: string }} [as]
   * @returns {string} The id of the comment.
   */
  function comment(spaceId, taskId, who, text, { type = 'note', parentId } = {}) {
    const id = crypto.randomUUID();
    addComment(spaceId, taskId, {
      id, author: who.name, authorId: accountId(who), text, type, parentId, resolved: false, createdAt: new Date().toISOString(),
      ...(who.worker && { worker: workerSnapshot(who.worker) }),
    });
    return id;
  }

  /**
   * Which question of an issue someone answers: the one they say, or the only one they may.
   *
   * @returns {{ question: object }|{ error: object }}
   */
  function questionToAnswer(taskId, wait, who, questionId) {
    const open = openQuestions(taskId);
    const problemOf = (question) => answerProblem({ ...wait, member: question.member }, who);
    const asked = questionId ? open.filter((question) => question.id === questionId) : open;
    if (asked.length === 0) return fail('NOT_WAITING', 'That question is already answered, or its agent went on without an answer.');
    const theirs = asked.filter((question) => !problemOf(question));
    if (theirs.length === 1) return { question: theirs[0] };
    if (theirs.length === 0) return { error: problemOf(asked[0]) };
    return fail('WHICH_QUESTION', `This issue waits for ${theirs.length} answers. Nothing was done. Give questionId, one at a time: ${theirs.map(({ id, text }) => `${id} («${short(text)}»)`).join(', ')}.`);
  }

  /** The agent goes on once it has every answer: until then, the issue waits for the next one. */
  function answerQuestion(spaceId, taskId, wait, who, question, text) {
    stmts.answerQuestion.run(comment(spaceId, taskId, who, text, { type: 'answer', parentId: question.id }), question.id);
    stmts.closeQuestion.run(question.id);
    if (openQuestions(taskId).length > 0) waitForAnswer(taskId, wait.from);
    else set(taskId, 'answered', { member: wait.from, from: asSide(who, who.worker), text, questionId: question.id });
  }

  /**
   * Answer what an issue waits for. A review: approved, and it is done, or not, and it goes back
   * to do with the reason. A question: the text is the answer.
   *
   * @param {{ id: string, name: string, isAdmin: boolean, worker: object|null }} who
   * @param {{ approved?: boolean, text?: string, questionId?: string }} answer - questionId, with several to answer.
   */
  function answer(spaceId, taskId, who, { approved, text, questionId }) {
    return db.transaction(() => {
      if (!getTask(spaceId, taskId)) return fail('TASK_NOT_FOUND', `Task with id '${taskId}' not found`);
      const wait = get(taskId);
      if (!['review', 'question', 'process'].includes(wait?.kind)) {
        return fail('NOT_WAITING', wait ? `This issue is already answered: now it is ${sideName(wait.member)}'s turn.` : 'This issue waits for no answer.');
      }
      const { question, error } = wait.kind === 'question' ? questionToAnswer(taskId, wait, who, questionId) : { error: answerProblem(wait, who) };
      if (error) return { error };
      const by = { actor: who.name, actorMeta: who.worker };

      if (wait.kind !== 'review') {
        if (!text) return fail('VALIDATION_ERROR', 'text is required: your answer.');
        recordHistory(taskId, who.name, 'answered', sideName(wait.from), short(text), who.worker);
        if (question) answerQuestion(spaceId, taskId, wait, who, question, text);
        else {
          comment(spaceId, taskId, who, text);
          set(taskId, 'answered', { member: wait.from, from: asSide(who, who.worker), text });
        }
        return { task: getTask(spaceId, taskId) };
      }

      if (typeof approved !== 'boolean') return fail('VALIDATION_ERROR', 'approved is required: true approves the work, false sends it back.');
      if (!approved && !text) return fail('VALIDATION_ERROR', 'text is required to send the work back: what has to change.');
      if (text) comment(spaceId, taskId, who, text);
      const next = getStatuses(spaceId).find((s) => s.category === (approved ? 'done' : 'todo'));
      if (!approved) {
        // Before the move, which would take the review for one nobody answered.
        stmts.clear.run(taskId);
        recordHistory(taskId, who.name, 'returned', sideName(wait.from), short(text), who.worker);
      }
      moveTask(spaceId, taskId, next.id, by);
      if (!approved) set(taskId, 'returned', { member: wait.from, from: asSide(who, who.worker), text });
      return { task: getTask(spaceId, taskId) };
    })();
  }

  /**
   * All that waits for someone, across these spaces, what has waited longest first: each question
   * on its own, though they are of the same issue. Not, for an
   * agent, what its own member asked for: only the person may answer that; nor what is for another
   * agent of theirs. For a person, what is for an agent of theirs only once it is late.
   *
   * @param {{ member: { id: string, worker: object|null }, spaceIds: string[], limit: number }} who
   * @returns {{ total: number, waiting: object[] }}
   */
  function listFor({ member, spaceIds, limit }) {
    const { worker } = member;
    const rows = stmts.listFor.all({
      ...agentParams({ member, harness: worker?.harness ?? null, label: worker?.label }), isPerson: worker ? 0 : 1,
      lateSince: new Date(Date.now() - leaseMs()).toISOString(), spaceIds: JSON.stringify(spaceIds), limit,
    });
    return {
      total: rows[0]?.total ?? 0,
      waiting: rows.map((row) => ({
        id: row.id, key: `${row.space_key}-${row.number}`, title: row.title,
        spaceId: row.space_id, spaceName: row.space_name, ...(row.asked_id ? waitForOne(waitOf(row), row.asked_id) : waitOf(row)),
      })),
    };
  }

  /** An agent has another name: what waits for it, and what it waits for, goes on being its. */
  function renameAgent(agent) {
    for (const rename of stmts.rename) rename.run(agent);
  }

  return { get, set, renameAgent, comment, ask, waitForProcess, endWithClaim, endOnClaim, endOnAssign, endOnMove, sentBackProblem, release, dueReviewer, approvalProblem, answer, listFor };
}

module.exports = {
  short, sideName, asSide, agentParams, createWaits, addWaitsSchema, waitOf,
  SENT_BACK_TO_ANOTHER, WAIT_COLUMNS, WAIT_JOIN, WAITS_FOR_ANSWER, WAITS_FOR_SOMEONE,
};
