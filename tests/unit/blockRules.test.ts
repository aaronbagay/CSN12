/**
 * Cases: TC-TB-02..05, 07, 11, 12, 14 (TC-TB-06 needs the recurrence engine: see blockRulesRecurring.test.ts)
 * Target: src/domain/twelveweek/blockRules.ts
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects (blockRules.ts):
 *   interface BlockType { key; label; color; defaultMinutes; minMinutes | null; maxMinutes | null;
 *                         per: 'week' | 'day'; days: 'any' | 'workdays'; enabled }
 *   type BlockWarningCode = 'MISSING_STRATEGIC' | 'STRATEGIC_TOO_SHORT' | 'MISSING_BREAKOUT' | 'BREAKOUT_TOO_LONG'
 *                         | 'MISSING_BUFFER_DAY' | 'BUFFER_OUT_OF_RANGE' | 'BLOCK_OVERLAP' | 'BLOCK_BLOCK_OVERLAP'
 *   interface BlockWarning { code; instanceKey?; otherInstanceKey?; date? }
 *   evaluateWeekBlocks(week: Range, instances: EventInstance[], blockTypes: BlockType[],
 *                      opts?: { workdays?: number[] /* ISO 1..7, default Mon-Fri *\/ }): BlockWarning[]
 */

import { describe, expect, it } from 'vitest';
import { evaluateWeekBlocks, type BlockWarning } from '../../src/domain/twelveweek/blockRules';
import { C1_W1_RANGE, SEED_BLOCK_TYPES, compliantWeekW1, inst } from '../support/fixtures';

const codes = (ws: BlockWarning[]) => ws.map((w) => w.code).sort();
const evaluate = (instances = compliantWeekW1(), types = SEED_BLOCK_TYPES, opts?: { workdays?: number[] }) =>
  evaluateWeekBlocks(C1_W1_RANGE, instances, types, opts);

/** compliantWeekW1() minus every instance of one block type. */
const without = (key: string) => compliantWeekW1().filter((i) => i.blockType !== key);

describe('baseline', () => {
  it('a week with one strategic, one breakout and a buffer every workday has no warnings', () => {
    expect(evaluate()).toEqual([]);
  });
});

describe('TC-TB-02 strategic length', () => {
  it('09:00-12:00 (180 min) is fine', () => {
    const week = [...without('strategic'), inst({ start: '2027-01-05T09:00', end: '2027-01-05T12:00', blockType: 'strategic' })];
    expect(evaluate(week)).toEqual([]);
  });

  it('09:00-11:00 (120 min) is STRATEGIC_TOO_SHORT, pointing at that instance', () => {
    const short = inst({ start: '2027-01-05T09:00', end: '2027-01-05T11:00', blockType: 'strategic' });
    const warnings = evaluate([...without('strategic'), short]);
    expect(codes(warnings)).toEqual(['STRATEGIC_TOO_SHORT']);
    expect(warnings[0].instanceKey).toBe(short.instanceKey);
  });
});

describe('TC-TB-03 breakout length', () => {
  it('4 hours is BREAKOUT_TOO_LONG', () => {
    const long = inst({ start: '2027-01-09T09:00', end: '2027-01-09T13:00', blockType: 'breakout' });
    expect(codes(evaluate([...without('breakout'), long]))).toEqual(['BREAKOUT_TOO_LONG']);
  });

  it('exactly 180 minutes is fine (limit inclusive)', () => {
    const ok = inst({ start: '2027-01-09T09:00', end: '2027-01-09T12:00', blockType: 'breakout' });
    expect(evaluate([...without('breakout'), ok])).toEqual([]);
  });
});

describe('TC-TB-04 buffer length 30-60 min', () => {
  const withMondayBuffer = (minutes: number) => {
    const others = compliantWeekW1().filter((i) => !(i.blockType === 'buffer' && i.start.startsWith('2027-01-04')));
    const end = `2027-01-04T${String(16 + Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    return [...others, inst({ start: '2027-01-04T16:00', end, blockType: 'buffer' })];
  };

  it('45 min is fine', () => {
    expect(evaluate(withMondayBuffer(45))).toEqual([]);
  });

  it('90 min is BUFFER_OUT_OF_RANGE', () => {
    expect(codes(evaluate(withMondayBuffer(90)))).toEqual(['BUFFER_OUT_OF_RANGE']);
  });

  it('15 min is BUFFER_OUT_OF_RANGE', () => {
    expect(codes(evaluate(withMondayBuffer(15)))).toEqual(['BUFFER_OUT_OF_RANGE']);
  });
});

describe('TC-TB-05 empty week', () => {
  it('warns about strategic, breakout, and a missing buffer on each of Mon-Fri', () => {
    const warnings = evaluate([]);
    expect(codes(warnings)).toEqual([
      'MISSING_BREAKOUT',
      'MISSING_BUFFER_DAY',
      'MISSING_BUFFER_DAY',
      'MISSING_BUFFER_DAY',
      'MISSING_BUFFER_DAY',
      'MISSING_BUFFER_DAY',
      'MISSING_STRATEGIC',
    ]);
    expect(
      warnings
        .filter((w) => w.code === 'MISSING_BUFFER_DAY')
        .map((w) => w.date)
        .sort(),
    ).toEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08']);
  });

  it('ordinary (non-block) events do not count as blocks', () => {
    const meeting = inst({ start: '2027-01-04T09:00', end: '2027-01-04T12:00' });
    expect(codes(evaluate([meeting]))).toContain('MISSING_STRATEGIC');
  });
});

describe('TC-TB-07 other events overlapping a block', () => {
  it('a meeting inside the strategic block is BLOCK_OVERLAP', () => {
    const week = compliantWeekW1(); // build once: every call makes new instance keys
    const strategic = week.find((i) => i.blockType === 'strategic')!; // Mon 09-12
    const meeting = inst({ start: '2027-01-04T10:00', end: '2027-01-04T11:00', title: 'Meeting' });
    const warnings = evaluate([...week, meeting]);
    expect(codes(warnings)).toEqual(['BLOCK_OVERLAP']);
    expect([warnings[0].instanceKey, warnings[0].otherInstanceKey]).toEqual(
      expect.arrayContaining([strategic.instanceKey, meeting.instanceKey]),
    );
  });

  it('a meeting right after it (12:00-13:00) is fine', () => {
    const meeting = inst({ start: '2027-01-04T12:00', end: '2027-01-04T13:00', title: 'Meeting' });
    expect(evaluate([...compliantWeekW1(), meeting])).toEqual([]);
  });

  it('a meeting overlapping the breakout is BLOCK_OVERLAP too', () => {
    const meeting = inst({ start: '2027-01-09T11:00', end: '2027-01-09T13:00', title: 'Call' });
    expect(codes(evaluate([...compliantWeekW1(), meeting]))).toEqual(['BLOCK_OVERLAP']);
  });
});

describe('TC-TB-14 all-day events', () => {
  it('an all-day event on the day of a block is not an overlap', () => {
    const holiday = inst({ start: '2027-01-04T00:00', end: '2027-01-05T00:00', allDay: true, title: 'Holiday' });
    expect(evaluate([...compliantWeekW1(), holiday])).toEqual([]);
  });
});

describe('TC-TB-11 blocks overlapping each other', () => {
  it('a buffer inside the strategic block is BLOCK_BLOCK_OVERLAP', () => {
    const buffer = inst({ start: '2027-01-04T11:30', end: '2027-01-04T12:00', blockType: 'buffer' });
    expect(codes(evaluate([...compliantWeekW1(), buffer]))).toEqual(['BLOCK_BLOCK_OVERLAP']);
  });
});

describe('TC-TB-12 configurable workdays', () => {
  it('Mon-Sat workdays with no buffers gives 6 MISSING_BUFFER_DAY', () => {
    const warnings = evaluate(without('buffer'), SEED_BLOCK_TYPES, { workdays: [1, 2, 3, 4, 5, 6] });
    expect(warnings.filter((w) => w.code === 'MISSING_BUFFER_DAY')).toHaveLength(6);
  });
});

describe('rules are data, not code (TC-TB-08, 13 at unit level)', () => {
  it('a lowered strategic minimum (120) accepts a 120-minute block', () => {
    const types = SEED_BLOCK_TYPES.map((t) => (t.key === 'strategic' ? { ...t, minMinutes: 120 } : t));
    const twoHours = inst({ start: '2027-01-05T09:00', end: '2027-01-05T11:00', blockType: 'strategic' });
    expect(evaluate([...without('strategic'), twoHours], types)).toEqual([]);
  });

  it('a disabled type produces no warnings at all', () => {
    const types = SEED_BLOCK_TYPES.map((t) => (t.key === 'breakout' ? { ...t, enabled: false } : t));
    expect(evaluate(without('breakout'), types)).toEqual([]);
  });

  it('a block of a disabled type counts as an ordinary event when it overlaps another block', () => {
    const types = SEED_BLOCK_TYPES.map((t) => (t.key === 'breakout' ? { ...t, enabled: false } : t));
    const breakout = inst({ start: '2027-01-04T11:00', end: '2027-01-04T13:00', blockType: 'breakout' });
    expect(codes(evaluate([...without('breakout'), breakout], types))).toEqual(['BLOCK_OVERLAP']);
  });

  it('a type changed to once a week needs only one block', () => {
    const types = SEED_BLOCK_TYPES.map((t) => (t.key === 'buffer' ? { ...t, per: 'week' as const } : t));
    const buffer = inst({ start: '2027-01-06T16:00', end: '2027-01-06T16:30', blockType: 'buffer' });
    expect(evaluate([...without('buffer'), buffer], types)).toEqual([]);
    expect(evaluate(without('buffer'), types)).toEqual([{ code: 'MISSING_BUFFER_DAY' }]);
  });
});
