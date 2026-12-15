/**
 * Cases: state machine behind TC-CY-04, TC-RV-01, TC-RV-11 (the integration tests drive it through MaintenanceService)
 * Target: src/domain/twelveweek/cycleStatus.ts
 *
 * Contract this file expects (cycleStatus.ts):
 *   type CycleStatus = 'draft' | 'active' | 'review' | 'closed'
 *   nextStatus(cycle: { status; startDate; endDate }, today): CycleStatus
 *       draft -> active on start_date; active -> review on the first day of week 13;
 *       never -> closed (only closeCycle does that); safe to call repeatedly and after days away
 *   assertWritable(cycle: { status }): void     throws AppError CYCLE_CLOSED for a closed cycle
 */

import { describe, expect, it } from 'vitest';
import { assertWritable, nextStatus } from '../../src/domain/twelveweek/cycleStatus';
import { C1 } from '../support/fixtures';
import { expectAppError } from '../support/expectAppError';

const c1 = (status: 'draft' | 'active' | 'review' | 'closed') => ({
  status,
  startDate: C1.startDate,
  endDate: C1.endDate,
});

describe('nextStatus', () => {
  it.each([
    ['draft', '2027-01-03', 'draft'],
    ['draft', '2027-01-04', 'active'],
    ['active', '2027-03-28', 'active'],
    ['active', '2027-03-29', 'review'],
    ['review', '2027-04-04', 'review'],
    ['review', '2027-06-01', 'review'], // stays in review until closeCycle
    ['closed', '2027-06-01', 'closed'],
  ] as const)('%s on %s -> %s', (from, today, expected) => {
    expect(nextStatus(c1(from), today)).toBe(expected);
  });

  it('catches up when the app was closed for weeks (draft straight to review)', () => {
    expect(nextStatus(c1('draft'), '2027-03-30')).toBe('review');
  });

  it('is idempotent', () => {
    const once = nextStatus(c1('draft'), '2027-01-04');
    expect(nextStatus({ ...c1('draft'), status: once }, '2027-01-04')).toBe('active');
  });
});

describe('assertWritable', () => {
  it('allows writes to draft, active and review cycles', () => {
    for (const s of ['draft', 'active', 'review'] as const) {
      expect(() => assertWritable(c1(s))).not.toThrow();
    }
  });

  it('rejects writes to a closed cycle with CYCLE_CLOSED', () => {
    expectAppError(() => assertWritable(c1('closed')), 'CYCLE_CLOSED');
  });
});
