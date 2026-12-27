/** Step 3: 0004_seed.sql. Cases: TC-TB-01, TC-MT-29, DATA_MODEL §3.1 and §3.14. */
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openHarness, STAMP, type Harness } from '../../support/repoHarness';

let h: Harness;
beforeEach(async () => {
  h = await openHarness();
});
afterEach(() => h?.db.close());

it('settings have the documented defaults', async () => {
  const rows = await h.db.select<{ key: string; value: string; updated_at: string }>('SELECT * FROM settings');
  expect(Object.fromEntries(rows.map((r) => [r.key, r.value]))).toEqual({
    week_start: '1',
    score_target: '85',
    max_goals: '3',
    plan_grace: 'end_of_day_1',
    count_adhoc_in_score: '0',
    reminder_horizon_days: '14',
    time_format: '24h',
    metrics_checkin_prompt: 'off',
  });
  for (const r of rows) expect(r.updated_at, r.key).toBe(STAMP);
});

it('TC-TB-01: the three block types', async () => {
  const rows = await h.db.select(
    'SELECT id, key, label, color, default_minutes, min_minutes, max_minutes, per, days, enabled, rev, created_at, updated_at, device_id FROM block_types ORDER BY id',
  );
  const same = { enabled: 1, rev: 1, created_at: STAMP, updated_at: STAMP, device_id: 'seed' };
  expect(rows).toEqual([
    { id: 'breakout', key: 'breakout', label: 'Breakout Block', color: '#1565c0', default_minutes: 180, min_minutes: null, max_minutes: 180, per: 'week', days: 'any', ...same },
    { id: 'buffer', key: 'buffer', label: 'Buffer Block', color: '#f9a825', default_minutes: 30, min_minutes: 30, max_minutes: 60, per: 'day', days: 'workdays', ...same },
    { id: 'strategic', key: 'strategic', label: 'Strategic Block', color: '#2e7d32', default_minutes: 180, min_minutes: 180, max_minutes: null, per: 'week', days: 'any', ...same },
  ]);
});

it('TC-MT-29: no metrics and no entries', async () => {
  expect(await h.db.select('SELECT id FROM metrics')).toEqual([]);
  expect(await h.db.select('SELECT id FROM metric_entries')).toEqual([]);
});
