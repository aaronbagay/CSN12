/** Step 2: 0001_schema.sql. Cases: TC-NFR-10 and the constraints in DATA_MODEL §3. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openHarness, rawCycle, rawInsert, STAMP, type Harness } from '../../support/repoHarness';

const STD = ['id', 'rev', 'created_at', 'updated_at', 'deleted_at', 'device_id'];
/** Each STD table and its own columns. */
const TABLES: Record<string, string> = {
  visions: 'scope body',
  cycles: 'name start_date end_date status score_target closed_at',
  weeks: 'cycle_id week_no start_date end_date plan_locked_at finalized_at',
  goals: 'cycle_id title why description position outcome outcome_note carry_over source_goal_id',
  lag_indicators: 'goal_id name unit baseline target direction',
  lag_measurements: 'lag_indicator_id week_no value recorded_on',
  tactics: 'goal_id title description weekly_target preferred_days block_type active_from_week archived_at',
  tasks:
    'list_calendar_id parent_id title notes due_date due_time status completed_at tactic_id week_id added_after_lock block_event_id',
  calendars: 'name color visible is_default default_reminders',
  events:
    'calendar_id title description location all_day start_local end_local color block_type rrule series_until series_parent_id cycle_id',
  event_overrides: 'event_id original_start cancelled title description location color start_local end_local',
  reminders: 'owner_type owner_id offset_minutes method',
  block_types: 'key label description color default_minutes min_minutes max_minutes per days enabled',
  review_records: 'cycle_id week_id kind went_well went_poorly lessons adjustments',
  metrics: 'name type unit min_value max_value scale_labels position archived_at',
  metric_entries: 'metric_id entry_date value note',
};

let h: Harness;
beforeEach(async () => {
  h = await openHarness();
});
afterEach(() => h?.db.close());
const columnsOf = async (table: string) =>
  (await h.db.select<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`)).map((c) => c.name).sort();

describe('columns', () => {
  it.each(Object.entries(TABLES))('%s', async (table, own) => {
    expect(await columnsOf(table)).toEqual([...STD, ...own.split(' ')].sort());
  });
  it('week_scores', async () => {
    expect(await columnsOf('week_scores')).toEqual(['completed', 'computed_at', 'planned', 'score', 'target', 'target_met', 'week_id']);
  });
  it('change_log', async () => {
    expect(await columnsOf('change_log')).toEqual(['at', 'entity', 'entity_id', 'op', 'rev', 'seq']);
  });
});

describe('constraints', () => {
  beforeEach(() => rawCycle(h.db));

  it('fills in defaults', async () => {
    const [goal] = await h.db.select("SELECT why, description, position, carry_over, outcome FROM goals WHERE id = 'g1'");
    expect(goal).toEqual({ why: '', description: '', position: 0, carry_over: 0, outcome: null });
    const [task] = await h.db.select("SELECT notes, status, added_after_lock FROM tasks WHERE id = 'task1'");
    expect(task).toEqual({ notes: '', status: 'open', added_after_lock: 0 });
    await rawInsert(h.db, 'calendars', { id: 'k', name: 'K', color: '#000' });
    const [cal] = await h.db.select('SELECT visible, is_default, default_reminders FROM calendars');
    expect(cal).toEqual({ visible: 1, is_default: 0, default_reminders: '[]' });
  });

  const bad: Array<[string, string, Record<string, unknown>]> = [
    ['unknown cycle status', 'cycles', { id: 'x', name: 'x', start_date: '2028-01-03', end_date: '2028-04-02', status: 'paused' }],
    ['week 14', 'weeks', { id: 'x', cycle_id: 'c1', week_no: 14, start_date: 'a', end_date: 'b' }],
    ['second week 1 in a cycle', 'weeks', { id: 'x', cycle_id: 'c1', week_no: 1, start_date: 'a', end_date: 'b' }],
    ['goal without a real cycle', 'goals', { id: 'x', cycle_id: 'nope', title: 'x' }],
    ['unknown goal outcome', 'goals', { id: 'x', cycle_id: 'c1', title: 'x', outcome: 'meh' }],
    ['tactic with weekly_target 0', 'tactics', { id: 'x', goal_id: 'g1', title: 'x', weekly_target: 0 }],
    ['unknown direction', 'lag_indicators', { id: 'x', goal_id: 'g1', name: 'x', baseline: 1, target: 2, direction: 'up' }],
    ['measurement in week 13', 'lag_measurements', { id: 'x', lag_indicator_id: 'l1', week_no: 13, value: 1, recorded_on: 'a' }],
    ['tactic task without a week', 'tasks', { id: 'x', title: 'x', tactic_id: 't1' }],
    ['unknown reminder owner type', 'reminders', { id: 'x', owner_type: 'goal', owner_id: 'g1', offset_minutes: 5 }],
    ['unknown review kind', 'review_records', { id: 'x', cycle_id: 'c1', kind: 'monthly' }],
    ['unknown metric type', 'metrics', { id: 'x', name: 'x', type: 'text' }],
    ['block type whose id is not its key', 'block_types', { id: 'x', key: 'y', label: 'x', color: 'x', default_minutes: 1, per: 'day', days: 'any' }],
  ];
  it.each(bad)('refuses: %s', async (_name, table, row) => {
    await expect(rawInsert(h.db, table, row)).rejects.toThrow(/constraint failed/);
  });

  it('allows a new row in place of a deleted one, but not of a live one', async () => {
    const m = { lag_indicator_id: 'l1', week_no: 3, value: 1, recorded_on: '2027-01-20' };
    await rawInsert(h.db, 'lag_measurements', { id: 'm1', ...m, deleted_at: STAMP });
    await rawInsert(h.db, 'lag_measurements', { id: 'm2', ...m });
    await expect(rawInsert(h.db, 'lag_measurements', { id: 'm3', ...m })).rejects.toThrow(/UNIQUE/);
  });

  it('event overrides are unique per occurrence', async () => {
    await rawInsert(h.db, 'calendars', { id: 'k', name: 'K', color: '#000' });
    await rawInsert(h.db, 'events', { id: 'e', calendar_id: 'k', title: 'E', start_local: 'a', end_local: 'b' });
    const o = { event_id: 'e', original_start: '2027-01-05T09:00' };
    await rawInsert(h.db, 'event_overrides', { id: 'o1', ...o });
    await expect(rawInsert(h.db, 'event_overrides', { id: 'o2', ...o })).rejects.toThrow(/UNIQUE/);
  });

  it('metric entries: derived id, one row per day even when deleted, and a value unless cleared', async () => {
    await rawInsert(h.db, 'metrics', { id: 'm', name: 'Focus', type: 'scale' });
    const e = { metric_id: 'm', entry_date: '2027-01-20' };
    await expect(rawInsert(h.db, 'metric_entries', { id: 'other', ...e, value: 1 })).rejects.toThrow(/CHECK/);
    await expect(rawInsert(h.db, 'metric_entries', { id: 'm:2027-01-20', ...e })).rejects.toThrow(/CHECK/);
    await rawInsert(h.db, 'metric_entries', { id: 'm:2027-01-20', ...e, deleted_at: STAMP });
    await expect(rawInsert(h.db, 'metric_entries', { id: 'm:2027-01-20', ...e, value: 1 })).rejects.toThrow(/UNIQUE/);
    const unique = await h.db.select("SELECT 1 FROM pragma_index_list('metric_entries') WHERE origin = 'u' AND partial = 0");
    expect(unique, 'a UNIQUE (metric_id, entry_date) inside CREATE TABLE').toHaveLength(1);
  });
});

it('has the indexes from DATA_MODEL §3', async () => {
  const count = async (t: string) =>
    (await h.db.select(`SELECT 1 FROM pragma_index_list('${t}') WHERE origin = 'c'`)).length;
  expect(await count('events')).toBe(4);
  expect(await count('metric_entries')).toBe(1);
});
