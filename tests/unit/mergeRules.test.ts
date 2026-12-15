/**
 * Cases: TC-DP-13, 14
 * Target: src/data/mergeRules.ts (wins)
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects (mergeRules.ts):
 *   wins(incoming: RowMeta, local: RowMeta): boolean
 *       RowMeta = { rev: number; updated_at: string; device_id: string }
 *       true when (rev, updated_at, device_id) of incoming is strictly greater
 *   DEPENDENCY_ORDER: readonly string[]     parents before children; no 'settings'
 */

import { describe, expect, it } from 'vitest';
import { DEPENDENCY_ORDER, wins } from '../../src/data/mergeRules';

const row = (rev: number, updated_at: string, device_id: string) => ({ rev, updated_at, device_id });

describe('TC-DP-13 higher rev wins', () => {
  it('incoming rev 4 beats local rev 3', () => {
    expect(wins(row(4, '2027-01-01T00:00:00.000Z', 'A'), row(3, '2027-01-09T00:00:00.000Z', 'B'))).toBe(true);
  });

  it('incoming rev 3 loses to local rev 4, even if edited later', () => {
    expect(wins(row(3, '2027-01-09T00:00:00.000Z', 'B'), row(4, '2027-01-01T00:00:00.000Z', 'A'))).toBe(false);
  });
});

describe('TC-DP-14 tie-breaks', () => {
  it('same rev: the later updated_at wins', () => {
    expect(wins(row(3, '2027-01-05T10:00:00.000Z', 'A'), row(3, '2027-01-05T09:00:00.000Z', 'B'))).toBe(true);
    expect(wins(row(3, '2027-01-05T09:00:00.000Z', 'B'), row(3, '2027-01-05T10:00:00.000Z', 'A'))).toBe(false);
  });

  it('same rev and updated_at: the higher device_id wins ("B" over "A")', () => {
    const t = '2027-01-05T10:00:00.000Z';
    expect(wins(row(3, t, 'B'), row(3, t, 'A'))).toBe(true);
    expect(wins(row(3, t, 'A'), row(3, t, 'B'))).toBe(false);
  });

  it('an identical row does not win (so re-merging the same file changes nothing)', () => {
    const r = row(3, '2027-01-05T10:00:00.000Z', 'A');
    expect(wins(r, { ...r })).toBe(false);
  });
});

describe('dependency order', () => {
  const before = (parent: string, child: string) =>
    expect(DEPENDENCY_ORDER.indexOf(parent), `${parent} before ${child}`).toBeLessThan(DEPENDENCY_ORDER.indexOf(child));

  it('lists parents before children', () => {
    before('cycles', 'weeks');
    before('cycles', 'goals');
    before('goals', 'lag_indicators');
    before('lag_indicators', 'lag_measurements');
    before('goals', 'tactics');
    before('tactics', 'tasks');
    before('weeks', 'tasks');
    before('calendars', 'events');
    before('events', 'event_overrides');
    before('events', 'tasks'); // tasks.block_event_id
    before('cycles', 'review_records');
  });

  it('never merges settings, and leaves out derived/internal tables', () => {
    for (const t of ['settings', 'week_scores', 'change_log', 'schema_migrations']) {
      expect(DEPENDENCY_ORDER).not.toContain(t);
    }
  });
});
