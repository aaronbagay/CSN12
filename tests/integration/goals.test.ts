/**
 * Cases: TC-GT-01..03, 05, 10, 11
 * GoalService.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   goals.addGoal({ cycleId, title, why?, description? }): Promise<{ goal: Goal; warnings: string[] }>
 *   goals.listGoals(cycleId): Promise<Goal[]>  (by position)   goals.reorderGoals(cycleId, orderedIds)
 *   goals.addLagIndicator({ goalId, name, unit, baseline, target, direction }): Promise<LagIndicator>
 *   goals.listLagIndicators(goalId)
 *   goals.recordMeasurement({ lagIndicatorId, weekNo, value }): Promise<LagMeasurement>   (recordedOn = clock.today())
 *   goals.addTactic({ goalId, title, description?, weeklyTarget, preferredDays?, blockType? }): Promise<Tactic>
 *   goals.updateTactic(id, patch): Promise<Tactic>     applies from the first week that is not locked
 *   Goal = { id; cycleId; title; why; description; position; outcome; outcomeNote; carryOver; sourceGoalId }
 *   LagIndicator = { id; goalId; name; unit; baseline; target; direction }
 *   Tactic = { id; goalId; title; weeklyTarget; preferredDays; blockType; activeFromWeek; archivedAt }
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addGoalWithTactics, count, createC1, createTestApp, type TestApp } from '../support/testApp';
import { expectAppErrorAsync } from '../support/expectAppError';

let app: TestApp;
let c1: Awaited<ReturnType<typeof createC1>>;
beforeEach(async () => {
  app = await createTestApp({ now: '2027-01-03T09:00' });
  c1 = await createC1(app);
});
afterEach(() => app?.close());

describe('TC-GT-01 max goals is a warning, not a block', () => {
  it('a 4th goal is saved with a warning', async () => {
    for (const t of ['G1', 'G2', 'G3']) {
      const { warnings } = await app.s.goals.addGoal({ cycleId: c1.cycle.id, title: t });
      expect(warnings).toEqual([]);
    }
    const { goal, warnings } = await app.s.goals.addGoal({ cycleId: c1.cycle.id, title: 'G4' });
    expect(goal.id).toBeTruthy();
    expect(warnings).toContain('MAX_GOALS_EXCEEDED');
    expect(await app.s.goals.listGoals(c1.cycle.id)).toHaveLength(4);
  });
});

describe('TC-GT-02 goal fields and order', () => {
  it('persists title, why, description; reorder updates position', async () => {
    const { goal: a } = await app.s.goals.addGoal({ cycleId: c1.cycle.id, title: 'Run', why: 'health', description: 'a 10k' });
    const { goal: b } = await app.s.goals.addGoal({ cycleId: c1.cycle.id, title: 'Write', why: 'craft', description: 'a book' });

    let goals = await app.s.goals.listGoals(c1.cycle.id);
    expect(goals.map((g) => g.title)).toEqual(['Run', 'Write']);
    expect(goals[0]).toMatchObject({ title: 'Run', why: 'health', description: 'a 10k' });

    await app.s.goals.reorderGoals(c1.cycle.id, [b.id, a.id]);
    goals = await app.s.goals.listGoals(c1.cycle.id);
    expect(goals.map((g) => g.title)).toEqual(['Write', 'Run']);
    expect(goals[0].position).toBeLessThan(goals[1].position);
  });
});

describe('TC-GT-03 lag indicator', () => {
  it('persists name, unit, baseline, target and direction', async () => {
    const { goal } = await app.s.goals.addGoal({ cycleId: c1.cycle.id, title: 'Lose weight' });
    await app.s.goals.addLagIndicator({ goalId: goal.id, name: 'Weight', unit: 'kg', baseline: 80, target: 70, direction: 'decrease' });
    expect(await app.s.goals.listLagIndicators(goal.id)).toEqual([
      expect.objectContaining({ name: 'Weight', unit: 'kg', baseline: 80, target: 70, direction: 'decrease' }),
    ]);
  });

  it('TC-GT-04 through the service: baseline = target is rejected', async () => {
    const { goal } = await app.s.goals.addGoal({ cycleId: c1.cycle.id, title: 'G' });
    await expectAppErrorAsync(
      app.s.goals.addLagIndicator({ goalId: goal.id, name: 'x', unit: 'u', baseline: 5, target: 5, direction: 'increase' }),
      'INVALID_INPUT',
    );
  });
});

describe('TC-GT-05 measurement weeks', () => {
  it('accepts week 0 and week 12, rejects week 13', async () => {
    const { goal } = await app.s.goals.addGoal({ cycleId: c1.cycle.id, title: 'G' });
    const lag = await app.s.goals.addLagIndicator({ goalId: goal.id, name: 'W', unit: 'kg', baseline: 80, target: 70, direction: 'decrease' });

    await app.s.goals.recordMeasurement({ lagIndicatorId: lag.id, weekNo: 0, value: 80 });
    await app.s.goals.recordMeasurement({ lagIndicatorId: lag.id, weekNo: 12, value: 71 });
    await expectAppErrorAsync(app.s.goals.recordMeasurement({ lagIndicatorId: lag.id, weekNo: 13, value: 70 }), 'INVALID_INPUT');

    expect(await count(app, 'FROM lag_measurements WHERE lag_indicator_id = $1', [lag.id])).toBe(2);
  });

  it('a second value for the same week replaces the first (unique per indicator and week)', async () => {
    const { goal } = await app.s.goals.addGoal({ cycleId: c1.cycle.id, title: 'G' });
    const lag = await app.s.goals.addLagIndicator({ goalId: goal.id, name: 'W', unit: 'kg', baseline: 80, target: 70, direction: 'decrease' });
    await app.s.goals.recordMeasurement({ lagIndicatorId: lag.id, weekNo: 3, value: 78 });
    await app.s.goals.recordMeasurement({ lagIndicatorId: lag.id, weekNo: 3, value: 77 });
    const rows = await app.db.select<{ value: number }>(
      'SELECT value FROM lag_measurements WHERE lag_indicator_id = $1 AND deleted_at IS NULL',
      [lag.id],
    );
    expect(rows).toEqual([{ value: 77 }]);
  });
});

describe('TC-GT-10 tactics', () => {
  it('saves target 3 on MO,WE,FR with a strategic block type; target 0 is rejected', async () => {
    const { goal } = await app.s.goals.addGoal({ cycleId: c1.cycle.id, title: 'G' });
    const t = await app.s.goals.addTactic({
      goalId: goal.id,
      title: 'Write 500 words',
      weeklyTarget: 3,
      preferredDays: 'MO,WE,FR',
      blockType: 'strategic',
    });
    expect(t).toMatchObject({ weeklyTarget: 3, preferredDays: 'MO,WE,FR', blockType: 'strategic', activeFromWeek: 1 });

    await expectAppErrorAsync(
      app.s.goals.addTactic({ goalId: goal.id, title: 'Nothing', weeklyTarget: 0 }),
      'INVALID_INPUT',
    );
  });
});

describe('TC-GT-11 tactic edits only affect unlocked weeks', () => {
  it('with weeks 1-5 locked, 3 -> 4 keeps weeks 1-5 at 3 and plans week 6+ with 4', async () => {
    const { tactics } = await addGoalWithTactics(app, c1.cycle.id, [{ title: 'A', weeklyTarget: 3 }]);
    for (const n of [1, 2, 3, 4, 5]) {
      await app.s.plan.generateWeekPlan(c1.week(n).id);
      await app.s.plan.lockWeek(c1.week(n).id);
    }

    const updated = await app.s.goals.updateTactic(tactics[0].id, { weeklyTarget: 4 });
    expect(updated.weeklyTarget).toBe(4);
    expect(updated.activeFromWeek).toBe(6);

    // Regenerating a locked week tops up nothing.
    await app.s.plan.generateWeekPlan(c1.week(5).id);
    for (const n of [1, 2, 3, 4, 5]) {
      expect(await app.s.plan.listWeekTasks(c1.week(n).id), `week ${n}`).toHaveLength(3);
    }
    expect(await app.s.plan.generateWeekPlan(c1.week(6).id)).toHaveLength(4);
    expect(await app.s.plan.generateWeekPlan(c1.week(7).id)).toHaveLength(4);
  });
});
