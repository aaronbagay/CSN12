/**
 * Cases: the pure lock/finalize rules behind TC-WP-05..09, 13..16 (services apply them; see
 * tests/integration/weeklyPlan.test.ts for the same cases end to end).
 * Target: src/domain/twelveweek/weekRules.ts
 *
 * Contract this file expects (weekRules.ts):
 *   isLockDue(week: { startDate; planLockedAt }, nowLocal, grace = 'end_of_day_1'): boolean
 *   isFinalizeDue(week: { endDate; finalizedAt }, nowLocal): boolean
 *   isAddedAfterLock(week: { planLockedAt }): boolean
 *   assertTacticTaskMutation(week: { startDate; endDate; planLockedAt; finalizedAt }, mutation): void
 *     mutation = { kind: 'complete' | 'uncomplete' | 'delete' | 'retarget' | 'add' }
 *              | { kind: 'reschedule'; dueDate: LocalDate | null }
 *     finalized -> every mutation: WEEK_FINALIZED
 *     locked    -> delete / retarget: PLAN_LOCKED; reschedule outside the week: TASK_OUT_OF_WEEK
 */

import { describe, expect, it } from 'vitest';
import {
  assertTacticTaskMutation,
  isAddedAfterLock,
  isFinalizeDue,
  isLockDue,
} from '../../src/domain/twelveweek/weekRules';
import { expectAppError } from '../support/expectAppError';

const W1 = { startDate: '2027-01-04', endDate: '2027-01-10', planLockedAt: null, finalizedAt: null };
const LOCKED = { ...W1, planLockedAt: '2027-01-04T20:00:00.000Z' };
const FINALIZED = { ...LOCKED, finalizedAt: '2027-01-11T05:00:00.000Z' };

describe('TC-WP-06 auto-lock after the end of day 1', () => {
  it('is not due during Monday, even at 23:59', () => {
    expect(isLockDue(W1, '2027-01-04T00:00')).toBe(false);
    expect(isLockDue(W1, '2027-01-04T23:59')).toBe(false);
  });

  it('is due from Tuesday 00:00', () => {
    expect(isLockDue(W1, '2027-01-05T00:00')).toBe(true);
    expect(isLockDue(W1, '2027-02-01T12:00')).toBe(true);
  });

  it('is never due for a week that is already locked', () => {
    expect(isLockDue(LOCKED, '2027-01-05T00:00')).toBe(false);
  });

  it('is not due before the week starts', () => {
    expect(isLockDue(W1, '2027-01-03T12:00')).toBe(false);
  });
});

describe('TC-WP-16 finalization at 00:00 after the last day', () => {
  it('is not due on Sunday 23:59', () => {
    expect(isFinalizeDue(W1, '2027-01-10T23:59')).toBe(false);
  });

  it('is due from Monday 00:00 of the next week', () => {
    expect(isFinalizeDue(W1, '2027-01-11T00:00')).toBe(true);
  });

  it('is never due twice', () => {
    expect(isFinalizeDue(FINALIZED, '2027-01-12T00:00')).toBe(false);
  });
});

describe('TC-WP-09 ad hoc flag', () => {
  it('tasks added to an unlocked week count as planned; after lock they are ad hoc', () => {
    expect(isAddedAfterLock(W1)).toBe(false);
    expect(isAddedAfterLock(LOCKED)).toBe(true);
  });
});

describe('mutations on an unlocked week', () => {
  it.each(['complete', 'uncomplete', 'delete', 'retarget', 'add'] as const)('%s is allowed', (kind) => {
    expect(() => assertTacticTaskMutation(W1, { kind })).not.toThrow();
  });
});

describe('mutations on a locked week', () => {
  it('TC-WP-07: delete is rejected with PLAN_LOCKED', () => {
    expectAppError(() => assertTacticTaskMutation(LOCKED, { kind: 'delete' }), 'PLAN_LOCKED');
  });

  it('retarget (change tactic or week) is rejected with PLAN_LOCKED', () => {
    expectAppError(() => assertTacticTaskMutation(LOCKED, { kind: 'retarget' }), 'PLAN_LOCKED');
  });

  it('TC-WP-08: rescheduling inside the week is fine; outside it is TASK_OUT_OF_WEEK', () => {
    expect(() => assertTacticTaskMutation(LOCKED, { kind: 'reschedule', dueDate: '2027-01-07' })).not.toThrow();
    expect(() => assertTacticTaskMutation(LOCKED, { kind: 'reschedule', dueDate: '2027-01-10' })).not.toThrow();
    expect(() => assertTacticTaskMutation(LOCKED, { kind: 'reschedule', dueDate: null })).not.toThrow();
    expectAppError(
      () => assertTacticTaskMutation(LOCKED, { kind: 'reschedule', dueDate: '2027-01-11' }),
      'TASK_OUT_OF_WEEK',
    );
    expectAppError(
      () => assertTacticTaskMutation(LOCKED, { kind: 'reschedule', dueDate: '2027-01-03' }),
      'TASK_OUT_OF_WEEK',
    );
  });

  it('complete, uncomplete and add (ad hoc) are allowed', () => {
    for (const kind of ['complete', 'uncomplete', 'add'] as const) {
      expect(() => assertTacticTaskMutation(LOCKED, { kind })).not.toThrow();
    }
  });
});

describe('TC-WP-13, 14: every mutation on a finalized week is WEEK_FINALIZED', () => {
  const mutations = [
    { kind: 'complete' },
    { kind: 'uncomplete' },
    { kind: 'delete' },
    { kind: 'retarget' },
    { kind: 'add' },
    { kind: 'reschedule', dueDate: '2027-01-07' },
  ] as const;

  it.each(mutations)('$kind', (mutation) => {
    expectAppError(() => assertTacticTaskMutation(FINALIZED, mutation), 'WEEK_FINALIZED');
  });
});
