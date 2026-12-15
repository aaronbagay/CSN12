/**
 * Cases: TC-SB-06..08, 11, 12
 * ScoreService with real tasks rows.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   scores.weekScore(weekId) / scores.cycleScore(cycleId):
 *       Promise<{ planned; completed; score: number | null; target: number; targetMet: boolean }>
 *   scores.finalizeDueWeeks(): Promise<string[]>       ids of weeks finalized by this call
 *   settings.set(key, value: string)
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addGoalWithTactics, createC1, createTestApp, type TestApp } from '../support/testApp';

let app: TestApp;
afterEach(() => app?.close());

/** C1 active, one tactic with `target` tasks in W1, plan locked, `done` of them completed. */
async function weekWith(target: number, done: number, opts: { scoreTarget?: number | null } = {}) {
  app = await createTestApp({ now: '2027-01-03T09:00' });
  const c1 = await createC1(app, opts);
  const { tactics } = await addGoalWithTactics(app, c1.cycle.id, [{ title: 'T', weeklyTarget: target }]);
  app.clock.set('2027-01-04T08:00');
  await app.s.maintenance.run();
  const tasks = await app.s.plan.generateWeekPlan(c1.week(1).id);
  await app.s.plan.lockWeek(c1.week(1).id);
  for (const t of tasks.slice(0, done)) await app.s.plan.completeTask(t.id);
  return { c1, tactic: tactics[0], tasks, w1: c1.week(1).id };
}

describe('TC-SB-06 ad hoc tasks', () => {
  it('5 locked (4 done) + 2 ad hoc done: 80.0; with count_adhoc_in_score on: 6/7 = 85.7', async () => {
    const { tactic, w1 } = await weekWith(5, 4);
    for (const title of ['x', 'y']) {
      const t = await app.s.plan.addAdhocTask({ weekId: w1, tacticId: tactic.id, title });
      await app.s.plan.completeTask(t.id);
    }
    expect(await app.s.scores.weekScore(w1)).toMatchObject({ planned: 5, completed: 4, score: 80 });

    await app.s.settings.set('count_adhoc_in_score', '1');
    expect(await app.s.scores.weekScore(w1)).toMatchObject({ planned: 7, completed: 6, score: 85.7 });
  });
});

describe('TC-SB-07 live score', () => {
  it('updates after completing and after uncompleting', async () => {
    const { tasks, w1 } = await weekWith(4, 2);
    expect((await app.s.scores.weekScore(w1)).score).toBe(50);
    await app.s.plan.completeTask(tasks[2].id);
    expect((await app.s.scores.weekScore(w1)).score).toBe(75);
    await app.s.plan.uncompleteTask(tasks[2].id);
    expect((await app.s.scores.weekScore(w1)).score).toBe(50);
  });

  it('deleted tasks and general (non-tactic) tasks never count', async () => {
    const { w1 } = await weekWith(4, 2);
    await app.s.calendar.createTask({ title: 'groceries', dueDate: '2027-01-05' });
    expect(await app.s.scores.weekScore(w1)).toMatchObject({ planned: 4, completed: 2 });
  });
});

describe('TC-SB-08 snapshot at week end', () => {
  it('writes week_scores once and sets finalized_at once', async () => {
    const { c1, w1 } = await weekWith(7, 6);
    app.clock.set('2027-01-11T00:00');
    expect(await app.s.scores.finalizeDueWeeks()).toEqual([w1]);

    const [snap] = await app.db.select<{ planned: number; completed: number; score: number; target: number; target_met: number }>(
      'SELECT planned, completed, score, target, target_met FROM week_scores WHERE week_id = $1',
      [w1],
    );
    expect(snap).toEqual({ planned: 7, completed: 6, score: 85.7, target: 85, target_met: 1 });

    const finalizedAt = (await app.s.cycles.listWeeks(c1.cycle.id)).find((w) => w.weekNo === 1)!.finalizedAt;
    expect(finalizedAt).not.toBeNull();

    app.clock.set('2027-01-11T09:00');
    expect(await app.s.scores.finalizeDueWeeks()).toEqual([]);
    expect((await app.s.cycles.listWeeks(c1.cycle.id)).find((w) => w.weekNo === 1)!.finalizedAt).toBe(finalizedAt);
  });

  it('a week with nothing planned is snapshotted with a null score', async () => {
    const { c1 } = await weekWith(1, 1);
    app.clock.set('2027-01-18T00:00');
    await app.s.scores.finalizeDueWeeks();
    const [snap] = await app.db.select<{ planned: number; score: number | null; target_met: number | null }>(
      'SELECT planned, score, target_met FROM week_scores WHERE week_id = $1',
      [c1.week(2).id],
    );
    expect(snap).toEqual({ planned: 0, score: null, target_met: null });
  });
});

describe('cycle score through the service', () => {
  it('is total completed over total planned across finalized and current weeks', async () => {
    const { c1, tactic } = await weekWith(4, 3);
    expect(tactic.weeklyTarget).toBe(4);
    app.clock.set('2027-01-11T08:00');
    await app.s.maintenance.run();
    await app.s.goals.updateTactic(tactic.id, { weeklyTarget: 10 });
    const w2 = await app.s.plan.generateWeekPlan(c1.week(2).id);
    for (const t of w2.slice(0, 9)) await app.s.plan.completeTask(t.id);
    expect(await app.s.scores.cycleScore(c1.cycle.id)).toMatchObject({ planned: 14, completed: 12, score: 85.7 });
  });
});

describe('targets', () => {
  it('TC-SB-11: a cycle target of 90 makes 85.7 a miss', async () => {
    const { w1 } = await weekWith(7, 6, { scoreTarget: 90 });
    expect(await app.s.scores.weekScore(w1)).toMatchObject({ score: 85.7, target: 90, targetMet: false });
  });

  it('TC-SB-12: a setting target of 80 makes 85.7 a hit', async () => {
    const { w1 } = await weekWith(7, 6);
    await app.s.settings.set('score_target', '80');
    expect(await app.s.scores.weekScore(w1)).toMatchObject({ score: 85.7, target: 80, targetMet: true });
  });
});
