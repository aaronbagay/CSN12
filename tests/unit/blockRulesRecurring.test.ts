/**
 * Case: TC-TB-06, the one block-rule case that needs the recurrence engine (Sprint S3).
 * Kept apart from blockRules.test.ts so that file can be required in CI before S3.
 * Targets: src/domain/twelveweek/blockRules.ts with calendar/expand.ts and calendar/recurrenceEngine.ts
 */

import { describe, expect, it } from 'vitest';
import { evaluateWeekBlocks } from '../../src/domain/twelveweek/blockRules';
import { expand } from '../../src/domain/calendar/expand';
import { createRecurrenceEngine } from '../../src/domain/calendar/recurrenceEngine';
import { C1_W1_RANGE, SEED_BLOCK_TYPES, compliantWeekW1, master } from '../support/fixtures';

describe('TC-TB-06 recurring buffer', () => {
  it('a weekday buffer series (30 min) satisfies every workday', () => {
    const series = master({
      id: 'buf',
      start: '2027-01-04T16:00',
      end: '2027-01-04T16:30',
      rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      blockType: 'buffer',
    });
    const buffers = expand(series, [], C1_W1_RANGE, { engine: createRecurrenceEngine() });
    expect(buffers).toHaveLength(5);
    const week = [...compliantWeekW1().filter((i) => i.blockType !== 'buffer'), ...buffers];
    const warnings = evaluateWeekBlocks(C1_W1_RANGE, week, SEED_BLOCK_TYPES);
    expect(warnings.filter((w) => w.code === 'MISSING_BUFFER_DAY' || w.code === 'BUFFER_OUT_OF_RANGE')).toEqual([]);
  });
});
