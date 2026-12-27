/**
 * Cases: pure part of TC-WP-01..04, TC-GT-11 (PlanService does the writes; see weeklyPlan.test.ts)
 * Target: src/domain/twelveweek/planGeneration.ts
 *
 * Contract this file expects (planGeneration.ts):
 *   isTacticActiveInWeek(tactic: { activeFromWeek; archivedAt }, weekNo): boolean
 *   planTacticTasks({ weeklyTarget, preferredDays: string | null, weekStartDate, existingCount }):
 *       { dueDate: LocalDate | null }[]
 *     Returns only the tasks still to create (top-up). Task number i (0-based, counting existing ones)
 *     gets the i-th preferred day if there is one, else no due date.
 */

import { describe, expect, it } from 'vitest';
import { expectAppError } from '../support/expectAppError';
import { isTacticActiveInWeek, planTacticTasks } from '../../src/domain/twelveweek/planGeneration';

const W1 = '2027-01-04';

describe('TC-WP-01 tasks per tactic', () => {
  it('target 3 on MO,WE,FR: one task on each preferred day', () => {
    expect(planTacticTasks({ weeklyTarget: 3, preferredDays: 'MO,WE,FR', weekStartDate: W1, existingCount: 0 })).toEqual([
      { dueDate: '2027-01-04' },
      { dueDate: '2027-01-06' },
      { dueDate: '2027-01-08' },
    ]);
  });

  it('no preferred days: tasks have no due date', () => {
    expect(planTacticTasks({ weeklyTarget: 2, preferredDays: null, weekStartDate: W1, existingCount: 0 })).toEqual([
      { dueDate: null },
      { dueDate: null },
    ]);
  });
});

describe('TC-WP-02 more tasks than preferred days', () => {
  it('target 4 on TU,TH: two dated (Tue, Thu), two unscheduled', () => {
    expect(planTacticTasks({ weeklyTarget: 4, preferredDays: 'TU,TH', weekStartDate: W1, existingCount: 0 })).toEqual([
      { dueDate: '2027-01-05' },
      { dueDate: '2027-01-07' },
      { dueDate: null },
      { dueDate: null },
    ]);
  });

  it('fewer tasks than preferred days uses the first ones', () => {
    expect(planTacticTasks({ weeklyTarget: 1, preferredDays: 'TU,TH', weekStartDate: W1, existingCount: 0 })).toEqual([
      { dueDate: '2027-01-05' },
    ]);
  });
});

describe('preferred days', () => {
  it('an unknown day code is INVALID_INPUT', () => {
    expectAppError(
      () => planTacticTasks({ weeklyTarget: 1, preferredDays: 'MO,XX', weekStartDate: W1, existingCount: 0 }),
      'INVALID_INPUT',
    );
  });
});

describe('TC-WP-03, 04 idempotent top-up', () => {
  it('creates nothing when the tasks already exist', () => {
    expect(planTacticTasks({ weeklyTarget: 3, preferredDays: 'MO,WE,FR', weekStartDate: W1, existingCount: 3 })).toEqual([]);
  });

  it('target raised 3 -> 4: creates only the missing task', () => {
    expect(planTacticTasks({ weeklyTarget: 4, preferredDays: 'MO,WE,FR', weekStartDate: W1, existingCount: 3 })).toEqual([
      { dueDate: null },
    ]);
  });

  it('target raised 1 -> 3 on MO,WE,FR: the new tasks take the 2nd and 3rd preferred days', () => {
    expect(planTacticTasks({ weeklyTarget: 3, preferredDays: 'MO,WE,FR', weekStartDate: W1, existingCount: 1 })).toEqual([
      { dueDate: '2027-01-06' },
      { dueDate: '2027-01-08' },
    ]);
  });

  it('target lowered: never deletes, creates nothing', () => {
    expect(planTacticTasks({ weeklyTarget: 2, preferredDays: null, weekStartDate: W1, existingCount: 3 })).toEqual([]);
  });
});

describe('TC-GT-11 tactic activity by week', () => {
  it('a tactic edited from week 6 is active in week 6 and later only', () => {
    const tactic = { activeFromWeek: 6, archivedAt: null };
    expect(isTacticActiveInWeek(tactic, 5)).toBe(false);
    expect(isTacticActiveInWeek(tactic, 6)).toBe(true);
    expect(isTacticActiveInWeek(tactic, 12)).toBe(true);
  });

  it('an archived tactic generates nothing', () => {
    expect(isTacticActiveInWeek({ activeFromWeek: 1, archivedAt: '2027-01-10T00:00:00.000Z' }, 3)).toBe(false);
  });
});
