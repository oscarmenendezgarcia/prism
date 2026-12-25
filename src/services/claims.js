/**
 * Prism — who is working on an issue: the claim an external agent holds, as a lease.
 *
 * One claim per issue, working or blocked. Any request of the agent that holds it renews it,
 * whatever the request is about, and one that went quiet for the lease is nobody's: it is
 * removed the next time someone looks, the issue is to do again, and the history says so.
 * Nothing runs on a timer. A blocked claim does not expire: what the agent waits for, someone or
 * something, may take hours; a person can still release it. Its next progress note puts it back to work,
 * also with another key: an agent is its member, its harness and its name (accounts.js), not its token.
 * Whom it waits for, and whom a review waits for, is in waits.js.
 *
 * Moving the issue to done ends the claim too: by its agent, the work is handed in, with a pull
 * request or without. Someone else moving it to done or to do ends it as well. What is done
 * stays done, however the claim on it ends.
 *
 * Every call answers `{ task }` or `{ error: { code, message, worker? } }`.
 */

'use strict';

const { workerSnapshot, harnessLabel } = require('../utils/workerHarnesses');
const { harnessOfIssue } = require('../utils/agents');
const { asSystem } = require('../utils/requestActor');
const { leaseMs } = require('../utils/lease');
const { PROCESS } = require('../utils/teammates');
const { asSide, short } = require('./waits');

const fail = (code, message, extra) => ({ error: { code, message, ...extra } });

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
 * @param {Function} deps.recordHistory
 * @param {ReturnType<import('./waits').createWaits>} deps.waits
 */
function createClaims({ db, getTask, getStatuses, moveTask, updateTask, recordHistory, waits }) {
  const stmts = {
    get:      db.prepare('SELECT * FROM task_claims WHERE task_id = ?'),
    expired:  db.prepare("SELECT * FROM task_claims WHERE expires_at <= ? AND state != 'blocked'"),
    insert:   db.prepare(`
      INSERT INTO task_claims (task_id, space_id, token_id, member_id, member_name, harness, label, model, branch, client, state, claimed_at, last_seen_at, expires_at, auto_assigned)
      VALUES (@taskId, @spaceId, @tokenId, @memberId, @memberName, @harness, @label, @model, @branch, @client, 'working', @now, @now, @expiresAt, @autoAssigned)`),
    setToken: db.prepare('UPDATE task_claims SET token_id = ? WHERE task_id = ?'),
    drop:     db.prepare('DELETE FROM task_claims WHERE task_id = ?'),
    renew:    db.prepare("UPDATE task_claims SET last_seen_at = ?, expires_at = ? WHERE token_id = ? AND (expires_at > ? OR state = 'blocked')"),
    details:  db.prepare('UPDATE task_claims SET model = COALESCE(?, model), branch = COALESCE(?, branch), last_seen_at = ?, expires_at = ? WHERE task_id = ?'),
    setState: db.prepare('UPDATE task_claims SET state = ?, block_reason = ?, last_seen_at = ?, expires_at = ? WHERE task_id = ?'),
    progressed: db.prepare(`UPDATE task_claims SET state = 'working', block_reason = NULL, last_progress_text = ?, last_progress_at = ?,
      last_seen_at = ?, expires_at = ? WHERE task_id = ?`),
    openDeps: db.prepare(`SELECT COUNT(*) AS n FROM tasks WHERE column != 'done' AND id IN (SELECT value FROM json_each(?))`),
    setLast:  db.prepare('UPDATE tasks SET last_worker = ?, pr_url = COALESCE(?, pr_url), updated_at = ? WHERE id = ?'),
    inSpace:  db.prepare('SELECT 1 FROM tasks WHERE space_id = ? AND id = ?'),
  };

  /** What a call on an issue answers when the issue is not in the space of its address. */
  const notInSpace = (spaceId, taskId) => (stmts.inSpace.get(spaceId, taskId) ? null : fail('TASK_NOT_FOUND', `Task with id '${taskId}' not found`));

  const times = () => {
    const now = Date.now();
    return { nowMs: now, now: new Date(now).toISOString(), expiresAt: new Date(now + leaseMs()).toISOString() };
  };

  /** End a claim, and with it whatever its agent had asked. Whether there was one. */
  function drop(taskId) {
    waits.endWithClaim(taskId);
    return stmts.drop.run(taskId).changes > 0;
  }

  /** Whoever holds a claim, as a worker, with what they said of themselves. */
  const workerOfClaim = (claim) => workerSnapshot({
    harness: claim.harness, member: { id: claim.member_id, name: claim.member_name }, model: claim.model, label: claim.label,
  });

  /** Whether a claim is still held: a blocked one is, however long it waits. */
  const isAlive = (claim) => claim.state === 'blocked' || Date.parse(claim.expires_at) > Date.now();

  /** Whether a claim is of this agent: taken with this key or, while it waits, with another of its own. */
  const isOf = (claim, worker) => claim.token_id === worker.tokenId || (claim.state === 'blocked'
    && claim.member_id === worker.member.id && claim.harness === worker.harness && claim.label === (worker.label ?? null));

  /** The claim of an issue, if it is alive. A dead one is removed, and the history says so. */
  function liveClaim(taskId) {
    const claim = stmts.get.get(taskId);
    if (!claim) return null;
    if (isAlive(claim)) return claim;
    expire(claim);
    return null;
  }

  /** Back to the first to do status of its space, as an issue nobody works on. What is done stays done. */
  function returnToTodo(spaceId, task, by) {
    const todo = getStatuses(spaceId).find((s) => s.category === 'todo');
    if (todo && task.category === 'in-progress') moveTask(spaceId, task.id, todo.id, by);
  }

  /**
   * A claim that went quiet ends: the issue is to do again, and unassigned if the claim had
   * assigned it and nobody changed that. One already done or in review waits for no agent: it
   * stays as it is.
   */
  function expire(claim) {
    asSystem(() => expireNow(claim));
  }

  function expireNow(claim) {
    if (!drop(claim.task_id)) return;
    recordHistory(claim.task_id, 'Prism', 'expired', `${harnessLabel(claim.harness)} · ${claim.member_name}`, null, workerOfClaim(claim));
    const task = getTask(claim.space_id, claim.task_id);
    if (!task || isWorkOver(task, getStatuses(claim.space_id))) return;
    if (claim.auto_assigned === 1 && task.assigned === claim.member_name) {
      updateTask(claim.space_id, claim.task_id, { assigned: undefined, updatedAt: new Date().toISOString() }, { actor: 'Prism' });
    }
    returnToTodo(claim.space_id, task, { actor: 'Prism' });
  }

  /** Remove every claim that went quiet. Cheap enough to run before a list is read. */
  function expireClaims() {
    const dead = stmts.expired.all(new Date().toISOString());
    if (dead.length === 0) return 0;
    db.transaction(() => dead.forEach((claim) => expire(claim)))();
    return dead.length;
  }

  /**
   * The issue was moved to done or to do. Whoever moved it decided it is finished, or not to be
   * worked on now, so the claim ends. The agent that holds it hands it in by moving it to done,
   * and keeps it when it moves it to to do.
   *
   * @param {{ actor?: string, actorMeta?: object|null }} by - Who moved it, with the worker if it was an agent.
   */
  function endClaimOnMove(taskId, category, { actor, actorMeta } = {}) {
    if (category !== 'done' && category !== 'todo') return;
    const held = stmts.get.get(taskId);
    if (!held) return;
    if (!isAlive(held)) {
      expire(held);
      return;
    }
    if (actorMeta && isOf(held, actorMeta)) {
      if (category === 'done') handIn(held, { actor, meta: withMeta(held, actorMeta) });
      return;
    }
    drop(taskId);
    recordHistory(taskId, actor, 'released', `${harnessLabel(held.harness)} · ${held.member_name}`, 'moved', actorMeta);
  }

  /**
   * Any request of an agent keeps every issue it holds: an agent busy compiling or reviewing
   * for one issue is still alive for the others. One that already expired stays expired.
   * Answers how many claims it renewed.
   */
  function renewClaims(tokenId) {
    const { now, expiresAt } = times();
    return stmts.renew.run(now, expiresAt, tokenId, now).changes;
  }

  /** The claim of the worker, or what to answer if there is none for it. It goes on under the key the worker calls with. */
  function ownClaim(taskId, worker) {
    const claim = liveClaim(taskId);
    if (!claim) return { error: fail('NOT_CLAIMED', 'Nobody has this issue. Claim it first: a claim ends when the issue is handed in or moved to done, or for lack of signs of life.').error };
    if (!isOf(claim, worker)) {
      return { error: fail('CLAIMED', `${harnessLabel(claim.harness)} · ${claim.member_name} has this issue.`, { worker: workerOfClaim(claim) }).error };
    }
    stmts.setToken.run(worker.tokenId, taskId);
    return { claim };
  }

  const withMeta = (claim, worker) => workerSnapshot({ ...worker, model: claim.model });

  const reviewStatusOf = (statuses) => statuses.find((s) => s.id === 'in-review')
    ?? statuses.find((s) => s.category === 'in-progress' && /review|revisi/i.test(s.name));

  const workingStatusOf = (statuses) => statuses.find((s) => s.category === 'in-progress' && s.id !== reviewStatusOf(statuses)?.id);

  /** Whether an issue waits for no agent: it is done, or in review. */
  const isWorkOver = (task, statuses) => task.category === 'done' || task.statusId === reviewStatusOf(statuses)?.id
    || waits.get(task.id)?.kind === 'review';

  function claimProblem(task, statuses, worker) {
    if (task.type === 'epic') return 'An epic is not worked on: claim one of its issues.';
    if (task.agentsAllowed === false) return 'Agents are not allowed on this issue.';
    const forHarness = harnessOfIssue(task.assigned);
    if (forHarness && forHarness.id !== worker.harness) return `This issue is for ${forHarness.label}.`;
    if (isWorkOver(task, statuses)) return 'This issue is no longer open for work.';
    const sentBack = waits.sentBackProblem(task.id, worker);
    if (sentBack) return sentBack;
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
        const own = ownClaim(taskId, worker);
        if (own.error) return { error: own.error };
        stmts.details.run(model ?? null, branch ?? null, now, expiresAt, taskId);
        return { task: getTask(spaceId, taskId) };
      }
      const statuses = getStatuses(spaceId);
      const problem = claimProblem(task, statuses, worker);
      if (problem) return fail('NOT_CLAIMABLE', problem);

      stmts.insert.run({
        taskId, spaceId, tokenId: worker.tokenId, memberId: worker.member.id, memberName: worker.member.name,
        harness: worker.harness, label: worker.label ?? null, model: model ?? null, branch: branch ?? null, client: client ?? null,
        now, expiresAt, autoAssigned: task.assigned ? 0 : 1,
      });
      const actor = worker.member.name;
      const meta = workerSnapshot({ ...worker, model });
      recordHistory(taskId, actor, 'claimed', null, `${harnessLabel(worker.harness)} · ${actor}`, meta);
      waits.endOnClaim(taskId);
      const working = workingStatusOf(statuses);
      if (working && task.category !== 'in-progress') moveTask(spaceId, taskId, working.id, { actor, actorMeta: meta });
      if (!task.assigned) updateTask(spaceId, taskId, { assigned: actor, updatedAt: now }, { actor, actorMeta: meta });
      return { task: getTask(spaceId, taskId) };
    })();
  }

  /** What the agent that holds an issue says, kept as a comment on it. */
  const comment = (spaceId, taskId, worker, claim, text) => waits.comment(spaceId, taskId, { ...worker.member, worker: withMeta(claim, worker) }, text);

  /** A note on how it goes. A blocked agent is working again after one. */
  function progress(spaceId, taskId, worker, text) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const own = ownClaim(taskId, worker);
      if (own.error) return { error: own.error };
      const { now, expiresAt } = times();
      stmts.progressed.run(short(text), now, now, expiresAt, taskId);
      waits.endWithClaim(taskId);
      comment(spaceId, taskId, worker, own.claim, text);
      recordHistory(taskId, worker.member.name, 'progress', null, short(text), withMeta(own.claim, worker));
      return { task: getTask(spaceId, taskId) };
    })();
  }

  /**
   * The agent cannot go on without someone: whom it names, or any person, who can also answer it
   * in the agent's own harness. It may ask several, and goes on with all their answers. Or, for PROCESS (teammates.js), until something finishes.
   *
   * @param {{ reason: string, waitsFor?: { id: string|null, name: string }|null }} question
   */
  function block(spaceId, taskId, worker, { reason, waitsFor = null }) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const own = ownClaim(taskId, worker);
      if (own.error) return { error: own.error };
      const { now, expiresAt } = times();
      stmts.setState.run('blocked', reason, now, expiresAt, taskId);
      if (waitsFor === PROCESS) waits.waitForProcess(taskId, { from: asSide(worker.member, worker), text: reason });
      else waits.ask(spaceId, taskId, { ...worker.member, worker: withMeta(own.claim, worker) }, { text: reason, member: waitsFor });
      recordHistory(taskId, worker.member.name, 'blocked', waitsFor?.name ?? null, short(reason), withMeta(own.claim, worker));
      return { task: getTask(spaceId, taskId) };
    })();
  }

  /** The claim ends with its work done: who did it stays with the issue, and the pull request if there is one. */
  function handIn(claim, { actor, meta, prUrl = null }) {
    const now = new Date().toISOString();
    const last = {
      ...meta, ...(claim.branch && { branch: claim.branch }), claimedAt: claim.claimed_at, submittedAt: now,
      ...(prUrl && { pr: pullRequestOf(prUrl) }),
    };
    stmts.setLast.run(JSON.stringify(last), prUrl, now, claim.task_id);
    drop(claim.task_id);
    recordHistory(claim.task_id, actor, 'submitted', null, prUrl, meta);
  }

  /** In review, in the hands of someone. A space without that status keeps it in progress. */
  function putInReview(spaceId, taskId, { reviewer, from, text, actor, meta = null }) {
    const statuses = getStatuses(spaceId);
    moveTask(spaceId, taskId, (reviewStatusOf(statuses) ?? workingStatusOf(statuses)).id, { actor, actorMeta: meta });
    waits.set(taskId, 'review', { member: reviewer, from, text });
    recordHistory(taskId, actor, 'review-asked', null, reviewer.name, meta);
    return { task: getTask(spaceId, taskId) };
  }

  /**
   * Hand in the work. With a reviewer, the issue waits for them in review. One asked before who has
   * not approved it stays the reviewer: only a person gives the review to someone else, because an
   * agent that could would choose who approves it. With nobody to ask, a pull request takes it to review
   * if the space has such a status; and with neither there is nothing to merge or approve, and it is done.
   *
   * @param {{ prUrl?: string, summary?: string, reviewer?: { id: string, name: string } }} work
   */
  function submit(spaceId, taskId, worker, { prUrl, summary, reviewer }) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const due = waits.dueReviewer(taskId, { id: worker.member.id, worker });
      if (due && reviewer && reviewer.id !== due.id) {
        return fail('REVIEWER_KEPT', `${due.name} is the reviewer of this issue, and only a person can change that. Nothing was done. Hand it in without a reviewer, and it goes to ${due.name}; if it is meant for someone else, say who in the summary, and a person can change it.`);
      }
      const own = ownClaim(taskId, worker);
      if (own.error) return { error: own.error };
      const meta = withMeta(own.claim, worker);
      const actor = worker.member.name;
      if (summary) comment(spaceId, taskId, worker, own.claim, summary);
      handIn(own.claim, { actor, meta, prUrl });
      const approver = due ?? reviewer;
      if (approver) return putInReview(spaceId, taskId, { reviewer: approver, from: asSide(worker.member, worker), text: summary, actor, meta });
      const statuses = getStatuses(spaceId);
      const next = prUrl ? reviewStatusOf(statuses) : statuses.find((s) => s.category === 'done');
      if (next && getTask(spaceId, taskId).category !== 'done') moveTask(spaceId, taskId, next.id, { actor, actorMeta: meta });
      return { task: getTask(spaceId, taskId) };
    })();
  }

  /**
   * A person asks for the review of an issue no agent holds. One that already waits for a review
   * is only given to someone else by who asked for it or by who may approve it. The
   * work is of whoever delivered it, the agent if it was one, if it was in review, and of who asks if not.
   *
   * @param {{ member: { id: string, name: string }, reviewer: { id: string, name: string }, summary?: string }} work
   */
  function askReview(spaceId, taskId, { member, reviewer, summary }) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const held = liveClaim(taskId);
      if (held) return fail('CLAIMED', `${harnessLabel(held.harness)} · ${held.member_name} has this issue, and hands it in.`, { worker: workerOfClaim(held) });
      const task = getTask(spaceId, taskId);
      if (task.type === 'epic' || task.category === 'done') return fail('NOT_REVIEWABLE', task.type === 'epic' ? 'An epic is not reviewed: its issues are.' : 'This issue is already done.');
      const { waitingFor, lastWorker } = task;
      const problem = waitingFor?.from.id !== member.id && waits.approvalProblem(taskId, member);
      if (problem) return fail(problem.code, problem.message);
      const delivered = isWorkOver(task, getStatuses(spaceId)) ? waitingFor?.from ?? (lastWorker && asSide(lastWorker.member, lastWorker)) : null;
      if (summary) waits.comment(spaceId, taskId, member, summary);
      return putInReview(spaceId, taskId, { reviewer, from: delivered ?? asSide(member), text: summary ?? waitingFor?.text, actor: member.name });
    })();
  }

  /**
   * Let go of an issue without handing it in: it is to do again, unless it is done. By the
   * agent that holds it, or by a person, who may free one that nobody answers, or that was sent
   * back to an agent and only it could take.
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
        const fixer = waits.release(taskId);
        if (!fixer) return fail('NOT_CLAIMED', 'Nobody has this issue.');
        recordHistory(taskId, actor, 'released', fixer, reason && short(reason));
        return { task: getTask(spaceId, taskId) };
      }
      const meta = worker ? withMeta(held, worker) : null;
      drop(taskId);
      recordHistory(taskId, actor, 'released', `${harnessLabel(held.harness)} · ${held.member_name}`, reason && short(reason), meta);
      returnToTodo(spaceId, getTask(spaceId, taskId), { actor, actorMeta: meta });
      return { task: getTask(spaceId, taskId) };
    })();
  }

  return { claim, progress, block, submit, askReview, release, renewClaims, expireClaims, endClaimOnMove };
}

module.exports = { createClaims, pullRequestOf };
