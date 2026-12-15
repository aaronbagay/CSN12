/**
 * Cases: TC-WP-01..09, 11, 13..17
 * PlanService, lock/finalize guards, midnight maintenance.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   plan.generateWeekPlan(weekId): Promise<Task[]>      all tactic tasks of that week after generation (idempotent)
 *   plan.listWeekTasks(weekId): Promise<Task[]>
 *   plan.lockWeek(weekId), plan.autoLockDueWeeks()
 *   plan.addAdhocTask({ weekId, tacticId, title, dueDate? }): Promise<Task>
 *   plan.rescheduleTask(taskId, dueDate | null), plan.completeTask(id), plan.uncompleteTask(id), plan.deleteTask(id)
 *   review.saveWeeklyReview(weekId, { wentWell, wentPoorly, lessons, adjustments }), review.getWeeklyReview(weekId)
 *   maintenance.startMidnightTimer(): () => void       (returns a stop function; uses setTimeout)
 *   Task = { id; title; notes; dueDate; dueTime; status: 'open' | 'done'; completedAt; tacticId; weekId;
 *            addedAfterLock: boolean; blockEventId; parentId; listCalendarId }
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addGoalWithTactics, count, createC1, createTestApp, type TestApp } from '../support/testApp';
import { expectAppErrorAsync } from '../support/expectAppError';

let app: TestApp;
let c1: Awaited<ReturnType<typeof createC1>>;
let tactics: Awaited<ReturnType<typeof addGoalWithTactics>>['tactics'];
let goalId: string;

beforeEach(async () => {
  app = await createTestApp({ now: '2027-01-03T09:00' });
  c1 = await createC1(app);
  const g = await addGoalWithTactics(app, c1.cycle.id, [
    { title: 'A', weeklyTarget: 3, preferredDays: 'MO,WE,FR' },
    { title: 'B', weeklyTarget: 2 },
    { title: 'C', weeklyTarget: 1 },
  ]);
  tactics = g.tactics;
  goalId = g.goal.id;
  app.clock.set('2027-01-04T08:00');
  await app.s.maintenance.run(); // C1 active, W1 unlocked
});
afterEach(() => {
  vi.useRealTimers();
  app?.close();
});

const W1 = () => c1.week(1).id;
const tasksOf = <T extends { tacticId: string | null }>(all: T[], i: number) => all.filter((t) => t.tacticId === tactics[i].id);

describe('generation', () => {
  it('TC-WP-01: 6 tasks; A due Jan 4, 6, 8; B and C undated', async () => {
    const tasks = await app.s.plan.generateWeekPlan(W1());
    expect(tasks).toHaveLength(6);
    expect(tasksOf(tasks, 0).map((t) => t.dueDate).sort()).toEqual(['2027-01-04', '2027-01-06', '2027-01-08']);
    expect(tasksOf(tasks, 1).map((t) => t.dueDate)).toEqual([null, null]);
    expect(tasksOf(tasks, 2).map((t) => t.dueDate)).toEqual([null]);
    expect(tasks.every((t) => t.weekId === W1() && t.status === 'open' && !t.addedAfterLock)).toBe(true);
  });

  it('TC-WP-02: target 4 on TU,TH gives 2 dated (Tue, Thu) and 2 unscheduled', async () => {
    const extra = await app.s.goals.addTactic({ goalId, title: 'D', weeklyTarget: 4, preferredDays: 'TU,TH' });
    const tasks = (await app.s.plan.generateWeekPlan(W1())).filter((t) => t.tacticId === extra.id);
    expect(tasks.map((t) => t.dueDate).sort()).toEqual(['2027-01-05', '2027-01-07', null, null].sort());
  });

  it('TC-WP-03: generating twice still gives 6 tasks', async () => {
    await app.s.plan.generateWeekPlan(W1());
    expect(await app.s.plan.generateWeekPlan(W1())).toHaveLength(6);
    expect(await count(app, 'FROM tasks WHERE week_id = $1', [W1()])).toBe(6);
  });

  it('TC-WP-04: raising A 3 -> 4 before lock and regenerating gives 4 A tasks, not 7', async () => {
    await app.s.plan.generateWeekPlan(W1());
    await app.s.goals.updateTactic(tactics[0].id, { weeklyTarget: 4 });
    const tasks = await app.s.plan.generateWeekPlan(W1());
    expect(tasksOf(tasks, 0)).toHaveLength(4);
    expect(tasks).toHaveLength(7);
  });
});

describe('locking', () => {
  it('TC-WP-05: lockWeek sets plan_locked_at', async () => {
    await app.s.plan.lockWeek(W1());
    const w = (await app.s.cycles.listWeeks(c1.cycle.id)).find((x) => x.weekNo === 1)!;
    expect(w.planLockedAt).not.toBeNull();
  });

  it('TC-WP-06: auto-lock waits until the end of day 1', async () => {
    const locked = async (n: number) =>
      (await app.s.cycles.listWeeks(c1.cycle.id)).find((x) => x.weekNo === n)!.planLockedAt !== null;

    app.clock.set('2027-01-04T23:59');
    await app.s.plan.autoLockDueWeeks();
    expect(await locked(1)).toBe(false);

    app.clock.set('2027-01-05T00:00');
    await app.s.plan.autoLockDueWeeks();
    expect(await locked(1)).toBe(true);
    expect(await locked(2)).toBe(false);
  });
});

describe('after lock', () => {
  beforeEach(async () => {
    await app.s.goals.addTactic({ goalId, title: 'Tue', weeklyTarget: 1, preferredDays: 'TU' });
    await app.s.plan.generateWeekPlan(W1());
    await app.s.plan.lockWeek(W1());
  });

  it('TC-WP-07: deleting a tactic task is PLAN_LOCKED', async () => {
    const [task] = await app.s.plan.listWeekTasks(W1());
    await expectAppErrorAsync(app.s.plan.deleteTask(task.id), 'PLAN_LOCKED');
    expect(await count(app, 'FROM tasks WHERE id = $1 AND deleted_at IS NULL', [task.id])).toBe(1);
  });

  it('TC-WP-08: Tue -> Thu is fine; moving into next week is TASK_OUT_OF_WEEK', async () => {
    const tue = (await app.s.plan.listWeekTasks(W1())).find((t) => t.dueDate === '2027-01-05')!;
    await app.s.plan.rescheduleTask(tue.id, '2027-01-07');
    expect((await app.s.plan.listWeekTasks(W1())).find((t) => t.id === tue.id)!.dueDate).toBe('2027-01-07');

    await expectAppErrorAsync(app.s.plan.rescheduleTask(tue.id, '2027-01-12'), 'TASK_OUT_OF_WEEK');
    expect((await app.s.plan.listWeekTasks(W1())).find((t) => t.id === tue.id)!.dueDate).toBe('2027-01-07');
  });

  it('TC-WP-09: an ad hoc task is flagged and left out of planned (unless the setting is on)', async () => {
    const before = await app.s.scores.weekScore(W1());
    const adhoc = await app.s.plan.addAdhocTask({ weekId: W1(), tacticId: tactics[0].id, title: 'Extra' });
    expect(adhoc.addedAfterLock).toBe(true);
    expect((await app.s.scores.weekScore(W1())).planned).toBe(before.planned);

    await app.s.settings.set('count_adhoc_in_score', '1');
    expect((await app.s.scores.weekScore(W1())).planned).toBe(before.planned + 1);
  });
});

describe('TC-WP-11 weekly review', () => {
  it('saves all four fields and can be edited', async () => {
    const fields = { wentWell: 'w', wentPoorly: 'p', lessons: 'l', adjustments: 'a' };
    await app.s.review.saveWeeklyReview(W1(), fields);
    expect(await app.s.review.getWeeklyReview(W1())).toMatchObject(fields);

    await app.s.review.saveWeeklyReview(W1(), { ...fields, lessons: 'l2' });
    expect(await app.s.review.getWeeklyReview(W1())).toMatchObject({ ...fields, lessons: 'l2' });
    expect(await count(app, "FROM review_records WHERE week_id = $1 AND kind = 'weekly' AND deleted_at IS NULL", [W1()])).toBe(1);
  });
});

describe('past weeks are read-only (FR-WP-08)', () => {
  let doneId: string;
  let openId: string;

  beforeEach(async () => {
    const tasks = await app.s.plan.generateWeekPlan(W1());
    doneId = tasks[0].id;
    openId = tasks[1].id;
    await app.s.plan.completeTask(doneId);
    app.clock.set('2027-01-11T00:00');
    await app.s.maintenance.run(); // finalizes W1
  });

  it('TC-WP-13: completing or uncompleting a W1 task is WEEK_FINALIZED; score and snapshot unchanged', async () => {
    const score = await app.s.scores.weekScore(W1());
    const [snapshot] = await app.db.select('SELECT * FROM week_scores WHERE week_id = $1', [W1()]);

    await expectAppErrorAsync(app.s.plan.completeTask(openId), 'WEEK_FINALIZED');
    await expectAppErrorAsync(app.s.plan.uncompleteTask(doneId), 'WEEK_FINALIZED');

    expect(await app.s.scores.weekScore(W1())).toEqual(score);
    expect((await app.db.select('SELECT * FROM week_scores WHERE week_id = $1', [W1()]))[0]).toEqual(snapshot);
  });

  it('TC-WP-14: reschedule, delete and add ad hoc are each WEEK_FINALIZED', async () => {
    await expectAppErrorAsync(app.s.plan.rescheduleTask(openId, '2027-01-07'), 'WEEK_FINALIZED');
    await expectAppErrorAsync(app.s.plan.deleteTask(openId), 'WEEK_FINALIZED');
    await expectAppErrorAsync(
      app.s.plan.addAdhocTask({ weekId: W1(), tacticId: tactics[0].id, title: 'late' }),
      'WEEK_FINALIZED',
    );
  });

  it('the database trigger enforces it too', async () => {
    await expect(
      app.db.execute("UPDATE tasks SET status = 'done' WHERE id = $1", [openId]),
    ).rejects.toThrow(/WEEK_FINALIZED/);
  });

  it('TC-WP-15: weekly review and lag measurement stay editable until the cycle is closed', async () => {
    const lag = await app.s.goals.addLagIndicator({ goalId, name: 'W', unit: 'kg', baseline: 80, target: 70, direction: 'decrease' });
    const fields = { wentWell: 'w', wentPoorly: 'p', lessons: 'l', adjustments: 'a' };

    await app.s.review.saveWeeklyReview(W1(), fields);
    await app.s.goals.recordMeasurement({ lagIndicatorId: lag.id, weekNo: 1, value: 79 });

    app.clock.set('2027-03-29T08:00');
    await app.s.maintenance.run(); // review
    await app.s.review.saveGoalOutcome(goalId, { outcome: 'partial' });
    await app.s.review.closeCycle(c1.cycle.id);

    await expectAppErrorAsync(app.s.review.saveWeeklyReview(W1(), { ...fields, lessons: 'x' }), 'CYCLE_CLOSED');
    await expectAppErrorAsync(app.s.goals.recordMeasurement({ lagIndicatorId: lag.id, weekNo: 2, value: 78 }), 'CYCLE_CLOSED');
  });
});

describe('TC-WP-16 finalization happens exactly at midnight', () => {
  it('W1 is editable at 01-10 23:59 and finalized with a snapshot at 01-11 00:00', async () => {
    const [task] = await app.s.plan.generateWeekPlan(W1());

    app.clock.set('2027-01-10T23:59');
    await app.s.maintenance.run();
    await app.s.plan.completeTask(task.id); // still allowed
    expect(await count(app, 'FROM week_scores WHERE week_id = $1', [W1()])).toBe(0);

    app.clock.set('2027-01-11T00:00');
    await app.s.maintenance.run();
    expect(await count(app, 'FROM week_scores WHERE week_id = $1', [W1()])).toBe(1);
    expect((await app.s.cycles.listWeeks(c1.cycle.id)).find((w) => w.weekNo === 1)!.finalizedAt).not.toBeNull();
  });
});

describe('TC-WP-17 midnight timer (tray process, window never opened)', () => {
  it('runs maintenance when local midnight passes', async () => {
    await app.s.plan.generateWeekPlan(W1());
    app.clock.set('2027-01-10T23:59');
    await app.s.maintenance.run();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const stop = app.s.maintenance.startMidnightTimer();
    try {
      expect(await count(app, 'FROM week_scores WHERE week_id = $1', [W1()])).toBe(0);
      app.clock.set('2027-01-11T00:01');
      await vi.advanceTimersByTimeAsync(2 * 60_000);
      expect(await count(app, 'FROM week_scores WHERE week_id = $1', [W1()])).toBe(1);
    } finally {
      stop();
    }
  });
});
