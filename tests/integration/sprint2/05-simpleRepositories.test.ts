/** Step 5: the small repositories. Uses the raw cycle c1 with goal g1, tactic t1 and lag indicator l1. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BlockTypeRepository } from '../../../src/data/repositories/blockTypeRepository';
import { CalendarRepository } from '../../../src/data/repositories/calendarRepository';
import { GoalRepository } from '../../../src/data/repositories/goalRepository';
import { LagIndicatorRepository, LagMeasurementRepository } from '../../../src/data/repositories/lagRepository';
import { ReminderRepository } from '../../../src/data/repositories/reminderRepository';
import { ReviewRepository } from '../../../src/data/repositories/reviewRepository';
import { SettingsRepository } from '../../../src/data/repositories/settingsRepository';
import { TacticRepository } from '../../../src/data/repositories/tacticRepository';
import { expectAppErrorAsync } from '../../support/expectAppError';
import { openHarness, rawCycle, type Harness } from '../../support/repoHarness';

let h: Harness;
beforeEach(async () => {
  h = await openHarness();
  await rawCycle(h.db);
});
afterEach(() => h?.db.close());

describe('5a settings', () => {
  it('get, set (new and existing) and getAll', async () => {
    const repo = new SettingsRepository(h);
    expect(await repo.get('nope')).toBeNull();
    await repo.set('color', 'red');
    await repo.set('color', 'blue');
    expect(await repo.get('color')).toBe('blue');
    expect(await repo.getAll()).toMatchObject({ color: 'blue', score_target: '85' });
    const rows = await h.db.select("SELECT updated_at FROM settings WHERE key = 'color'");
    expect(rows).toEqual([{ updated_at: h.clock.now().toISOString() }]);
  });
});

describe('5b block types', () => {
  it('lists the seeded types with real booleans, and saves edits', async () => {
    const repo = new BlockTypeRepository(h);
    expect((await repo.list()).map((b) => [b.key, b.enabled])).toEqual([['breakout', true], ['buffer', true], ['strategic', true]]);
    expect(await repo.update('buffer', { enabled: false, maxMinutes: null })).toMatchObject({ enabled: false, maxMinutes: null, rev: 2 });
  });
  it('cannot be deleted', async () => {
    const repo = new BlockTypeRepository(h);
    await expectAppErrorAsync(repo.softDelete('buffer'), 'BLOCK_TYPE_PROTECTED');
    expect(await repo.list()).toHaveLength(3);
  });
});

describe('5c calendars', () => {
  it('keeps default reminders as a list, and finds the default calendar', async () => {
    const repo = new CalendarRepository(h);
    expect(await repo.getDefault()).toBeNull();
    await repo.insert({ name: 'Work', color: '#111', visible: false, isDefault: false, defaultReminders: [] });
    await repo.insert({ name: 'Personal', color: '#222', visible: true, isDefault: true, defaultReminders: [10, 60] });
    expect(await repo.getDefault()).toMatchObject({ name: 'Personal', visible: true, defaultReminders: [10, 60] });
    expect((await repo.list()).map((c) => c.name)).toEqual(['Personal', 'Work']);
  });
});

const goal = { cycleId: 'c1', why: '', description: '', outcome: null, outcomeNote: null, carryOver: false, sourceGoalId: null };

describe('5d goals', () => {
  it('lists a cycle by position', async () => {
    const repo = new GoalRepository(h);
    await repo.insert({ ...goal, title: 'Third', position: 3 });
    await repo.insert({ ...goal, title: 'Second', position: 2, carryOver: true });
    const goals = await repo.listByCycle('c1');
    expect(goals.map((g) => [g.title, g.carryOver])).toEqual([['G1', false], ['Second', true], ['Third', false]]);
    expect(await repo.listByCycle('other')).toEqual([]);
  });
});

describe('5e lag indicators and measurements', () => {
  it('lists indicators by goal', async () => {
    const list = await new LagIndicatorRepository(h).listByGoal('g1');
    expect(list).toEqual([expect.objectContaining({ id: 'l1', baseline: 80, target: 70, direction: 'decrease' })]);
  });
  it('a second value for the same week replaces the first', async () => {
    const repo = new LagMeasurementRepository(h);
    const base = { lagIndicatorId: 'l1', recordedOn: '2027-01-20' };
    await repo.record({ ...base, weekNo: 3, value: 78 });
    await repo.record({ ...base, weekNo: 0, value: 80 });
    await repo.record({ ...base, weekNo: 3, value: 77 });
    expect((await repo.listByIndicator('l1')).map((m) => [m.weekNo, m.value, m.rev])).toEqual([[0, 80, 1], [3, 77, 2]]);
  });
});

describe('5f tactics', () => {
  it('listActiveForWeek skips archived tactics, later ones, and deleted goals', async () => {
    const repo = new TacticRepository(h);
    const goals = new GoalRepository(h);
    const deleted = await goals.insert({ ...goal, title: 'Deleted', position: 9 });
    const t = { goalId: 'g1', description: '', weeklyTarget: 3, preferredDays: 'MO,WE', blockType: null, activeFromWeek: 1, archivedAt: null };
    await repo.insert({ ...t, title: 'From 6', activeFromWeek: 6 });
    await repo.insert({ ...t, title: 'Archived', archivedAt: '2027-01-02T00:00:00.000Z' });
    await repo.insert({ ...t, title: 'Orphan', goalId: deleted.id });
    await goals.softDelete(deleted.id);
    const titles = async (week: number) => (await repo.listActiveForWeek('c1', week)).map((x) => x.title).sort();
    expect(await titles(5)).toEqual(['T1']);
    expect(await titles(6)).toEqual(['From 6', 'T1']);
    expect(await repo.listActiveForWeek('other', 6)).toEqual([]);
    expect(await repo.listByGoal('g1')).toHaveLength(3);
  });
});

describe('5g reminders', () => {
  it('lists and deletes by owner, leaving other owners alone', async () => {
    const repo = new ReminderRepository(h);
    const r = { ownerType: 'event', ownerId: 'e1', method: 'notification' } as const;
    await repo.insert({ ...r, offsetMinutes: 60 });
    await repo.insert({ ...r, offsetMinutes: 10 });
    await repo.insert({ ...r, ownerType: 'task', offsetMinutes: 5 });
    expect((await repo.listByOwner('event', 'e1')).map((x) => x.offsetMinutes)).toEqual([10, 60]);
    await repo.deleteByOwner('event', 'e1');
    expect(await repo.listByOwner('event', 'e1')).toEqual([]);
    expect(await repo.listByOwner('task', 'e1')).toHaveLength(1);
    expect(await h.db.select('SELECT rev FROM reminders WHERE deleted_at IS NOT NULL')).toEqual([{ rev: 2 }, { rev: 2 }]);
  });
});

describe('5h reviews', () => {
  it('finds the weekly and the cycle review', async () => {
    const repo = new ReviewRepository(h);
    const r = { cycleId: 'c1', wentWell: 'w', wentPoorly: '', lessons: '', adjustments: '' };
    expect(await repo.getWeekly('w1')).toBeNull();
    const weekly = await repo.insert({ ...r, weekId: 'w1', kind: 'weekly' });
    const cycle = await repo.insert({ ...r, weekId: null, kind: 'cycle' });
    expect(await repo.getWeekly('w1')).toEqual(weekly);
    expect(await repo.getForCycle('c1')).toEqual(cycle);
  });
});
