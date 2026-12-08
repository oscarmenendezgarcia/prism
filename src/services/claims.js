/**
 * Prism — who is working on an issue: the claim an external agent holds, as a lease.
 *
 * One claim per issue. Any request of the agent that holds it renews it, and one that went
 * quiet for the lease is nobody's: it is removed the next time someone looks, the issue is
 * to do again, and the history says so. Nothing runs on a timer. Someone else moving the
 * issue to done or to do ends the claim too.
 *
 * Every call answers `{ task }` or `{ error: { code, message, worker? } }`.
 */

'use strict';

const crypto = require('crypto');
const { workerSnapshot, harnessLabel } = require('../utils/workerHarnesses');

const LEASE_MS = 30 * 60 * 1000;
const HISTORY_TEXT_MAX = 500;

/** The lease can be shortened with PRISM_CLAIM_LEASE_MS, for tests of what happens at its end. */
function leaseMs() {
  const wanted = Number(process.env.PRISM_CLAIM_LEASE_MS);
  return Number.isFinite(wanted) && wanted > 0 ? wanted : LEASE_MS;
}

const fail = (code, message, extra) => ({ error: { code, message, ...extra } });
const short = (text) => (text.length > HISTORY_TEXT_MAX ? `${text.slice(0, HISTORY_TEXT_MAX - 1)}…` : text);

/** The GitHub or GitLab number of a pull request, when its address says it. */
function pullRequestOf(url) {
  const number = /\/(?:pull|merge_requests)\/(\d+)/.exec(new URL(url).pathname)?.[1];
  return { url, ...(number && { number: Number(number) }) };
}

/**
 * @param {object} deps - What the store has, which this adds to.
 * @param {import('better-sqlite3').Database} deps.db
 * @param {Function} deps.getTask
 * @param {Function} deps.getStatuses
 * @param {Function} deps.moveTask
 * @param {Function} deps.updateTask
 * @param {Function} deps.addComment
 * @param {Function} deps.recordHistory
 */
function createClaims({ db, getTask, getStatuses, moveTask, updateTask, addComment, recordHistory }) {
  const stmts = {
    get:      db.prepare('SELECT * FROM task_claims WHERE task_id = ?'),
    expired:  db.prepare('SELECT * FROM task_claims WHERE expires_at <= ?'),
    insert:   db.prepare(`
      INSERT INTO task_claims (task_id, space_id, token_id, member_id, member_name, harness, label, model, branch, client, state, claimed_at, last_seen_at, expires_at, auto_assigned)
      VALUES (@taskId, @spaceId, @tokenId, @memberId, @memberName, @harness, @label, @model, @branch, @client, 'working', @now, @now, @expiresAt, @autoAssigned)`),
    drop:     db.prepare('DELETE FROM task_claims WHERE task_id = ?'),
    renew:    db.prepare('UPDATE task_claims SET last_seen_at = ?, expires_at = ? WHERE task_id = ? AND token_id = ? AND expires_at > ?'),
    details:  db.prepare('UPDATE task_claims SET model = COALESCE(?, model), branch = COALESCE(?, branch), last_seen_at = ?, expires_at = ? WHERE task_id = ?'),
    setState: db.prepare('UPDATE task_claims SET state = ?, block_reason = ?, last_seen_at = ?, expires_at = ? WHERE task_id = ?'),
    progressed: db.prepare(`UPDATE task_claims SET state = 'working', block_reason = NULL, last_progress_text = ?, last_progress_at = ?,
      last_seen_at = ?, expires_at = ? WHERE task_id = ?`),
    reopen:   db.prepare('UPDATE task_claims SET state = ?, block_reason = NULL WHERE task_id = ?'),
    openDeps: db.prepare(`SELECT COUNT(*) AS n FROM tasks WHERE column != 'done' AND id IN (SELECT value FROM json_each(?))`),
    openQuestions: db.prepare(`SELECT COUNT(*) AS n FROM comments q WHERE q.task_id = ? AND q.type = 'question' AND q.resolved = 0
      AND NOT EXISTS (SELECT 1 FROM comments a WHERE a.parent_id = q.id AND a.type = 'answer')`),
    setLast:  db.prepare('UPDATE tasks SET last_worker = ?, pr_url = ?, updated_at = ? WHERE id = ?'),
    inSpace:  db.prepare('SELECT 1 FROM tasks WHERE space_id = ? AND id = ?'),
  };

  /** What a call on an issue answers when the issue is not in the space of its address. */
  const notInSpace = (spaceId, taskId) => (stmts.inSpace.get(spaceId, taskId) ? null : fail('TASK_NOT_FOUND', `Task with id '${taskId}' not found`));

  const times = () => {
    const now = Date.now();
    return { nowMs: now, now: new Date(now).toISOString(), expiresAt: new Date(now + leaseMs()).toISOString() };
  };

  /** Whoever holds a claim, as a worker, with what they said of themselves. */
  const workerOfClaim = (claim) => workerSnapshot({
    harness: claim.harness, member: { id: claim.member_id, name: claim.member_name }, model: claim.model, label: claim.label,
  });

  /** The claim of an issue, if it is alive. A dead one is removed, and the history says so. */
  function liveClaim(taskId) {
    const claim = stmts.get.get(taskId);
    if (!claim) return null;
    if (Date.parse(claim.expires_at) > Date.now()) return claim;
    expire(claim);
    return null;
  }

  /** Back to the first to do status of its space, as an issue nobody works on. */
  function returnToTodo(spaceId, task, by) {
    const todo = getStatuses(spaceId).find((s) => s.category === 'todo');
    if (todo && task.category !== 'todo') moveTask(spaceId, task.id, todo.id, by);
  }

  /**
   * A claim that went quiet ends: the issue is to do again, and unassigned if the claim had
   * assigned it and nobody changed that. `moveToTodo` false when the issue is being moved anyway.
   */
  function expire(claim, { moveToTodo = true } = {}) {
    if (stmts.drop.run(claim.task_id).changes === 0) return;
    recordHistory(claim.task_id, 'Prism', 'expired', `${harnessLabel(claim.harness)} · ${claim.member_name}`, null, workerOfClaim(claim));
    const task = getTask(claim.space_id, claim.task_id);
    if (!task) return;
    if (claim.auto_assigned === 1 && task.assigned === claim.member_name) {
      updateTask(claim.space_id, claim.task_id, { assigned: undefined, updatedAt: new Date().toISOString() }, { actor: 'Prism' });
    }
    if (moveToTodo) returnToTodo(claim.space_id, task, { actor: 'Prism' });
  }

  /** Remove every claim that went quiet. Cheap enough to run before a list is read. */
  function expireClaims() {
    const dead = stmts.expired.all(new Date().toISOString());
    if (dead.length === 0) return 0;
    db.transaction(() => dead.forEach((claim) => expire(claim)))();
    return dead.length;
  }

  /**
   * The issue was moved to done or to do. Unless the agent that holds it did that, its claim
   * ends: whoever moved it decided it is finished, or not to be worked on now.
   *
   * @param {{ actor?: string, actorMeta?: { tokenId?: string }|null }} by - Who moved it.
   */
  function endClaimOnMove(taskId, category, { actor, actorMeta } = {}) {
    if (category !== 'done' && category !== 'todo') return;
    const held = stmts.get.get(taskId);
    if (!held) return;
    if (Date.parse(held.expires_at) <= Date.now()) {
      expire(held, { moveToTodo: false });
      return;
    }
    if (actorMeta?.tokenId === held.token_id) return;
    stmts.drop.run(taskId);
    recordHistory(taskId, actor, 'released', `${harnessLabel(held.harness)} · ${held.member_name}`, 'moved', actorMeta);
  }

  /** Any request of the agent that holds an issue keeps it. */
  function renewClaim(taskId, tokenId) {
    const { now, expiresAt } = times();
    return stmts.renew.run(now, expiresAt, taskId, tokenId, now).changes > 0;
  }

  /** The claim of the worker, or what to answer if there is none for it. */
  function ownClaim(taskId, worker) {
    const claim = liveClaim(taskId);
    if (!claim) return { error: fail('NOT_CLAIMED', 'Nobody has this issue. Claim it first: it may have expired for lack of signs of life.').error };
    if (claim.token_id !== worker.tokenId) {
      return { error: fail('CLAIMED', `${harnessLabel(claim.harness)} · ${claim.member_name} has this issue.`, { worker: workerOfClaim(claim) }).error };
    }
    return { claim };
  }

  const withMeta = (claim, worker) => workerSnapshot({ ...worker, model: claim.model });

  const reviewStatusOf = (statuses) => statuses.find((s) => s.id === 'in-review')
    ?? statuses.find((s) => s.category === 'in-progress' && /review|revisi/i.test(s.name));

  function claimProblem(task, statuses) {
    if (task.type === 'epic') return 'An epic is not worked on: claim one of its issues.';
    if (task.agentsAllowed === false) return 'Agents are not allowed on this issue.';
    if (task.category === 'done' || task.statusId === reviewStatusOf(statuses)?.id) return 'This issue is no longer open for work.';
    if ((task.dependsOn ?? []).length > 0 && stmts.openDeps.get(JSON.stringify(task.dependsOn)).n > 0) return 'This issue waits for others that are not done.';
    return null;
  }

  /**
   * Take an issue. The same agent taking it again renews it.
   *
   * @param {{ model?: string, branch?: string, client?: string }} details
   */
  function claim(spaceId, taskId, worker, { model, branch, client } = {}) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const held = liveClaim(taskId);
      const task = getTask(spaceId, taskId);
      const { now, expiresAt } = times();
      if (held) {
        if (held.token_id !== worker.tokenId) {
          return fail('CLAIMED', `${harnessLabel(held.harness)} · ${held.member_name} has this issue.`, { worker: workerOfClaim(held) });
        }
        stmts.details.run(model ?? null, branch ?? null, now, expiresAt, taskId);
        return { task: getTask(spaceId, taskId) };
      }
      const statuses = getStatuses(spaceId);
      const problem = claimProblem(task, statuses);
      if (problem) return fail('NOT_CLAIMABLE', problem);

      stmts.insert.run({
        taskId, spaceId, tokenId: worker.tokenId, memberId: worker.member.id, memberName: worker.member.name,
        harness: worker.harness, label: worker.label ?? null, model: model ?? null, branch: branch ?? null, client: client ?? null,
        now, expiresAt, autoAssigned: task.assigned ? 0 : 1,
      });
      const actor = worker.member.name;
      const meta = workerSnapshot({ ...worker, model });
      recordHistory(taskId, actor, 'claimed', null, `${harnessLabel(worker.harness)} · ${actor}`, meta);
      const working = statuses.find((s) => s.category === 'in-progress' && s.id !== reviewStatusOf(statuses)?.id);
      if (working && task.category !== 'in-progress') moveTask(spaceId, taskId, working.id, { actor, actorMeta: meta });
      if (!task.assigned) updateTask(spaceId, taskId, { assigned: actor, updatedAt: now }, { actor, actorMeta: meta });
      return { task: getTask(spaceId, taskId) };
    })();
  }

  function note(spaceId, taskId, worker, claim, text) {
    const comment = {
      id: crypto.randomUUID(), author: worker.member.name, text, type: 'note', resolved: false,
      createdAt: new Date().toISOString(), worker: withMeta(claim, worker),
    };
    if (!String(worker.member.id).startsWith('local:')) comment.authorId = worker.member.id;
    addComment(spaceId, taskId, comment);
  }

  /** A note on how it goes. The agent is working again after one. */
  function progress(spaceId, taskId, worker, text) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const own = ownClaim(taskId, worker);
      if (own.error) return { error: own.error };
      const { now, expiresAt } = times();
      stmts.progressed.run(short(text), now, now, expiresAt, taskId);
      note(spaceId, taskId, worker, own.claim, text);
      recordHistory(taskId, worker.member.name, 'progress', null, short(text), withMeta(own.claim, worker));
      return { task: getTask(spaceId, taskId) };
    })();
  }

  function block(spaceId, taskId, worker, reason) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const own = ownClaim(taskId, worker);
      if (own.error) return { error: own.error };
      const { now, expiresAt } = times();
      stmts.setState.run('blocked', reason, now, expiresAt, taskId);
      recordHistory(taskId, worker.member.name, 'blocked', null, short(reason), withMeta(own.claim, worker));
      return { task: getTask(spaceId, taskId) };
    })();
  }

  /**
   * Work again after a block: the agent itself, or a person who sorted it out.
   *
   * @param {{ actor: string, worker?: object|null }} by - The worker, when it is the agent.
   */
  function unblock(spaceId, taskId, { actor, worker = null }) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      let claim = liveClaim(taskId);
      if (worker) {
        const own = ownClaim(taskId, worker);
        if (own.error) return { error: own.error };
        claim = own.claim;
      } else if (!claim) {
        return fail('NOT_CLAIMED', 'Nobody has this issue.');
      }
      if (claim.state !== 'blocked') return { task: getTask(spaceId, taskId) };
      const { now, expiresAt } = times();
      stmts.setState.run('working', null, now, expiresAt, taskId);
      recordHistory(taskId, actor, 'unblocked', null, null, worker ? withMeta(claim, worker) : null);
      return { task: getTask(spaceId, taskId) };
    })();
  }

  /** The agent asked a question: it waits for the answer. Called once the question exists. */
  function asked(taskId, worker, text) {
    const claim = liveClaim(taskId);
    if (!claim || claim.token_id !== worker.tokenId) return;
    const { now, expiresAt } = times();
    stmts.setState.run('waiting', null, now, expiresAt, taskId);
    recordHistory(taskId, worker.member.name, 'asked', null, short(text), withMeta(claim, worker));
  }

  /** Someone answered or resolved a question: if none is left open, the agent is on again. */
  function answered(taskId) {
    const claim = liveClaim(taskId);
    if (!claim || claim.state === 'working' || stmts.openQuestions.get(taskId).n > 0) return;
    stmts.reopen.run('working', taskId);
  }

  /**
   * Hand in the work: its pull request is kept, the issue goes to review if the space has
   * such a status, and the claim ends. Who did it stays with the issue.
   */
  function submit(spaceId, taskId, worker, { prUrl, summary }) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const own = ownClaim(taskId, worker);
      if (own.error) return { error: own.error };
      const meta = withMeta(own.claim, worker);
      const actor = worker.member.name;
      const now = new Date().toISOString();
      if (summary) note(spaceId, taskId, worker, own.claim, summary);
      recordHistory(taskId, actor, 'submitted', null, prUrl, meta);
      const review = reviewStatusOf(getStatuses(spaceId));
      // Its agent may have moved it to done itself: it is not taken back to review.
      if (review && getTask(spaceId, taskId).category !== 'done') moveTask(spaceId, taskId, review.id, { actor, actorMeta: meta });
      const last = { ...meta, ...(own.claim.branch && { branch: own.claim.branch }), claimedAt: own.claim.claimed_at, submittedAt: now, pr: pullRequestOf(prUrl) };
      stmts.setLast.run(JSON.stringify(last), prUrl, now, taskId);
      stmts.drop.run(taskId);
      return { task: getTask(spaceId, taskId) };
    })();
  }

  /**
   * Let go of an issue without handing it in: it is to do again. By the agent that holds it,
   * or by a person, who may free one that nobody answers.
   */
  function release(spaceId, taskId, { actor, worker = null, reason = null }) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      let held = liveClaim(taskId);
      if (worker) {
        const own = ownClaim(taskId, worker);
        if (own.error) return { error: own.error };
        held = own.claim;
      } else if (!held) {
        return fail('NOT_CLAIMED', 'Nobody has this issue.');
      }
      const meta = worker ? withMeta(held, worker) : null;
      stmts.drop.run(taskId);
      recordHistory(taskId, actor, 'released', `${harnessLabel(held.harness)} · ${held.member_name}`, reason && short(reason), meta);
      returnToTodo(spaceId, getTask(spaceId, taskId), { actor, actorMeta: meta });
      return { task: getTask(spaceId, taskId) };
    })();
  }

  return { claim, progress, block, unblock, asked, answered, submit, release, renewClaim, expireClaims, endClaimOnMove };
}

module.exports = { createClaims, leaseMs, pullRequestOf };
