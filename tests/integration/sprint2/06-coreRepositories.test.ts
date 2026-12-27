/** Step 6: cycles, tasks and events. Cases: TC-CY-01, 02 (storage), TC-DP-02 (all or nothing), TC-DP-10. */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CycleRepository, WeekRepository, WeekScoreRepository } from '../../../src/data/repositories/cycleRepository';
import { EventOverrideRepository, EventRepository } from '../../../src/data/repositories/eventRepository';
import { TaskRepository } from '../../../src/data/repositories/taskRepository';
import { expectAppErrorAsync } from '../../support/expectAppError';
import { C1_WEEKS } from '../../support/fixtures';
import { openNodeDb } from '../../support/nodeDb';
import { openHarness, rawCycle, rawInsert, type Harness } from '../../support/repoHarness';

let h: Harness;
beforeEach(async () => {
  h = await openHarness();
});
afterEach(() => h?.db.close());

describe('6a cycles', () => {
  const C1 = { name: 'C1', startDate: '2027-01-04', scoreTarget: null };

  it('TC-CY-01: creates the cycle as a draft with its 13 weeks', async () => {
    const { cycle, weeks } = await new CycleRepository(h).createWithWeeks(C1);
    expect(cycle).toMatchObject({ name: 'C1', startDate: '2027-01-04', endDate: '2027-04-04', status: 'draft', scoreTarget: null });
    expect(weeks.map((w) => [w.weekNo, w.startDate, w.endDate])).toEqual(C1_WEEKS);
    expect(await new WeekRepository(h).listByCycle(cycle.id)).toEqual(weeks);
  });

  it('a start that is not a Monday is CYCLE_START_INVALID', async () => {
    await expectAppErrorAsync(new CycleRepository(h).createWithWeeks({ ...C1, startDate: '2027-01-05' }), 'CYCLE_START_INVALID');
  });

  it('TC-DP-02: if a week fails to save, no cycle remains either', async () => {
    h.db.failNextExecute(/INSERT INTO weeks/i);
    await expect(new CycleRepository(h).createWithWeeks(C1)).rejects.toThrow('Injected failure');
    expect(await h.db.select('SELECT id FROM cycles')).toEqual([]);
  });

  it('findOverlapping includes a shared last day, but not the day after', async () => {
    const repo = new CycleRepository(h);
    await repo.createWithWeeks({ ...C1, startDate: '2027-04-05', name: 'C2' });
    await repo.createWithWeeks(C1);
    expect((await repo.list()).map((c) => c.name)).toEqual(['C1', 'C2']);
    expect((await repo.findOverlapping('2027-04-04', '2027-04-04')).map((c) => c.name)).toEqual(['C1']);
    expect((await repo.findOverlapping('2027-04-04', '2027-04-05')).map((c) => c.name)).toEqual(['C1', 'C2']);
    expect(await repo.findOverlapping('2027-07-05', '2027-10-03')).toEqual([]);
  });

  it('finds the weeks due for lock and finalize', async () => {
    const cycles = new CycleRepository(h);
    const { cycle, weeks: all } = await cycles.createWithWeeks(C1);
    const weeks = new WeekRepository(h);
    const lock = async (day: string) => (await weeks.listDueForLock(day)).map((w) => w.weekNo);
    const finalize = async (day: string) => (await weeks.listDueForFinalize(day)).map((w) => w.weekNo);
    expect(await lock('2027-01-04')).toEqual([]);
    expect(await lock('2027-01-12')).toEqual([1, 2]);
    expect(await finalize('2027-01-10')).toEqual([]);
    expect(await finalize('2027-01-18')).toEqual([1, 2]);
    await weeks.update(all[0].id, { planLockedAt: 'x', finalizedAt: 'x' });
    expect(await lock('2027-01-12')).toEqual([2]);
    expect(await finalize('2027-01-18')).toEqual([2]);
    await cycles.update(cycle.id, { status: 'closed' });
    expect(await lock('2027-01-12')).toEqual([]);
    expect(await finalize('2027-01-18')).toEqual([]);
  });

  it('week scores: saved once, with null meaning "nothing planned"', async () => {
    const { weeks } = await new CycleRepository(h).createWithWeeks(C1);
    const repo = new WeekScoreRepository(h);
    expect(await repo.get(weeks[0].id)).toBeNull();
    const a = { weekId: weeks[0].id, planned: 7, completed: 6, score: 85.7, target: 85, targetMet: true };
    const b = { weekId: weeks[1].id, planned: 0, completed: 0, score: null, target: 85, targetMet: null };
    await repo.insert(a);
    await repo.insert(b);
    const computedAt = h.clock.now().toISOString();
    expect(await repo.get(weeks[0].id)).toEqual({ ...a, computedAt });
    expect(await repo.get(weeks[1].id)).toEqual({ ...b, computedAt });
    await expect(repo.insert(a)).rejects.toThrow(/UNIQUE/);
  });
});

describe('6b tasks', () => {
  const task = {
    listCalendarId: null, parentId: null, title: 'T', notes: '', dueDate: null, dueTime: null, status: 'open',
    completedAt: null, tacticId: 't1', weekId: 'w1', addedAfterLock: false, blockEventId: null,
  } as const;

  it('counts planned and completed tasks', async () => {
    await rawCycle(h.db); // adds one open task to w1
    const repo = new TaskRepository(h);
    await repo.insert({ ...task, status: 'done' });
    await repo.insert({ ...task, status: 'done', addedAfterLock: true });
    await repo.insert({ ...task, tacticId: null, status: 'done' }); // an ordinary task never counts
    const deleted = await repo.insert({ ...task, status: 'done' });
    await repo.softDelete(deleted.id);
    expect(await repo.countForScore('w1', false)).toEqual({ planned: 2, completed: 1 });
    expect(await repo.countForScore('w1', true)).toEqual({ planned: 3, completed: 2 });
    expect(await repo.countForScore('w2', false)).toEqual({ planned: 0, completed: 0 });
    expect(await repo.listByWeek('w1')).toHaveLength(3);
  });

  it('lists subtasks', async () => {
    const repo = new TaskRepository(h);
    const plain = { ...task, tacticId: null, weekId: null };
    const parent = await repo.insert(plain);
    const child = await repo.insert({ ...plain, parentId: parent.id });
    expect(await repo.listSubtasks(parent.id)).toEqual([child]);
  });
});

describe('6c events', () => {
  const event = {
    calendarId: 'k', description: '', location: '', allDay: false, color: null, blockType: null, rrule: null,
    seriesUntil: null, seriesParentId: null, cycleId: null,
  } as const;
  beforeEach(() => rawInsert(h.db, 'calendars', { id: 'k', name: 'K', color: '#000' }));

  it('single events: touching the edge of the range does not count', async () => {
    const repo = new EventRepository(h);
    await repo.insert({ ...event, title: 'ends at 09', start: '2027-01-05T08:00', end: '2027-01-05T09:00' });
    await repo.insert({ ...event, title: 'inside', start: '2027-01-05T10:00', end: '2027-01-05T11:00' });
    await repo.insert({ ...event, title: 'spans', start: '2027-01-04T00:00', end: '2027-01-08T00:00' });
    await repo.insert({ ...event, title: 'starts at 17', start: '2027-01-05T17:00', end: '2027-01-05T18:00' });
    await repo.insert({ ...event, title: 'series', start: '2027-01-05T10:00', end: '2027-01-05T11:00', rrule: 'FREQ=DAILY' });
    const found = await repo.listSingleInRange('2027-01-05T09:00', '2027-01-05T17:00');
    expect(found.map((e) => e.title)).toEqual(['spans', 'inside']);
    expect(found[1]).toMatchObject({ start: '2027-01-05T10:00', end: '2027-01-05T11:00', allDay: false });
  });

  it('series: open-ended or ending in or after the range', async () => {
    const repo = new EventRepository(h);
    const s = { ...event, start: '2027-01-04T09:00', end: '2027-01-04T10:00', rrule: 'FREQ=DAILY' };
    await repo.insert({ ...s, title: 'forever' });
    await repo.insert({ ...s, title: 'over', start: '2027-01-04T08:00', seriesUntil: '2027-01-08T08:00' });
    await repo.insert({ ...s, title: 'last one on the edge', start: '2027-01-04T10:00', seriesUntil: '2027-01-11T00:00' });
    await repo.insert({ ...s, title: 'later', start: '2027-01-18T00:00', end: '2027-01-18T01:00' });
    const found = await repo.listSeriesInRange('2027-01-11T00:00', '2027-01-18T00:00');
    expect(found.map((e) => e.title)).toEqual(['forever', 'last one on the edge']);
  });

  it('overrides', async () => {
    const events = new EventRepository(h);
    const repo = new EventOverrideRepository(h);
    const s = { ...event, title: 'S', start: '2027-01-04T09:00', end: '2027-01-04T10:00', rrule: 'FREQ=DAILY' };
    const [a, b, c] = [await events.insert(s), await events.insert(s), await events.insert(s)];
    const o = { cancelled: true, title: null, description: null, location: null, color: null, start: null, end: null };
    await repo.insert({ ...o, eventId: a.id, originalStart: '2027-01-06T09:00' });
    const moved = await repo.insert({ ...o, eventId: b.id, originalStart: '2027-01-05T09:00', cancelled: false, start: '2027-01-05T14:00' });
    await repo.insert({ ...o, eventId: c.id, originalStart: '2027-01-05T09:00' });
    expect(await repo.listByEvents([])).toEqual([]);
    expect((await repo.listByEvents([a.id, b.id])).map((x) => x.eventId)).toEqual([b.id, a.id]);
    expect(await repo.getForInstance(b.id, '2027-01-05T09:00')).toEqual(moved);
    expect(await repo.getForInstance(b.id, '2027-01-06T09:00')).toBeNull();
  });
});

describe('TC-DP-10 crash in the middle of a transaction (nothing to write: this checks steps 1 to 3)', () => {
  it('reopens cleanly without the partial data', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'csn12-s2-'));
    const path = join(dir, 'app.db');
    const file = await openHarness(path);
    const before = await file.db.select('SELECT * FROM settings ORDER BY key');
    file.db.close();

    const script = fileURLToPath(new URL('../../support/killMidTransaction.mjs', import.meta.url));
    const child = spawn(process.execPath, [script, path], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise<void>((resolve, reject) => {
      child.stdout.on('data', (data: Buffer) => data.toString().includes('ready') && resolve());
      child.on('exit', (code) => reject(new Error(`child exited early (${code})`)));
    });
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGKILL');
    await exited;

    const db = openNodeDb(path);
    try {
      expect(await db.select('PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }]);
      expect(await db.select('SELECT * FROM settings ORDER BY key')).toEqual(before);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20_000);
});
