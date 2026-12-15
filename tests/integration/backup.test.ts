/**
 * Cases: TC-DP-05, 06, 11..19
 * Export/Replace/Merge via BackupService.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   backup.exportJson(): Promise<BackupFile>
 *     BackupFile = { format: 'csn12-backup'; version: 1; exported_at; schema_version; device_id;
 *                    tables: Record<tableName, Array<Record<column, value>>> }   (rows exactly as stored, snake_case)
 *   backup.importJson(file: unknown, mode: 'replace' | 'merge'): Promise<{
 *       inserted: number; updated: number; deleted: number; skipped: number;
 *       rejected: { table: string; id: string; reason: string }[];
 *   }>
 *     invalid format or newer schema_version: AppError IMPORT_INVALID, nothing changes
 *
 * Two simulated devices (A and B) are two databases with different device ids and id prefixes.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { addGoalWithTactics, createC1, createTestApp, type TestApp } from '../support/testApp';
import { tableDigests } from '../support/dbInspect';
import { expectAppErrorAsync } from '../support/expectAppError';

const open: TestApp[] = [];
afterEach(() => {
  for (const a of open.splice(0)) a.close();
});

async function device(name: 'A' | 'B') {
  const app = await createTestApp({
    now: '2027-01-03T09:00',
    deviceId: `device-${name}`,
    idPrefix: name === 'A' ? 'aaaaaaaa' : 'bbbbbbbb',
  });
  open.push(app);
  return app;
}

type Row = Record<string, unknown>;
type BackupFile = { format: string; schema_version: number; tables: Record<string, Row[]> };
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const exportOf = async (app: TestApp) => clone((await app.s.backup.exportJson()) as unknown as BackupFile);
const eventRow = (file: BackupFile, id: string) => file.tables.events.find((r) => r.id === id)!;

/** A bit of everything: cycle, goals, lag, tactics, a plan with completions, events with an override and reminders, a vision. */
async function seedRichData(app: TestApp) {
  const c1 = await createC1(app);
  const { goal } = await addGoalWithTactics(app, c1.cycle.id, [
    { title: 'A', weeklyTarget: 3, preferredDays: 'MO,WE,FR' },
    { title: 'B', weeklyTarget: 1, blockType: 'strategic' },
  ]);
  const lag = await app.s.goals.addLagIndicator({ goalId: goal.id, name: 'kg', unit: 'kg', baseline: 80, target: 70, direction: 'decrease' });
  await app.s.goals.recordMeasurement({ lagIndicatorId: lag.id, weekNo: 0, value: 80 });
  await app.s.cycles.createVision('one_year', 'This year');
  app.clock.set('2027-01-04T08:00');
  await app.s.maintenance.run();
  const tasks = await app.s.plan.generateWeekPlan(c1.week(1).id);
  await app.s.plan.completeTask(tasks[0].id);
  const { event } = await app.s.calendar.createEvent({
    title: 'Series',
    start: '2027-01-04T09:00',
    end: '2027-01-04T10:00',
    rrule: 'FREQ=DAILY;COUNT=5',
    reminders: [10],
  });
  await app.s.calendar.editEvent({ eventId: event.id, originalStart: '2027-01-06T09:00', scope: 'this', patch: { title: 'Wed' } });
  await app.s.calendar.createTask({ title: 'General task', dueDate: '2027-01-07' });
  app.clock.set('2027-01-11T08:00');
  await app.s.maintenance.run(); // finalizes W1 -> week_scores row
  return { c1 };
}

describe('TC-DP-05 export, wipe, import (replace)', () => {
  it('restores every table exactly', async () => {
    const a = await device('A');
    await seedRichData(a);
    const file = await exportOf(a);
    expect(file.format).toBe('csn12-backup');

    const fresh = await createTestApp({ now: '2027-01-11T09:00', deviceId: 'device-A', idPrefix: 'cccccccc' });
    open.push(fresh);
    await fresh.s.backup.importJson(file, 'replace');

    expect(await tableDigests(fresh.db)).toEqual(await tableDigests(a.db));
  });

  it('recomputes week_scores for finalized weeks instead of exporting them', async () => {
    const a = await device('A');
    await seedRichData(a);
    const file = await exportOf(a);
    expect(Object.keys(file.tables)).not.toContain('week_scores');
    expect(Object.keys(file.tables)).not.toContain('change_log');

    const b = await device('B');
    await b.s.backup.importJson(file, 'replace');
    const q = 'SELECT week_id, planned, completed, score FROM week_scores ORDER BY week_id';
    expect(await b.db.select(q)).toEqual(await a.db.select(q));
  });
});

describe('TC-DP-06 invalid files are refused without touching the database', () => {
  it.each([
    ['wrong format', (f: BackupFile) => ({ ...f, format: 'something-else' })],
    ['newer schema', (f: BackupFile) => ({ ...f, schema_version: f.schema_version + 1 })],
    ['not an object', () => 'garbage'],
  ])('%s', async (_name, mangle) => {
    const a = await device('A');
    await seedRichData(a);
    const before = await tableDigests(a.db);
    const file = await exportOf(a);
    for (const mode of ['replace', 'merge'] as const) {
      await expectAppErrorAsync(a.s.backup.importJson(mangle(file), mode), 'IMPORT_INVALID');
    }
    expect(await tableDigests(a.db)).toEqual(before);
  });
});

describe('TC-DP-12 moving to a new device (replace)', () => {
  it('B ends up identical to A but keeps its own device_id', async () => {
    const a = await device('A');
    await seedRichData(a);
    const b = await device('B');
    await b.s.backup.importJson(await exportOf(a), 'replace');

    expect(await tableDigests(b.db)).toEqual(await tableDigests(a.db));
    expect(await b.s.settings.get('device_id')).toBe('device-B');
  });

  it('B’s next writes are stamped with B’s device id', async () => {
    const a = await device('A');
    await seedRichData(a);
    const b = await device('B');
    await b.s.backup.importJson(await exportOf(a), 'replace');
    const { event } = await b.s.calendar.createEvent({ title: 'on B', start: '2027-01-12T09:00', end: '2027-01-12T10:00' });
    const [row] = await b.db.select<{ device_id: string }>('SELECT device_id FROM events WHERE id = $1', [event.id]);
    expect(row.device_id).toBe('device-B');
  });
});

/** A and B start from the same data (B replace-imports A). */
async function twinDevices() {
  const a = await device('A');
  await seedRichData(a);
  const b = await device('B');
  b.clock.set(a.clock.nowLocal());
  await b.s.backup.importJson(await exportOf(a), 'replace');
  return { a, b };
}

describe('TC-DP-11 merge keeps the higher rev per row', () => {
  it('A’s edited row wins on B; B’s edited row is kept', async () => {
    const { a, b } = await twinDevices();
    const e1 = (await a.s.calendar.createEvent({ title: 'e1', start: '2027-01-12T09:00', end: '2027-01-12T10:00' })).event;
    const e2 = (await a.s.calendar.createEvent({ title: 'e2', start: '2027-01-13T09:00', end: '2027-01-13T10:00' })).event;
    await b.s.backup.importJson(await exportOf(a), 'merge'); // B now has e1, e2 at rev 1

    await a.s.calendar.editEvent({ eventId: e1.id, originalStart: e1.start, scope: 'all', patch: { title: 'e1 by A' } });
    await b.s.calendar.editEvent({ eventId: e2.id, originalStart: e2.start, scope: 'all', patch: { title: 'e2 by B' } });
    await b.s.calendar.editEvent({ eventId: e2.id, originalStart: e2.start, scope: 'all', patch: { title: 'e2 by B again' } });

    const summary = await b.s.backup.importJson(await exportOf(a), 'merge');
    expect(summary.updated).toBeGreaterThanOrEqual(1);
    const titles = Object.fromEntries(
      (await b.db.select<{ id: string; title: string }>('SELECT id, title FROM events')).map((r) => [r.id, r.title]),
    );
    expect(titles[e1.id]).toBe('e1 by A');
    expect(titles[e2.id]).toBe('e2 by B again');
  });

  it('incoming rows keep their rev, updated_at and device_id (not re-stamped)', async () => {
    const { a, b } = await twinDevices();
    const { event } = await a.s.calendar.createEvent({ title: 'from A', start: '2027-01-12T09:00', end: '2027-01-12T10:00' });
    const file = await exportOf(a);
    b.clock.advanceDays(3);
    await b.s.backup.importJson(file, 'merge');
    const [row] = await b.db.select<Row>('SELECT rev, updated_at, device_id FROM events WHERE id = $1', [event.id]);
    const src = eventRow(file, event.id);
    expect(row).toEqual({ rev: src.rev, updated_at: src.updated_at, device_id: 'device-A' });
  });
});

describe('TC-DP-15 tombstones', () => {
  it('an incoming tombstone with a higher rev deletes the live row; an older one does not', async () => {
    const b = await device('B');
    const { event } = await b.s.calendar.createEvent({ title: 'x', start: '2027-01-12T09:00', end: '2027-01-12T10:00' });
    b.clock.advanceMinutes(10);
    await b.s.calendar.editEvent({ eventId: event.id, originalStart: event.start, scope: 'all', patch: { title: 'x2' } }); // rev 2
    const base = await exportOf(b);
    const localUpdated = Date.parse(String(eventRow(base, event.id).updated_at));
    const hourBefore = new Date(localUpdated - 3_600_000).toISOString();
    const hourAfter = new Date(localUpdated + 3_600_000).toISOString();

    // Older tombstone (rev 2, earlier updated_at): local live row kept.
    const older = clone(base);
    Object.assign(eventRow(older, event.id), { rev: 2, deleted_at: hourBefore, updated_at: hourBefore });
    await b.s.backup.importJson(older, 'merge');
    let [row] = await b.db.select<Row>('SELECT deleted_at FROM events WHERE id = $1', [event.id]);
    expect(row.deleted_at).toBeNull();

    // Newer tombstone (rev 3): row deleted.
    const newer = clone(base);
    Object.assign(eventRow(newer, event.id), { rev: 3, deleted_at: hourAfter, updated_at: hourAfter, device_id: 'device-A' });
    const summary = await b.s.backup.importJson(newer, 'merge');
    expect(summary.deleted).toBe(1);
    [row] = await b.db.select<Row>('SELECT deleted_at FROM events WHERE id = $1', [event.id]);
    expect(row.deleted_at).not.toBeNull();
  });
});

describe('TC-DP-16 merge is idempotent and atomic', () => {
  it('merging the same file twice changes nothing the second time', async () => {
    const a = await device('A');
    await seedRichData(a);
    const b = await device('B');
    const file = await exportOf(a);
    await b.s.backup.importJson(file, 'merge');
    const after1 = await tableDigests(b.db);

    const second = await b.s.backup.importJson(file, 'merge');
    expect(second).toMatchObject({ inserted: 0, updated: 0, deleted: 0, rejected: [] });
    expect(second.skipped).toBeGreaterThan(0);
    expect(await tableDigests(b.db)).toEqual(after1);
  });

  it('a failure midway applies nothing', async () => {
    const a = await device('A');
    await seedRichData(a);
    const b = await device('B');
    const before = await tableDigests(b.db);

    b.db.failNextExecute(/INSERT\s+INTO\s+tasks/i); // tasks come late in dependency order
    await expect(b.s.backup.importJson(await exportOf(a), 'merge')).rejects.toThrow();
    expect(await tableDigests(b.db)).toEqual(before);
  });
});

describe('TC-DP-17 integrity rejections', () => {
  it('an overlapping cycle and an orphan goal are rejected and listed; local rows untouched', async () => {
    const b = await device('B');
    const c1 = await createC1(b);
    const { goal } = await addGoalWithTactics(b, c1.cycle.id, [], 'Local goal');
    const before = await tableDigests(b.db);
    const file = await exportOf(b);

    const cycleRow = file.tables.cycles.find((r) => r.id === c1.cycle.id)!;
    file.tables.cycles.push({ ...cycleRow, id: 'incoming-cycle', name: 'Overlap', start_date: '2027-02-01', end_date: '2027-05-02' });
    const goalRow = file.tables.goals.find((r) => r.id === goal.id)!;
    file.tables.goals.push({ ...goalRow, id: 'orphan-goal', cycle_id: 'missing-cycle' });

    const summary = await b.s.backup.importJson(file, 'merge');
    expect(summary.rejected).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ table: 'cycles', id: 'incoming-cycle' }),
        expect.objectContaining({ table: 'goals', id: 'orphan-goal' }),
      ]),
    );
    expect(summary.inserted).toBe(0);
    expect(await tableDigests(b.db)).toEqual(before);
  });
});

describe('TC-DP-18 merge may change history', () => {
  it('extra completions in a finalized week are applied and week_scores recomputed', async () => {
    const b = await device('B');
    const c1 = await createC1(b);
    await addGoalWithTactics(b, c1.cycle.id, [{ title: 'T', weeklyTarget: 3 }]);
    b.clock.set('2027-01-04T08:00');
    await b.s.maintenance.run();
    const tasks = await b.s.plan.generateWeekPlan(c1.week(1).id);
    await b.s.plan.completeTask(tasks[0].id);
    b.clock.set('2027-01-11T08:00');
    await b.s.maintenance.run(); // W1 finalized at 1/3

    const file = await exportOf(b);
    for (const row of file.tables.tasks.filter((r) => r.week_id === c1.week(1).id && r.status === 'open')) {
      Object.assign(row, {
        status: 'done',
        completed_at: '2027-01-09T10:00:00.000Z',
        rev: Number(row.rev) + 1,
        updated_at: '2027-01-09T10:00:00.000Z',
        device_id: 'device-A',
      });
    }
    const summary = await b.s.backup.importJson(file, 'merge');
    expect(summary.updated).toBe(2);

    const [snap] = await b.db.select<{ completed: number; score: number }>(
      'SELECT completed, score FROM week_scores WHERE week_id = $1',
      [c1.week(1).id],
    );
    expect(snap).toEqual({ completed: 3, score: 100 });
  });
});

describe('TC-DP-19 two devices exchange files both ways', () => {
  it('both end with e1 and e2 and identical checksums', async () => {
    const a = await device('A');
    const b = await device('B');
    await a.s.calendar.createEvent({ title: 'e1', start: '2027-01-05T09:00', end: '2027-01-05T10:00' });
    await b.s.calendar.createEvent({ title: 'e2', start: '2027-01-06T09:00', end: '2027-01-06T10:00' });

    await b.s.backup.importJson(await exportOf(a), 'merge');
    await a.s.backup.importJson(await exportOf(b), 'merge');

    const titles = async (app: TestApp) =>
      (await app.db.select<{ title: string }>('SELECT title FROM events WHERE deleted_at IS NULL ORDER BY title')).map((r) => r.title);
    expect(await titles(a)).toEqual(['e1', 'e2']);
    expect(await titles(b)).toEqual(['e1', 'e2']);
    expect(await tableDigests(a.db)).toEqual(await tableDigests(b.db));
  });
});
