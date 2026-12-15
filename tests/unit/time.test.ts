/**
 * Cases: floating date/time helpers, week math (supporting TC-REC-14, 19)
 * Target: src/domain/time/*
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   localDateTime.ts
 *     isValidLocalDate(s), isValidLocalDateTime(s): boolean
 *     addDays(date, n): LocalDate            addMinutes(dt, n): LocalDateTime
 *     diffDays(from, to): number             diffMinutes(from, to): number      (to - from, wall clock)
 *     dayOfWeek(date): 1..7                  (ISO: Monday = 1, Sunday = 7)
 *     datePart(dt): LocalDate                toLocalDateTime(date, time = '00:00'): LocalDateTime
 *     toDisplayDateTime(dt, timeZone): LocalDateTime   (how a stored wall time is shown in a zone)
 *   week.ts
 *     isMonday(date), mondayOf(date), displayWeekStartOf(date, weekStart: 1..7)
 *     DEFAULT_WORKDAYS = [1, 2, 3, 4, 5], workdayDates(monday, workdays): LocalDate[]
 */

import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMinutes,
  dayOfWeek,
  datePart,
  diffDays,
  diffMinutes,
  isValidLocalDate,
  isValidLocalDateTime,
  toDisplayDateTime,
  toLocalDateTime,
} from '../../src/domain/time/localDateTime';
import {
  DEFAULT_WORKDAYS,
  displayWeekStartOf,
  isMonday,
  mondayOf,
  workdayDates,
} from '../../src/domain/time/week';
import { FakeClock } from '../support/fakeClock';

describe('validation', () => {
  it.each(['2027-01-04', '2028-02-29', '2027-12-31'])('accepts the date %s', (s) => {
    expect(isValidLocalDate(s)).toBe(true);
  });

  it.each(['2027-02-29', '2027-13-01', '2027-1-4', '2027-01-04T09:00', '', '2027-04-31'])(
    'rejects the date %j',
    (s) => {
      expect(isValidLocalDate(s)).toBe(false);
    },
  );

  it.each(['2027-01-04T09:00', '2027-01-04T00:00', '2027-01-04T23:59'])('accepts the date-time %s', (s) => {
    expect(isValidLocalDateTime(s)).toBe(true);
  });

  it.each([
    '2027-01-04T24:00',
    '2027-01-04T09:60',
    '2027-01-04 09:00',
    '2027-01-04T09:00Z', // no offsets or Z, ever (NFR-10)
    '2027-01-04T09:00-05:00',
    '2027-01-04T09:00:00',
  ])('rejects the date-time %j', (s) => {
    expect(isValidLocalDateTime(s)).toBe(false);
  });
});

describe('date arithmetic', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2027-01-04', 90)).toBe('2027-04-04');
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29'); // leap year
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2027-01-04', -5)).toBe('2026-12-30');
  });

  it('adds minutes across midnight and month ends', () => {
    expect(addMinutes('2027-01-04T23:30', 45)).toBe('2027-01-05T00:15');
    expect(addMinutes('2027-01-31T23:59', 1)).toBe('2027-02-01T00:00');
    expect(addMinutes('2027-01-04T00:10', -20)).toBe('2027-01-03T23:50');
  });

  it('counts days and minutes as wall-clock differences', () => {
    expect(diffDays('2027-01-04', '2027-02-03')).toBe(30);
    expect(diffDays('2027-02-03', '2027-01-04')).toBe(-30);
    expect(diffMinutes('2027-01-04T22:00', '2027-01-05T02:00')).toBe(240);
  });

  it('ignores DST: 2027-03-14 in Toronto is still a 24-hour wall-clock day', () => {
    // On the spring-forward day a real clock only passes 23 hours, but floating time does not care.
    expect(diffMinutes('2027-03-14T00:00', '2027-03-15T00:00')).toBe(1440);
    expect(addMinutes('2027-03-14T01:30', 60)).toBe('2027-03-14T02:30');
  });

  it('gives ISO weekdays (Monday = 1, Sunday = 7)', () => {
    expect(dayOfWeek('2027-01-04')).toBe(1);
    expect(dayOfWeek('2027-01-08')).toBe(5);
    expect(dayOfWeek('2027-01-10')).toBe(7);
    expect(dayOfWeek('2028-02-29')).toBe(2);
  });

  it('splits and joins date and time', () => {
    expect(datePart('2027-01-04T09:30')).toBe('2027-01-04');
    expect(toLocalDateTime('2027-01-04')).toBe('2027-01-04T00:00');
    expect(toLocalDateTime('2027-01-04', '09:30')).toBe('2027-01-04T09:30');
  });
});

describe('display of wall times that do not exist or happen twice (FR-CAL-17, TC-REC-14)', () => {
  it('shows a spring-forward gap time one hour later, without changing the stored value', () => {
    const stored = '2027-03-14T02:30';
    expect(toDisplayDateTime(stored, 'America/Toronto')).toBe('2027-03-14T03:30');
    expect(stored).toBe('2027-03-14T02:30');
  });

  it('shows an ambiguous fall-back time once, unchanged', () => {
    expect(toDisplayDateTime('2027-11-07T01:30', 'America/Toronto')).toBe('2027-11-07T01:30');
  });

  it('leaves ordinary times alone in every zone', () => {
    for (const zone of ['America/Regina', 'America/Toronto', 'UTC', 'Pacific/Auckland']) {
      expect(toDisplayDateTime('2027-01-04T09:00', zone)).toBe('2027-01-04T09:00');
    }
  });
});

describe('week math (cycle weeks are always Monday-Sunday)', () => {
  it('recognises Mondays', () => {
    expect(isMonday('2027-01-04')).toBe(true);
    expect(isMonday('2027-01-05')).toBe(false);
  });

  it('finds the Monday of any date', () => {
    expect(mondayOf('2027-01-04')).toBe('2027-01-04');
    expect(mondayOf('2027-01-10')).toBe('2027-01-04'); // Sunday belongs to the week before
    expect(mondayOf('2027-01-01')).toBe('2026-12-28'); // across the year end
  });

  it('uses settings.week_start only for display', () => {
    expect(displayWeekStartOf('2027-01-06', 1)).toBe('2027-01-04'); // Monday start
    expect(displayWeekStartOf('2027-01-06', 7)).toBe('2027-01-03'); // Sunday start
    expect(displayWeekStartOf('2027-01-03', 7)).toBe('2027-01-03');
    expect(displayWeekStartOf('2027-01-03', 1)).toBe('2026-12-28');
  });

  it('lists workdays of a week (Mon-Fri by default, configurable)', () => {
    expect(DEFAULT_WORKDAYS).toEqual([1, 2, 3, 4, 5]);
    expect(workdayDates('2027-01-04', DEFAULT_WORKDAYS)).toEqual([
      '2027-01-04',
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
    ]);
    expect(workdayDates('2027-01-04', [1, 2, 3, 4, 5, 6])).toHaveLength(6);
  });
});

describe('FakeClock (test helper sanity check)', () => {
  it('reports the wall time it was set to, in any process time zone', () => {
    const clock = new FakeClock('2027-01-04T23:59');
    expect(clock.nowLocal()).toBe('2027-01-04T23:59');
    expect(clock.today()).toBe('2027-01-04');
    clock.advanceMinutes(1);
    expect(clock.nowLocal()).toBe('2027-01-05T00:00');
    const d = clock.now();
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()]).toEqual([2027, 1, 5, 0]);
  });
});
