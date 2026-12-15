/**
 * Cases: TC-REC-01..21 (table-driven)
 * Target: src/domain/calendar/recurrenceEngine.ts, rruleSubset.ts, presets.ts. Run under TZ = America/Regina, America/Toronto (mandatory), UTC, Pacific/Auckland.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Run the whole file in all four zones with:  pnpm test:tz
 *
 * Rules are RFC 5545 RRULE bodies (no DTSTART). UNTIL is floating, in RFC form: UNTIL=20270106T235900 or
 * UNTIL=20270106 (no Z). TEST_PLAN writes it as 2027-01-06T23:59 for readability.
 *
 * Contract this file expects:
 *   recurrenceEngine.ts
 *     createRecurrenceEngine(opts?: { cap?: number = 10_000; libraryMaxIterations?: number = 200_000 }): RecurrenceEngine
 *     RecurrenceEngine.occurrences(rule, start, range, durationMinutes = 0): { starts: LocalDateTime[]; truncated: boolean }
 *         keeps instances with start < range.to and start + duration > range.from
 *         throws AppError UNSUPPORTED_RRULE (details.part names the part) for anything outside the subset
 *     computeSeriesUntil(rule, start): LocalDateTime | null       (null = unbounded)
 *   rruleSubset.ts
 *     parseRRule(body): { freq; interval; byDay?; byMonthDay?; byMonth?; bySetPos?; count?; until?; wkst? }
 *     validateRRule(body): void     UNSUPPORTED_RRULE for unsupported parts, INVALID_RRULE for malformed rules
 *   presets.ts
 *     presetToRRule(preset): string;  rruleToPreset(rule): preset | { kind: 'custom' }
 */

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  computeSeriesUntil,
  createRecurrenceEngine,
  type RecurrenceEngine,
} from '../../src/domain/calendar/recurrenceEngine';
import { parseRRule, validateRRule } from '../../src/domain/calendar/rruleSubset';
import { presetToRRule, rruleToPreset } from '../../src/domain/calendar/presets';
import { toDisplayDateTime } from '../../src/domain/time/localDateTime';
import { expectAppError } from '../support/expectAppError';

let engine: RecurrenceEngine;
beforeAll(() => {
  engine = createRecurrenceEngine();
});

/** A range wide enough that only COUNT/UNTIL limit the result. */
const WIDE = { from: '2027-01-01T00:00', to: '2035-01-01T00:00' };

const dates = (starts: string[]) => starts.map((s) => s.slice(0, 10));

describe('TC-REC-01..09, 16..18: rule expansion (all at 09:00)', () => {
  const cases: Array<[id: string, rule: string, startDate: string, expected: string[]]> = [
    ['TC-REC-01', 'FREQ=DAILY;COUNT=3', '2027-01-04', ['2027-01-04', '2027-01-05', '2027-01-06']],
    [
      'TC-REC-02',
      'FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6',
      '2027-01-04',
      ['2027-01-04', '2027-01-06', '2027-01-08', '2027-01-11', '2027-01-13', '2027-01-15'],
    ],
    ['TC-REC-03', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU;COUNT=3', '2027-01-05', ['2027-01-05', '2027-01-19', '2027-02-02']],
    ['TC-REC-04', 'FREQ=MONTHLY;BYDAY=2TU;COUNT=3', '2027-01-12', ['2027-01-12', '2027-02-09', '2027-03-09']],
    // Short months are skipped, not shifted to the 30th/28th:
    ['TC-REC-05', 'FREQ=MONTHLY;BYMONTHDAY=31;COUNT=3', '2027-01-31', ['2027-01-31', '2027-03-31', '2027-05-31']],
    ['TC-REC-06', 'FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3', '2027-01-31', ['2027-01-31', '2027-02-28', '2027-03-31']],
    // Feb 29 only exists in leap years:
    ['TC-REC-07', 'FREQ=YEARLY;COUNT=2', '2028-02-29', ['2028-02-29', '2032-02-29']],
    [
      'TC-REC-08',
      'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=3',
      '2027-01-29',
      ['2027-01-29', '2027-02-26', '2027-03-31'],
    ],
    ['TC-REC-09', 'FREQ=DAILY;UNTIL=20270106T235900', '2027-01-04', ['2027-01-04', '2027-01-05', '2027-01-06']],
    ['TC-REC-16', 'FREQ=MONTHLY;BYDAY=-1FR;COUNT=3', '2027-01-29', ['2027-01-29', '2027-02-26', '2027-03-26']],
    ['TC-REC-17', 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29;COUNT=2', '2028-02-29', ['2028-02-29', '2032-02-29']],
    [
      'TC-REC-18',
      'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=4',
      '2027-01-04',
      ['2027-01-04', '2027-01-06', '2027-01-18', '2027-01-20'],
    ],
  ];

  it.each(cases)('%s %s from %s', (_id, rule, startDate, expected) => {
    const result = engine.occurrences(rule, `${startDate}T09:00`, WIDE, 60);
    expect(dates(result.starts)).toEqual(expected);
    expect(result.starts.every((s) => s.endsWith('T09:00'))).toBe(true);
    expect(result.truncated).toBe(false);
  });

  it('a date-only UNTIL includes that whole day', () => {
    const r = engine.occurrences('FREQ=DAILY;UNTIL=20270106', '2027-01-04T09:00', WIDE, 60);
    expect(dates(r.starts)).toEqual(['2027-01-04', '2027-01-05', '2027-01-06']);
  });
});

describe('TC-REC-10 range end is exclusive', () => {
  it('weekly Mondays in [02-01, 02-08) gives only 02-01', () => {
    const r = engine.occurrences('FREQ=WEEKLY;BYDAY=MO', '2027-01-04T09:00', {
      from: '2027-02-01T00:00',
      to: '2027-02-08T00:00',
    }, 60);
    expect(r.starts).toEqual(['2027-02-01T09:00']);
  });

  it('an instance starting exactly at range.to is excluded', () => {
    const r = engine.occurrences('FREQ=WEEKLY;BYDAY=MO', '2027-01-04T09:00', {
      from: '2027-02-01T00:00',
      to: '2027-02-08T09:00',
    }, 60);
    expect(r.starts).toEqual(['2027-02-01T09:00']);
  });

  it('only generates the requested range, not everything since the series start', () => {
    const r = engine.occurrences('FREQ=DAILY', '2027-01-04T09:00', {
      from: '2027-06-01T00:00',
      to: '2027-06-03T00:00',
    }, 60);
    expect(r.starts).toEqual(['2027-06-01T09:00', '2027-06-02T09:00']);
  });
});

describe('TC-REC-11 instances that started before the range but are still running', () => {
  it('22:00-02:00 daily: range [01-05 00:00, 01-05 12:00) holds only the 01-04 22:00 instance', () => {
    const r = engine.occurrences('FREQ=DAILY;COUNT=2', '2027-01-04T22:00', {
      from: '2027-01-05T00:00',
      to: '2027-01-05T12:00',
    }, 240);
    expect(r.starts).toEqual(['2027-01-04T22:00']);
  });

  it('an instance ending exactly at range.from is not included (touching is not overlapping)', () => {
    const r = engine.occurrences('FREQ=DAILY;COUNT=2', '2027-01-04T22:00', {
      from: '2027-01-05T02:00',
      to: '2027-01-05T12:00',
    }, 240);
    expect(r.starts).toEqual([]);
  });
});

describe('TC-REC-12 hard cap', () => {
  it('an unbounded daily rule over 100 years returns 10,000 instances with truncated = true', () => {
    const r = engine.occurrences('FREQ=DAILY', '2027-01-01T09:00', {
      from: '2027-01-01T00:00',
      to: '2127-01-01T00:00',
    }, 60);
    expect(r.starts).toHaveLength(10_000);
    expect(r.truncated).toBe(true);
    expect(r.starts[0]).toBe('2027-01-01T09:00');
  });

  it('the cap is configurable', () => {
    const small = createRecurrenceEngine({ cap: 5 });
    const r = small.occurrences('FREQ=DAILY', '2027-01-01T09:00', WIDE, 60);
    expect(r.starts).toHaveLength(5);
    expect(r.truncated).toBe(true);
  });
});

describe('TC-REC-13 unsupported parts are rejected by name', () => {
  it('FREQ=HOURLY', () => {
    const err = expectAppError(
      () => engine.occurrences('FREQ=HOURLY;COUNT=3', '2027-01-04T09:00', WIDE),
      'UNSUPPORTED_RRULE',
    );
    expect(String(err.details?.part)).toContain('HOURLY');
  });

  it.each([
    ['FREQ=MINUTELY', 'MINUTELY'],
    ['FREQ=SECONDLY', 'SECONDLY'],
    ['FREQ=DAILY;BYHOUR=9', 'BYHOUR'],
    ['FREQ=DAILY;BYMINUTE=30', 'BYMINUTE'],
    ['FREQ=DAILY;BYSECOND=0', 'BYSECOND'],
    ['FREQ=YEARLY;BYWEEKNO=20', 'BYWEEKNO'],
    ['FREQ=YEARLY;BYYEARDAY=100', 'BYYEARDAY'],
    ['FREQ=DAILY;RDATE=20270110T090000', 'RDATE'],
  ])('%s names %s', (rule, part) => {
    const err = expectAppError(() => validateRRule(rule), 'UNSUPPORTED_RRULE');
    expect(String(err.details?.part)).toContain(part);
  });

  it('COUNT and UNTIL together are invalid', () => {
    expectAppError(() => validateRRule('FREQ=DAILY;COUNT=3;UNTIL=20270201'), 'INVALID_RRULE');
  });

  it.each(['', 'BYDAY=MO', 'FREQ=WEEKLY;INTERVAL=0', 'FREQ=WEEKLY;BYDAY=XX', 'FREQ=MONTHLY;BYMONTHDAY=32'])(
    'malformed rule %j is INVALID_RRULE',
    (rule) => {
      expectAppError(() => validateRRule(rule), 'INVALID_RRULE');
    },
  );

  it('accepts every part of the supported subset', () => {
    for (const rule of [
      'FREQ=DAILY;INTERVAL=2;COUNT=3',
      'FREQ=WEEKLY;BYDAY=MO,WE;WKST=MO;UNTIL=20270601T090000',
      'FREQ=MONTHLY;BYDAY=-1FR',
      'FREQ=MONTHLY;BYMONTHDAY=-1',
      'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1',
      'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29',
    ]) {
      expect(() => validateRRule(rule), rule).not.toThrow();
    }
  });
});

describe('rule parsing', () => {
  it('splits a rule body into typed parts', () => {
    expect(parseRRule('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=4')).toMatchObject({
      freq: 'WEEKLY',
      interval: 2,
      byDay: ['MO', 'WE'],
      count: 4,
    });
    expect(parseRRule('FREQ=MONTHLY;BYMONTHDAY=-1').byMonthDay).toEqual([-1]);
  });

  it('defaults INTERVAL to 1', () => {
    expect(parseRRule('FREQ=DAILY').interval).toBe(1);
  });
});

describe('TC-REC-14 DST gap in Toronto (floating times stay floating)', () => {
  it('daily 02:30 across 2027-03-14: one instance per day, stored 02:30, shown at 03:30 on the 14th', () => {
    const r = engine.occurrences('FREQ=DAILY;COUNT=5', '2027-03-12T02:30', WIDE, 30);
    expect(r.starts).toEqual([
      '2027-03-12T02:30',
      '2027-03-13T02:30',
      '2027-03-14T02:30',
      '2027-03-15T02:30',
      '2027-03-16T02:30',
    ]);
    expect(toDisplayDateTime('2027-03-14T02:30', 'America/Toronto')).toBe('2027-03-14T03:30');
    expect(toDisplayDateTime('2027-03-15T02:30', 'America/Toronto')).toBe('2027-03-15T02:30');
  });
});

describe('TC-REC-15 presets', () => {
  it('"Every weekday" is FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', () => {
    expect(presetToRRule({ kind: 'weekdays' })).toBe('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
  });

  const presets = [
    [{ kind: 'daily' }, 'FREQ=DAILY'],
    [{ kind: 'weekly', weekday: 'TU' }, 'FREQ=WEEKLY;BYDAY=TU'],
    [{ kind: 'monthlyDay', day: 15 }, 'FREQ=MONTHLY;BYMONTHDAY=15'],
    [{ kind: 'monthlyNth', nth: 2, weekday: 'TU' }, 'FREQ=MONTHLY;BYDAY=2TU'],
    [{ kind: 'monthlyNth', nth: -1, weekday: 'FR' }, 'FREQ=MONTHLY;BYDAY=-1FR'],
    [{ kind: 'annually', month: 3, day: 14 }, 'FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=14'],
  ] as const;

  it.each(presets)('%o <-> %s', (preset, rule) => {
    expect(presetToRRule(preset)).toBe(rule);
    expect(rruleToPreset(rule)).toEqual(preset);
  });

  it('anything else reads back as custom', () => {
    expect(rruleToPreset('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=4')).toEqual({ kind: 'custom' });
  });
});

describe('TC-REC-19 identical output in every zone', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it('daily COUNT=7 from 2027-03-11 09:00 gives 03-11..03-17 at 09:00 in all four zones', () => {
    const expected = [
      '2027-03-11T09:00',
      '2027-03-12T09:00',
      '2027-03-13T09:00',
      '2027-03-14T09:00',
      '2027-03-15T09:00',
      '2027-03-16T09:00',
      '2027-03-17T09:00',
    ];
    for (const zone of ['America/Regina', 'America/Toronto', 'UTC', 'Pacific/Auckland']) {
      process.env.TZ = zone; // Node picks up a changed TZ immediately
      const r = createRecurrenceEngine().occurrences('FREQ=DAILY;COUNT=7', '2027-03-11T09:00', WIDE, 60);
      expect(r.starts, `TZ=${zone}`).toEqual(expected);
    }
  });
});

describe('TC-REC-20 far-future window of an unbounded rule', () => {
  it('daily from 2027-01-01, range 2037-06-01..2037-07-14: 43 instances, fast', () => {
    const range = { from: '2037-06-01T00:00', to: '2037-07-14T00:00' };
    engine.occurrences('FREQ=DAILY', '2027-01-01T09:00', range, 60); // warm-up (polyfill init, JIT)
    const t0 = performance.now();
    const r = engine.occurrences('FREQ=DAILY', '2027-01-01T09:00', range, 60);
    const ms = performance.now() - t0;
    expect(r.starts).toHaveLength(43);
    expect(r.starts[0]).toBe('2037-06-01T09:00');
    expect(r.starts[42]).toBe('2037-07-13T09:00');
    expect(r.truncated).toBe(false);
    expect(ms).toBeLessThanOrEqual(50);
  });
});

describe('TC-REC-21 library iteration limit', () => {
  // TEST_PLAN says "stub the engine to throw its iteration-limit error". Instead of a hand-written stub this
  // sets the real library's limit very low, so the real error ("Maximum iterations (N) exceeded") is thrown.
  it('is turned into truncated = true; no exception reaches the caller', () => {
    const limited = createRecurrenceEngine({ libraryMaxIterations: 50 });
    let result: ReturnType<typeof limited.occurrences> | undefined;
    expect(() => {
      result = limited.occurrences('FREQ=DAILY', '2027-01-01T09:00', {
        from: '2027-01-01T00:00',
        to: '2037-01-01T00:00',
      }, 60);
    }).not.toThrow();
    expect(result!.truncated).toBe(true);
    // Whatever was found before the limit hit must still be valid, in order, and inside the range.
    const starts = result!.starts;
    expect(starts.length).toBeLessThanOrEqual(50);
    expect([...starts].sort()).toEqual(starts);
    expect(starts.every((s) => s >= '2027-01-01T09:00' && s < '2037-01-01T00:00')).toBe(true);
  });
});

describe('series_until (denormalized last possible start)', () => {
  it('COUNT gives the start of the last instance', () => {
    expect(computeSeriesUntil('FREQ=DAILY;COUNT=5', '2027-01-04T09:00')).toBe('2027-01-08T09:00');
    expect(computeSeriesUntil('FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6', '2027-01-04T09:00')).toBe('2027-01-15T09:00');
  });

  it('UNTIL bounds the series on that day', () => {
    const until = computeSeriesUntil('FREQ=DAILY;UNTIL=20270106T235900', '2027-01-04T09:00');
    expect(until! >= '2027-01-06T09:00' && until! <= '2027-01-06T23:59').toBe(true);
  });

  it('an unbounded rule is null', () => {
    expect(computeSeriesUntil('FREQ=WEEKLY;BYDAY=MO', '2027-01-04T09:00')).toBeNull();
  });
});
