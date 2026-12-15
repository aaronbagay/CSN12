/**
 * Cases: TC-CY-01, 02, 07
 * Target: src/domain/twelveweek/cycleMath.ts
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects (cycleMath.ts):
 *   cycleDates(startDate): { startDate; endDate; weeks: { weekNo; startDate; endDate }[] }
 *       throws AppError CYCLE_START_INVALID when startDate is not a Monday
 *   nextCycleStart(endDate): LocalDate
 *   dateRangesOverlap(a, b): boolean          (a, b = { startDate, endDate }, both ends inclusive)
 *   cycleProgress(startDate, today): { weekNo; dayNo; label }
 */

import { describe, expect, it } from 'vitest';
import {
  cycleDates,
  cycleProgress,
  dateRangesOverlap,
  nextCycleStart,
} from '../../src/domain/twelveweek/cycleMath';
import { C1, C1_WEEKS } from '../support/fixtures';
import { expectAppError } from '../support/expectAppError';

describe('TC-CY-01 cycle from 2027-01-04', () => {
  const c1 = () => cycleDates(C1.startDate);

  it('ends 90 days after the start (last day of week 13)', () => {
    expect(c1().startDate).toBe('2027-01-04');
    expect(c1().endDate).toBe('2027-04-04');
  });

  it('has 13 Monday-Sunday weeks', () => {
    expect(c1().weeks.map((w) => [w.weekNo, w.startDate, w.endDate])).toEqual(C1_WEEKS);
  });

  it('spot-checks W1, W12, W13 from the test plan', () => {
    const c = c1();
    expect(c.weeks[0]).toMatchObject({ weekNo: 1, startDate: '2027-01-04', endDate: '2027-01-10' });
    expect(c.weeks[11]).toMatchObject({ weekNo: 12, startDate: '2027-03-22', endDate: '2027-03-28' });
    expect(c.weeks[12]).toMatchObject({ weekNo: 13, startDate: '2027-03-29', endDate: '2027-04-04' });
  });

  it('next cycle starts the day after week 13 ends', () => {
    expect(nextCycleStart(c1().endDate)).toBe('2027-04-05');
  });

  it('works across a leap day', () => {
    // 2027-12-27 is a Monday; 90 days later crosses 2028-02-29.
    expect(cycleDates('2027-12-27').endDate).toBe('2028-03-26');
  });
});

describe('TC-CY-02 start must be a Monday', () => {
  it.each(['2027-01-05', '2027-01-09', '2027-01-10'])('rejects %s', (start) => {
    expectAppError(() => cycleDates(start), 'CYCLE_START_INVALID');
  });
});

describe('date range overlap (used for CYCLE_OVERLAP)', () => {
  const c1 = { startDate: '2027-01-04', endDate: '2027-04-04' };

  it('overlaps when ranges share a day (ends are inclusive)', () => {
    expect(dateRangesOverlap(c1, { startDate: '2027-03-29', endDate: '2027-06-27' })).toBe(true);
    expect(dateRangesOverlap(c1, { startDate: '2027-04-04', endDate: '2027-07-03' })).toBe(true);
    expect(dateRangesOverlap(c1, { startDate: '2026-10-05', endDate: '2027-01-04' })).toBe(true);
  });

  it('does not overlap when one starts the day after the other ends', () => {
    expect(dateRangesOverlap(c1, { startDate: '2027-04-05', endDate: '2027-07-04' })).toBe(false);
    expect(dateRangesOverlap({ startDate: '2027-04-05', endDate: '2027-07-04' }, c1)).toBe(false);
  });
});

describe('TC-CY-07 progress label', () => {
  it('on 2027-02-03 is "Week 5 of 12, day 31 of 84"', () => {
    expect(cycleProgress(C1.startDate, '2027-02-03')).toEqual({
      weekNo: 5,
      dayNo: 31,
      label: 'Week 5 of 12, day 31 of 84',
    });
  });

  it('on the first and last execution days', () => {
    expect(cycleProgress(C1.startDate, '2027-01-04').label).toBe('Week 1 of 12, day 1 of 84');
    expect(cycleProgress(C1.startDate, '2027-03-28').label).toBe('Week 12 of 12, day 84 of 84');
  });
});
