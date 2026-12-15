/**
 * Cases: TC-RV-01..07, 09, 10
 * ReviewService + transition.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   review.pendingReview(): Promise<Cycle | null>            the cycle in 'review' (the wizard offers itself)
 *   review.buildSummary(cycleId): Promise<{
 *       weeklyScores: { weekNo; score: number | null }[];     // weeks 1..12
 *       cycleScore: number | null;
 *       goals: { goalId; title; lags: { lagIndicatorId; name; latestValue; progress }[] }[];
 *       tactics: { tacticId; title; planned; completed; score: number | null }[];
 *   }>
 *   review.saveGoalOutcome(goalId, { outcome: 'achieved' | 'partial' | 'not_achieved'; note?; carryOver? })
 *   review.saveReflection(cycleId, { wentWell; wentPoorly; lessons; adjustments }), review.getReflection(cycleId)
 *   review.closeCycle(cycleId): Promise<{ warnings: string[] }>       warning 'REFLECTION_EMPTY' when none saved
 *   review.createNextCycleDraft(cycleId): Promise<Cycle>              only from 'review' (CYCLE_NOT_IN_REVIEW)
 *   goals.updateGoal(id, patch), goals.listTactics(goalId)
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addGoalWithTactics, count, createC1, createTestApp, type TestApp } from '../support/testApp';
import { expectAppErrorAsync } from '../support/expectAppError';

let app: TestApp;
let c1: Awaited<ReturnType<typeof createC1>>;
let g1: Awaited<ReturnType<typeof addGoalWithTactics>>;
let g2: Awaited<ReturnType<typeof addGoalWithTactics>>;
let lagId: string;

const reflection = { wentWell: 'w', wentPoorly: 'p', lessons: 'l', adjustments: 'a' };

/** C1 with two goals; W1 = 3/4, W2 = 4/4; G1 lag 80 -> 70 measured 75 in week 2. */
beforeEach(async () => {
  app = await createTestApp({ now: '2027-01-03T09:00' });
  c1 = await createC1(app);
  g1 = await addGoalWithTactics(app, c1.cycle.id, [{ title: 'A', weeklyTarget: 2 }], 'G1');
  g2 = await addGoalWithTactics(app, c1.cycle.id, [{ title: 'B', weeklyTarget: 2 }], 'G2');
  lagId = (
    await app.s.goals.addLagIndicator({ goalId: g1.goal.id, name: 'Weight', unit: 'kg', baseline: 80, target: 70, direction: 'decrease' })
  ).id;

  app.clock.set('2027-01-04T08:00');
  await app.s.maintenance.run();
  const w1 = await app.s.plan.generateWeekPlan(c1.week(1).id);
  const a1 = w1.filter((t) => t.tacticId === g1.tactics[0].id);
  const b1 = w1.filter((t) => t.tacticId === g2.tactics[0].id);
  for (const t of [...a1, b1[0]]) await app.s.plan.completeTask(t.id);

  app.clock.set('2027-01-11T08:00');
  await app.s.maintenance.run();
  for (const t of await app.s.plan.generateWeekPlan(c1.week(2).id)) await app.s.plan.completeTask(t.id);
  await app.s.goals.recordMeasurement({ lagIndicatorId: lagId, weekNo: 2, value: 75 });
});
afterEach(() => app?.close());

const enterReview = async () => {
  app.clock.set('2027-03-29T08:00');
  await app.s.maintenance.run();
};

describe('TC-RV-01 review starts on week 13', () => {
  it('C1 moves to review and the wizard is offered', async () => {
    expect(await app.s.review.pendingReview()).toBeNull();
    await enterReview();
    expect((await app.s.cycles.getCycle(c1.cycle.id)).status).toBe('review');
    expect((await app.s.review.pendingReview())?.id).toBe(c1.cycle.id);
  });
});

describe('TC-RV-02 summary', () => {
  it('lists 12 weekly scores, the cumulative score, lag outcome per goal and completion per tactic', async () => {
    await enterReview();
    const s = await app.s.review.buildSummary(c1.cycle.id);

    expect(s.weeklyScores).toHaveLength(12);
    expect(s.weeklyScores.slice(0, 2)).toEqual([
      { weekNo: 1, score: 75 },
      { weekNo: 2, score: 100 },
    ]);
    expect(s.weeklyScores.slice(2).every((w) => w.score === null)).toBe(true);
    expect(s.cycleScore).toBe(87.5); // 7 of 8

    const goal1 = s.goals.find((g) => g.goalId === g1.goal.id)!;
    expect(goal1.lags).toEqual([expect.objectContaining({ lagIndicatorId: lagId, latestValue: 75, progress: 0.5 })]);
    expect(s.goals.find((g) => g.goalId === g2.goal.id)!.lags).toEqual([]);

    const byTactic = Object.fromEntries(s.tactics.map((t) => [t.title, t]));
    expect(byTactic.A).toMatchObject({ planned: 4, completed: 4, score: 100 });
    expect(byTactic.B).toMatchObject({ planned: 4, completed: 3, score: 75 });
  });
});

describe('TC-RV-03 every goal needs an outcome', () => {
  it('closing with one outcome missing is GOAL_OUTCOME_MISSING; with both it closes', async () => {
    await enterReview();
    await app.s.review.saveReflection(c1.cycle.id, reflection);
    await app.s.review.saveGoalOutcome(g1.goal.id, { outcome: 'achieved' });

    const err = await expectAppErrorAsync(app.s.review.closeCycle(c1.cycle.id), 'GOAL_OUTCOME_MISSING');
    expect(err.details?.goalIds).toEqual([g2.goal.id]);
    expect((await app.s.cycles.getCycle(c1.cycle.id)).status).toBe('review');

    await app.s.review.saveGoalOutcome(g2.goal.id, { outcome: 'not_achieved', note: 'too ambitious' });
    await app.s.review.closeCycle(c1.cycle.id);
    expect((await app.s.cycles.getCycle(c1.cycle.id)).status).toBe('closed');
  });
});

describe('TC-RV-04 cycle reflection', () => {
  beforeEach(async () => {
    await enterReview();
    await app.s.review.saveGoalOutcome(g1.goal.id, { outcome: 'partial' });
    await app.s.review.saveGoalOutcome(g2.goal.id, { outcome: 'achieved' });
  });

  it('is saved with kind = cycle', async () => {
    await app.s.review.saveReflection(c1.cycle.id, reflection);
    expect(await app.s.review.getReflection(c1.cycle.id)).toMatchObject(reflection);
    expect(
      await count(app, "FROM review_records WHERE cycle_id = $1 AND kind = 'cycle' AND week_id IS NULL", [c1.cycle.id]),
    ).toBe(1);
    expect((await app.s.review.closeCycle(c1.cycle.id)).warnings).toEqual([]);
  });

  it('closing without one is allowed with a warning', async () => {
    const { warnings } = await app.s.review.closeCycle(c1.cycle.id);
    expect(warnings).toContain('REFLECTION_EMPTY');
    expect((await app.s.cycles.getCycle(c1.cycle.id)).status).toBe('closed');
  });
});

describe('TC-RV-05 next cycle draft', () => {
  it('starts 2027-04-05 and copies carried-over goals with tactics and a new lag baseline', async () => {
    await enterReview();
    await app.s.review.saveGoalOutcome(g1.goal.id, { outcome: 'partial', carryOver: true });
    await app.s.review.saveGoalOutcome(g2.goal.id, { outcome: 'achieved', carryOver: false });

    const draft = await app.s.review.createNextCycleDraft(c1.cycle.id);
    expect(draft).toMatchObject({ startDate: '2027-04-05', endDate: '2027-07-04', status: 'draft' });

    const goals = await app.s.goals.listGoals(draft.id);
    expect(goals).toHaveLength(1);
    expect(goals[0]).toMatchObject({ title: 'G1', sourceGoalId: g1.goal.id });
    expect(goals[0].id).not.toBe(g1.goal.id);

    expect((await app.s.goals.listTactics(goals[0].id)).map((t) => [t.title, t.weeklyTarget])).toEqual([['A', 2]]);
    expect(await app.s.goals.listLagIndicators(goals[0].id)).toEqual([
      expect.objectContaining({ name: 'Weight', baseline: 75, target: 70, direction: 'decrease' }),
    ]);

    // The old cycle is untouched.
    expect(await app.s.goals.listGoals(c1.cycle.id)).toHaveLength(2);
  });
});

describe('TC-RV-06 recurring time blocks carry over', () => {
  it('an open-ended Tuesday strategic block gets a new master in the draft, first on 2027-04-06', async () => {
    await app.s.calendar.createEvent({
      title: 'Deep work',
      start: '2027-01-05T09:00',
      end: '2027-01-05T12:00',
      rrule: 'FREQ=WEEKLY;BYDAY=TU',
      blockType: 'strategic',
      cycleId: c1.cycle.id,
    });
    await enterReview();
    const draft = await app.s.review.createNextCycleDraft(c1.cycle.id);

    const rows = await app.db.select<{ start_local: string; end_local: string; rrule: string }>(
      "SELECT start_local, end_local, rrule FROM events WHERE cycle_id = $1 AND block_type = 'strategic' AND deleted_at IS NULL",
      [draft.id],
    );
    expect(rows).toEqual([{ start_local: '2027-04-06T09:00', end_local: '2027-04-06T12:00', rrule: 'FREQ=WEEKLY;BYDAY=TU' }]);
  });
});

describe('TC-RV-07 a closed cycle is read-only', () => {
  it('editing a goal is CYCLE_CLOSED; everything is still readable', async () => {
    await enterReview();
    await app.s.review.saveGoalOutcome(g1.goal.id, { outcome: 'partial' });
    await app.s.review.saveGoalOutcome(g2.goal.id, { outcome: 'achieved' });
    await app.s.review.closeCycle(c1.cycle.id);

    await expectAppErrorAsync(app.s.goals.updateGoal(g1.goal.id, { title: 'changed' }), 'CYCLE_CLOSED');
    await expectAppErrorAsync(
      app.s.goals.addTactic({ goalId: g1.goal.id, title: 'late', weeklyTarget: 1 }),
      'CYCLE_CLOSED',
    );
    expect((await app.s.goals.listGoals(c1.cycle.id)).map((g) => g.title)).toEqual(['G1', 'G2']);
    expect((await app.s.review.buildSummary(c1.cycle.id)).cycleScore).toBe(87.5);
  });
});

describe('TC-RV-09 week 13 events', () => {
  it('"Cycle review" and "Plan next cycle" appear in week 13 and are editable', async () => {
    await enterReview();
    const w13 = { from: '2027-03-29T00:00', to: '2027-04-05T00:00' };
    const instances = await app.s.calendar.getInstances(w13);
    const titles = instances.map((i) => i.title);
    expect(titles).toEqual(expect.arrayContaining(['Cycle review', 'Plan next cycle']));

    const review = instances.find((i) => i.title === 'Cycle review')!;
    await app.s.calendar.editEvent({
      eventId: review.eventId,
      originalStart: review.start,
      scope: 'all',
      patch: { title: 'Cycle review (C1)' },
    });
    expect((await app.s.calendar.getInstances(w13)).map((i) => i.title)).toContain('Cycle review (C1)');

    await app.s.maintenance.run(); // running again does not add a second pair
    expect((await app.s.calendar.getInstances(w13)).filter((i) => i.title === 'Plan next cycle')).toHaveLength(1);
  });
});

describe('TC-RV-10 drafting the next cycle too early', () => {
  it('is rejected while C1 is still active', async () => {
    await expectAppErrorAsync(app.s.review.createNextCycleDraft(c1.cycle.id), 'CYCLE_NOT_IN_REVIEW');
    expect(await count(app, 'FROM cycles')).toBe(1);
  });
});
