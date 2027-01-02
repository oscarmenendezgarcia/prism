/**
 * Prism — who is working on an issue: the claim an external agent holds, as a lease.
 *
 * One claim per issue, working or blocked. Any request of the agent that holds it renews it,
 * whatever the request is about. One that nobody renewed for the lease is quiet: the issue stays where
 * it is and is still its agent's, which goes on with its next request, but another agent may take it.
 * Whoever lost it that way is told while someone else has the issue (listLost), and on its next call
 * about it. Nothing runs on a timer: quiet is read from the dates. A blocked claim is never quiet: what
 * the agent waits for, someone or something, may take hours; a person can still release it. Its next
 * progress note puts it back to work. A quiet or blocked claim also goes on with another key: an agent
 * is its member, its harness and its name (accounts.js), not its token. With no key left it ends, and
 * the issue is to do again.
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
const { leaseMs, isQuiet } = require('../utils/lease');
const { PROCESS } = require('../utils/teammates');
const { agentParams, asSide, short } = require('./waits');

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
    // Without accounts there are no keys: those claims are of nobody known.
    keyless:  db.prepare("SELECT * FROM task_claims WHERE token_id NOT LIKE 'local:%' AND token_id NOT IN (SELECT id FROM api_tokens)"),
    insert:   db.prepare(`
      INSERT INTO task_claims (task_id, space_id, token_id, member_id, member_name, harness, label, model, branch, client, state, claimed_at, last_seen_at, expires_at, auto_assigned, taken_from)
      VALUES (@taskId, @spaceId, @tokenId, @memberId, @memberName, @harness, @label, @model, @branch, @client, 'working', @now, @now, @expiresAt, @autoAssigned, @takenFrom)`),
    setToken: db.prepare('UPDATE task_claims SET token_id = ? WHERE task_id = ?'),
    drop:     db.prepare('DELETE FROM task_claims WHERE task_id = ?'),
    renew:    db.prepare('UPDATE task_claims SET last_seen_at = ?, expires_at = ? WHERE token_id = ?'),
    details:  db.prepare('UPDATE task_claims SET model = COALESCE(?, model), branch = COALESCE(?, branch), last_seen_at = ?, expires_at = ? WHERE task_id = ?'),
    setState: db.prepare('UPDATE task_claims SET state = ?, block_reason = ?, last_seen_at = ?, expires_at = ? WHERE task_id = ?'),
    progressed: db.prepare(`UPDATE task_claims SET state = 'working', block_reason = NULL, last_progress_text = ?, last_progress_at = ?,
      last_seen_at = ?, expires_at = ? WHERE task_id = ?`),
    openDeps: db.prepare(`SELECT COUNT(*) AS n FROM tasks WHERE column != 'done' AND id IN (SELECT value FROM json_each(?))`),
    setLast:  db.prepare('UPDATE tasks SET last_worker = ?, pr_url = COALESCE(?, pr_url), updated_at = ? WHERE id = ?'),
    inSpace:  db.prepare('SELECT 1 FROM tasks WHERE space_id = ? AND id = ?'),
    rename: [
      'UPDATE task_claims SET label = @to WHERE member_id = @userId AND harness = @harness AND label IS @from',
      `UPDATE tasks SET last_worker = json_set(last_worker, '$.label', @to)
        WHERE last_worker ->> '$.member.id' = @userId AND last_worker ->> 'harness' = @harness AND last_worker ->> 'label' IS @from`,
      `UPDATE task_claims SET taken_from = (SELECT json_group_array(CASE
          WHEN p.value ->> 'memberId' = @userId AND p.value ->> 'harness' = @harness AND p.value ->> 'label' IS @from
          THEN json_set(p.value, '$.label', @to) ELSE json(p.value) END) FROM json_each(taken_from) p)
        WHERE taken_from IS NOT NULL`,
    ].map((sql) => db.prepare(sql)),
    lost:     db.prepare(`
      SELECT tc.*, t.title, t.number, s.key AS space_key, s.name AS space_name
      FROM task_claims tc JOIN tasks t ON t.id = tc.task_id JOIN spaces s ON s.id = tc.space_id
      WHERE tc.space_id IN (SELECT value FROM json_each(@spaceIds)) AND EXISTS (SELECT 1 FROM json_each(tc.taken_from) p
        WHERE p.value ->> 'memberId' = @memberId AND p.value ->> 'harness' = @harness AND p.value ->> 'label' IS @label)
      ORDER BY tc.claimed_at`),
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

  /** The agent of a claim, as the other side of what waits is told (waits.js). */
  const agentNamed = ({ harness, label }) => ({ harness, harnessLabel: harnessLabel(harness), label, name: harnessLabel(harness) });

  /** «Codex · Pam», of a claim. */
  const nameOfClaim = (claim) => `${harnessLabel(claim.harness)} · ${claim.member_name}`;

  /** Who holds a claim, by what makes it the same agent with any key. */
  const agentOf = (claim) => ({ memberId: claim.member_id, harness: claim.harness, label: claim.label });
  const isSameAgent = (agent, worker) => agent.memberId === worker.member.id && agent.harness === worker.harness && agent.label === (worker.label ?? null);

  /** Whether a claim is of this agent: taken with this key or, while it waits or is quiet, with another of its own. */
  const isOf = (claim, worker) => claim.token_id === worker.tokenId
    || ((claim.state === 'blocked' || isQuiet(claim)) && isSameAgent(agentOf(claim), worker));

  /** The agents that lost an issue while they were quiet, to whoever has it now: the last one, last. */
  const losersOf = (claim) => JSON.parse(claim.taken_from ?? '[]');

  /** Those, when this worker takes a quiet claim over. It is not one of them any more if it was. */
  const losersTo = (worker, quiet) => [
    ...losersOf(quiet), { ...agentOf(quiet), name: quiet.member_name, branch: quiet.branch, lastSeenAt: quiet.last_seen_at },
  ].filter((agent) => !isSameAgent(agent, worker));

  /** What an agent that lost an issue is told. */
  const lostText = (claim) => `${nameOfClaim(claim)} took this issue while you were quiet: it is not yours any more. Stop working on it, and leave a comment with what they need to know, such as where your changes are.`;

  /** Back to the first to do status of its space, as an issue nobody works on. What is done stays done. */
  function returnToTodo(spaceId, task, by) {
    const todo = getStatuses(spaceId).find((s) => s.category === 'todo');
    if (todo && task.category === 'in-progress') moveTask(spaceId, task.id, todo.id, by);
  }

  /** Whether an issue is assigned to a member only because their agent claimed it. */
  const assignedByClaim = (claim, task) => claim.auto_assigned === 1 && task.assigned === claim.member_name;

  /**
   * The key of an agent is gone and it has no other: it cannot come back, so its claim ends. The
   * issue is to do again, and unassigned if the claim had assigned it and nobody changed that. One
   * already done or in review waits for no agent: it stays as it is.
   */
  function endKeyless(claim) {
    drop(claim.task_id);
    recordHistory(claim.task_id, 'Prism', 'released', nameOfClaim(claim), 'no-token', workerOfClaim(claim));
    const task = getTask(claim.space_id, claim.task_id);
    if (isWorkOver(task, getStatuses(claim.space_id))) return;
    if (assignedByClaim(claim, task)) {
      updateTask(claim.space_id, claim.task_id, { assigned: undefined, updatedAt: new Date().toISOString() }, { actor: 'Prism' });
    }
    returnToTodo(claim.space_id, task, { actor: 'Prism' });
  }

  /** End every claim whose key was deleted. For whoever deletes keys (accounts.js). */
  const endKeylessClaims = () => asSystem(() => stmts.keyless.all().forEach(endKeyless));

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
    if (actorMeta && isOf(held, actorMeta)) {
      if (category === 'done') handIn(held, { actor, meta: withMeta(held, actorMeta) });
      return;
    }
    drop(taskId);
    recordHistory(taskId, actor, 'released', nameOfClaim(held), 'moved', actorMeta);
  }

  /**
   * Any request of an agent keeps every issue it holds: an agent busy compiling or reviewing
   * for one issue is still alive for the others. One that was quiet is not any more.
   * Answers how many claims it renewed.
   */
  function renewClaims(tokenId) {
    const { now, expiresAt } = times();
    return stmts.renew.run(now, expiresAt, tokenId).changes;
  }

  /** The claim of the worker, or what to answer if there is none for it. It goes on under the key the worker calls with. */
  function ownClaim(taskId, worker) {
    const claim = stmts.get.get(taskId);
    if (!claim) return fail('NOT_CLAIMED', 'Nobody has this issue. If it was yours, a person released or moved it, or another agent took it while you were quiet and has finished: read it before you go on. To work on it, claim it first.');
    if (!isOf(claim, worker)) {
      const wasTheirs = losersOf(claim).some((agent) => isSameAgent(agent, worker));
      return fail('CLAIMED', wasTheirs ? lostText(claim) : `${nameOfClaim(claim)} has this issue.`, { worker: workerOfClaim(claim) });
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
   * Take an issue. The same agent taking it again renews it. From an agent that went quiet, it is
   * taken over, and that agent is told.
   *
   * @param {{ model?: string, branch?: string, client?: string }} details
   */
  function claim(spaceId, taskId, worker, { model, branch, client } = {}) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const held = stmts.get.get(taskId);
      const task = getTask(spaceId, taskId);
      const { now, expiresAt } = times();
      const quiet = held && !isOf(held, worker) && isQuiet(held) ? held : null;
      if (held && !quiet) {
        const own = ownClaim(taskId, worker);
        if (own.error) return { error: own.error };
        stmts.details.run(model ?? null, branch ?? null, now, expiresAt, taskId);
        return { task: getTask(spaceId, taskId) };
      }
      const statuses = getStatuses(spaceId);
      const problem = claimProblem(task, statuses, worker);
      if (problem) return fail('NOT_CLAIMABLE', problem);

      if (quiet) drop(taskId);
      const assigns = !task.assigned || (quiet && assignedByClaim(quiet, task));
      stmts.insert.run({
        taskId, spaceId, tokenId: worker.tokenId, memberId: worker.member.id, memberName: worker.member.name,
        harness: worker.harness, label: worker.label ?? null, model: model ?? null, branch: branch ?? null, client: client ?? null,
        now, expiresAt, autoAssigned: assigns ? 1 : 0, takenFrom: quiet && JSON.stringify(losersTo(worker, quiet)),
      });
      const actor = worker.member.name;
      const meta = workerSnapshot({ ...worker, model });
      recordHistory(taskId, actor, 'claimed', quiet && nameOfClaim(quiet), `${harnessLabel(worker.harness)} · ${actor}`, meta);
      waits.endOnClaim(taskId);
      const working = workingStatusOf(statuses);
      if (working && task.category !== 'in-progress') moveTask(spaceId, taskId, working.id, { actor, actorMeta: meta });
      if (assigns && task.assigned !== actor) updateTask(spaceId, taskId, { assigned: actor, updatedAt: now }, { actor, actorMeta: meta });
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
   * @param {{ reason: string, waitsFor?: { id: string|null, name: string }|null, options?: string[] }} question - With
   *   the answers it proposes, if any.
   */
  function block(spaceId, taskId, worker, { reason, waitsFor = null, options }) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const own = ownClaim(taskId, worker);
      if (own.error) return { error: own.error };
      const { now, expiresAt } = times();
      stmts.setState.run('blocked', reason, now, expiresAt, taskId);
      if (waitsFor === PROCESS) waits.waitForProcess(taskId, { from: asSide(worker.member, worker), text: reason });
      else waits.ask(spaceId, taskId, { ...worker.member, worker: withMeta(own.claim, worker) }, { text: reason, member: waitsFor, options });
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
   * A person asks for the review of an issue no agent holds, or whose agent is quiet, which loses
   * it. One that already waits for a review is only given to someone else by who asked for it or by
   * who may approve it. The work is of whoever delivered it, the agent if it was one, if it was in
   * review, and of who asks if not.
   *
   * @param {{ member: { id: string, name: string }, reviewer: { id: string, name: string }, summary?: string }} work
   */
  function askReview(spaceId, taskId, { member, reviewer, summary }) {
    return db.transaction(() => {
      const missing = notInSpace(spaceId, taskId);
      if (missing) return missing;
      const held = stmts.get.get(taskId);
      if (held && !isQuiet(held)) return fail('CLAIMED', `${nameOfClaim(held)} has this issue, and hands it in.`, { worker: workerOfClaim(held) });
      const task = getTask(spaceId, taskId);
      if (task.type === 'epic' || task.category === 'done') return fail('NOT_REVIEWABLE', task.type === 'epic' ? 'An epic is not reviewed: its issues are.' : 'This issue is already done.');
      const { waitingFor, lastWorker } = task;
      const problem = waitingFor?.from.id !== member.id && waits.approvalProblem(taskId, member);
      if (problem) return fail(problem.code, problem.message);
      const delivered = isWorkOver(task, getStatuses(spaceId)) ? waitingFor?.from ?? (lastWorker && asSide(lastWorker.member, lastWorker)) : null;
      if (held) {
        drop(taskId);
        recordHistory(taskId, member.name, 'released', nameOfClaim(held), null);
      }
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
      let held = stmts.get.get(taskId);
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
      recordHistory(taskId, actor, 'released', nameOfClaim(held), reason && short(reason), meta);
      returnToTodo(spaceId, getTask(spaceId, taskId), { actor, actorMeta: meta });
      return { task: getTask(spaceId, taskId) };
    })();
  }

  /**
   * The issues an agent lost while it was quiet, to one that has them now. Like what waits for
   * it (waits.listFor), because it has to know as soon as it calls: two would do the same work.
   *
   * @param {{ worker: object, spaceIds: string[] }} who
   */
  const listLost = ({ worker, spaceIds }) => stmts.lost
    .all({ ...agentParams(worker), spaceIds: JSON.stringify(spaceIds) })
    .map((claim) => ({
      id: claim.task_id, key: `${claim.space_key}-${claim.number}`, title: claim.title, spaceId: claim.space_id, spaceName: claim.space_name,
      kind: 'lost', member: asSide(worker.member, worker), from: { id: claim.member_id, name: claim.member_name, agent: agentNamed(claim) },
      text: lostText(claim), since: claim.claimed_at,
    }));

  /** What is kept of an agent that now has another name: what it holds, what it did last and what it lost. */
  function renameAgent(agent) {
    for (const rename of stmts.rename) rename.run(agent);
  }

  return { claim, progress, block, submit, askReview, release, renewClaims, renameAgent, endKeylessClaims, endClaimOnMove, listLost };
}

module.exports = { createClaims, pullRequestOf };
