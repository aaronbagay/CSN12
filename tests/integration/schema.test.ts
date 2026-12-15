/**
 * Cases: TC-NFR-09, TC-NFR-10
 * No offsets/Z in user-facing time columns; STD columns on every entity table.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Also checks that the migrations create every table in DATA_MODEL §3 and seed the settings (§3.1).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addGoalWithTactics, createC1, createTestApp, type TestApp } from '../support/testApp';
import { EXPORTED_TABLES } from '../support/dbInspect';

let app: TestApp;
beforeEach(async () => {
  app = await createTestApp();
});
afterEach(() => app?.close());

const columnsOf = async (table: string) =>
  (await app.db.select<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`)).map((c) => c.name);

describe('tables', () => {
  it('creates every table from DATA_MODEL §3', async () => {
    const rows = await app.db.select<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type IN ('table') AND name NOT LIKE 'sqlite_%'",
    );
    const names = rows.map((r) => r.name);
    for (const t of [...EXPORTED_TABLES, 'settings', 'week_scores', 'change_log', 'schema_migrations']) {
      expect(names, t).toContain(t);
    }
  });

  it('has the FTS5 search index', async () => {
    const [row] = await app.db.select<{ sql: string }>("SELECT sql FROM sqlite_master WHERE name = 'search_index'");
    expect(row.sql).toMatch(/fts5/i);
  });

  it('records every bundled migration with a checksum', async () => {
    const rows = await app.db.select<{ version: number; checksum: string }>('SELECT version, checksum FROM schema_migrations ORDER BY version');
    expect(rows.map((r) => r.version)).toEqual([1, 2, 3, 4]);
    for (const r of rows) expect(r.checksum).toMatch(/^\S+$/);
  });

  it('turns foreign keys on', async () => {
    const [row] = await app.db.select<{ foreign_keys: number }>('PRAGMA foreign_keys');
    expect(row.foreign_keys).toBe(1);
  });
});

describe('TC-NFR-10 STD columns', () => {
  it.each(EXPORTED_TABLES)('%s has them', async (table) => {
    const cols = await columnsOf(table);
    for (const c of ['id', 'rev', 'created_at', 'updated_at', 'deleted_at', 'device_id']) {
      expect(cols, `${table}.${c}`).toContain(c);
    }
  });
});

describe('seeded settings (DATA_MODEL §3.1)', () => {
  it('has the documented defaults', async () => {
    const rows = await app.db.select<{ key: string; value: string }>('SELECT key, value FROM settings');
    const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    expect(s).toMatchObject({
      week_start: '1',
      score_target: '85',
      max_goals: '3',
      plan_grace: 'end_of_day_1',
      count_adhoc_in_score: '0',
      reminder_horizon_days: '14',
      device_id: 'device-A',
    });
    expect(s.default_calendar_id).toBeTruthy();
  });

  it('creates the default calendar "Personal" on first run', async () => {
    const cal = await app.s.calendar.getDefaultCalendar();
    expect(cal.name).toBe('Personal');
  });
});

describe('TC-NFR-09 no offsets or Z in user-facing time columns', () => {
  it('stores floating values for events, overrides, cycles, weeks, tasks and measurements', async () => {
    const { cycle, week } = await createC1(app);
    const { goal, tactics } = await addGoalWithTactics(app, cycle.id, [
      { title: 'A', weeklyTarget: 2, preferredDays: 'MO,WE' },
    ]);
    const lag = await app.s.goals.addLagIndicator({
      goalId: goal.id,
      name: 'Weight',
      unit: 'kg',
      baseline: 80,
      target: 70,
      direction: 'decrease',
    });
    await app.s.goals.recordMeasurement({ lagIndicatorId: lag.id, weekNo: 0, value: 80 });
    await app.s.plan.generateWeekPlan(week(1).id);
    await app.s.calendar.createTask({ title: 'Call', dueDate: '2027-01-05', dueTime: '17:00' });
    const { event } = await app.s.calendar.createEvent({
      title: 'Series',
      start: '2027-01-04T09:00',
      end: '2027-01-04T10:00',
      rrule: 'FREQ=DAILY;COUNT=5',
    });
    await app.s.calendar.editEvent({
      eventId: event.id,
      originalStart: '2027-01-06T09:00',
      scope: 'this',
      patch: { start: '2027-01-06T14:00', end: '2027-01-06T15:00' },
    });
    expect(tactics).toHaveLength(1);

    const zoned = /(Z|[+-]\d{2}:?\d{2})$/;
    const checks: Array<[string, string[]]> = [
      ['events', ['start_local', 'end_local', 'series_until']],
      ['event_overrides', ['original_start', 'start_local', 'end_local']],
      ['cycles', ['start_date', 'end_date']],
      ['weeks', ['start_date', 'end_date']],
      ['tasks', ['due_date', 'due_time']],
      ['lag_measurements', ['recorded_on']],
    ];
    let checked = 0;
    for (const [table, cols] of checks) {
      for (const col of cols) {
        const rows = await app.db.select<{ v: string | null }>(`SELECT ${col} AS v FROM ${table}`);
        for (const { v } of rows) {
          if (v === null) continue;
          checked++;
          expect(v, `${table}.${col}`).not.toMatch(zoned);
          expect(v, `${table}.${col}`).toMatch(/^(\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?|\d{2}:\d{2})$/);
        }
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('audit timestamps, on the other hand, are UTC with Z', async () => {
    await createC1(app);
    const rows = await app.db.select<{ created_at: string; updated_at: string }>('SELECT created_at, updated_at FROM cycles');
    for (const r of rows) {
      expect(r.created_at).toMatch(/Z$/);
      expect(r.updated_at).toMatch(/Z$/);
    }
  });
});
