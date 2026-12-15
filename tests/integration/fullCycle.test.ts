/**
 * Cases: M3 headless replay
 * draft -> active -> review -> closed over 12 weeks of tasks, scores, Week 13 review, next-cycle draft, on a fake clock (IMPLEMENTATION_PLAN S5 exit).
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * One goal, two tactics (3 + 2 = 5 tasks a week). Each week the user completes a known number of tasks;
 * the expected scores are worked out by hand below.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addGoalWithTactics, count, createC1, createTestApp, type TestApp } from '../support/testApp';
import { C1_WEEKS } from '../support/fixtures';

/** Tasks completed in weeks 1..12 (out of 5). */
const COMPLETED = [5, 4, 5, 3, 5, 5, 4, 5, 5, 2, 5, 5];
/** = COMPLETED / 5 * 100 */
const EXPECTED_WEEK_SCORES = [100, 80, 100, 60, 100, 100, 80, 100, 100, 40, 100, 100];
/** 53 of 60 = 88.333... -> 88.3 */
const EXPECTED_CYCLE_SCORE = 88.3;
/** Lag measured each week: 80 at baseline, 0.5 kg less each week -> 74 in week 12. */
const lagValue = (weekNo: number) => 80 - weekNo * 0.5;

/** Add days to a 'YYYY-MM-DD' without using src/ (test helpers stay independent of the code under test). */
const plusDays = (date: string, days: number) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

let app: TestApp;
let c1: Awaited<ReturnType<typeof createC1>>;
let goalId: string;
let lagId: string;

beforeAll(async () => {
  app = await createTestApp({ now: '2027-01-02T10:00' });
  c1 = await createC1(app);
  const g = await addGoalWithTactics(app, c1.cycle.id, [
    { title: 'Write', weeklyTarget: 3, preferredDays: 'MO,WE,FR' },
    { title: 'Run', weeklyTarget: 2 },
  ]);
  goalId = g.goal.id;
  lagId = (
    await app.s.goals.addLagIndicator({ goalId, name: 'Weight', unit: 'kg', baseline: 80, target: 70, direction: 'decrease' })
  ).id;
  await app.s.goals.recordMeasurement({ lagIndicatorId: lagId, weekNo: 0, value: 80 });

  for (const [weekNo, monday] of C1_WEEKS.slice(0, 12)) {
    const week = c1.week(weekNo);

    app.clock.set(`${monday}T08:00`);
    await app.s.maintenance.run(); // activates (week 1), finalizes last week
    const tasks = await app.s.plan.generateWeekPlan(week.id);
    expect(tasks, `week ${weekNo} plan`).toHaveLength(5);

    app.clock.set(`${plusDays(monday, 2)}T12:00`);
    await app.s.maintenance.run(); // auto-locks this week

    for (const t of tasks.slice(0, COMPLETED[weekNo - 1])) await app.s.plan.completeTask(t.id);
    await app.s.goals.recordMeasurement({ lagIndicatorId: lagId, weekNo, value: lagValue(weekNo) });
    await app.s.review.saveWeeklyReview(week.id, {
      wentWell: `week ${weekNo}`,
      wentPoorly: '',
      lessons: '',
      adjustments: '',
    });
  }

  app.clock.set('2027-03-29T08:00'); // Monday of week 13
  await app.s.maintenance.run();
}, 60_000);

afterAll(() => app?.close());

describe('M3: a whole cycle without a UI', () => {
  it('C1 is in review on the first day of week 13', async () => {
    expect((await app.s.cycles.getCycle(c1.cycle.id)).status).toBe('review');
  });

  it('every execution week was locked and finalized, with one snapshot each', async () => {
    const weeks = (await app.s.cycles.listWeeks(c1.cycle.id)).filter((w) => w.weekNo <= 12);
    expect(weeks.every((w) => w.planLockedAt !== null && w.finalizedAt !== null)).toBe(true);
    expect(await count(app, 'FROM week_scores')).toBe(12);
  });

  it('weekly snapshots hold the expected scores', async () => {
    const rows = await app.db.select<{ week_no: number; planned: number; completed: number; score: number }>(
      `SELECT w.week_no, s.planned, s.completed, s.score
         FROM week_scores s JOIN weeks w ON w.id = s.week_id
        ORDER BY w.week_no`,
    );
    expect(rows.map((r) => r.planned)).toEqual(Array(12).fill(5));
    expect(rows.map((r) => r.completed)).toEqual(COMPLETED);
    expect(rows.map((r) => r.score)).toEqual(EXPECTED_WEEK_SCORES);
  });

  it('the cumulative score is 53 / 60 = 88.3 and meets the 85 target', async () => {
    expect(await app.s.scores.cycleScore(c1.cycle.id)).toEqual({
      planned: 60,
      completed: 53,
      score: EXPECTED_CYCLE_SCORE,
      target: 85,
      targetMet: true,
    });
  });

  it('the review summary agrees', async () => {
    const s = await app.s.review.buildSummary(c1.cycle.id);
    expect(s.weeklyScores.map((w) => w.score)).toEqual(EXPECTED_WEEK_SCORES);
    expect(s.cycleScore).toBe(EXPECTED_CYCLE_SCORE);
    expect(s.goals[0].lags[0]).toMatchObject({ latestValue: 74, progress: 0.6 }); // (74-80)/(70-80)
    const byTactic = Object.fromEntries(s.tactics.map((t) => [t.title, t]));
    expect(byTactic.Write.planned + byTactic.Run.planned).toBe(60);
    expect(byTactic.Write.completed + byTactic.Run.completed).toBe(53);
  });

  it('week 13 review: outcome, reflection, next-cycle draft, close', async () => {
    await app.s.review.saveGoalOutcome(goalId, { outcome: 'partial', note: 'close', carryOver: true });
    await app.s.review.saveReflection(c1.cycle.id, {
      wentWell: 'consistent',
      wentPoorly: 'week 10',
      lessons: 'protect mornings',
      adjustments: 'fewer tactics',
    });
    const draft = await app.s.review.createNextCycleDraft(c1.cycle.id);
    expect(draft).toMatchObject({ startDate: '2027-04-05', status: 'draft' });

    const { warnings } = await app.s.review.closeCycle(c1.cycle.id);
    expect(warnings).toEqual([]);
    expect((await app.s.cycles.getCycle(c1.cycle.id)).status).toBe('closed');

    const [carried] = await app.s.goals.listGoals(draft.id);
    expect(carried).toMatchObject({ title: 'G1', sourceGoalId: goalId });
    expect((await app.s.goals.listLagIndicators(carried.id))[0].baseline).toBe(74);
  });

  it('the next cycle activates on 2027-04-05', async () => {
    const next = (await app.s.cycles.listCycles()).find((c) => c.startDate === '2027-04-05')!;
    app.clock.set('2027-04-05T00:01');
    await app.s.maintenance.run();
    expect((await app.s.cycles.getCycle(next.id)).status).toBe('active');
    expect((await app.s.cycles.getCycle(c1.cycle.id)).status).toBe('closed');
  });
});
