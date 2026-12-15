/**
 * Cases: TC-TB-01, 08, 09, 13
 * Seeded block types, settings edits, placing tasks in blocks.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   blocks.listBlockTypes(): Promise<BlockType[]>                 (BlockType from domain/twelveweek/blockRules.ts)
 *   blocks.updateBlockType(key, patch: Partial<Omit<BlockType, 'key'>>): Promise<BlockType>
 *   blocks.deleteBlockType(key)                                   seeded types: AppError BLOCK_TYPE_PROTECTED
 *   blocks.weekCompliance(range): Promise<BlockWarning[]>
 *   blocks.placeTaskInBlock(taskId, eventId)
 *   calendar.createEvent(...) returns { event, warnings } where warnings = weekCompliance of the event's week
 *   when the event has a blockType (empty otherwise). Warnings never stop the save.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addGoalWithTactics, cleanupTempDirs, count, createC1, createTestApp, type TestApp } from '../support/testApp';
import { C1_W1_RANGE, SEED_BLOCK_TYPES } from '../support/fixtures';
import { expectAppErrorAsync } from '../support/expectAppError';

let app: TestApp;
beforeEach(async () => {
  app = await createTestApp({ now: '2027-01-03T09:00', file: true });
});
afterEach(() => app?.close());
afterAll(() => cleanupTempDirs());

describe('TC-TB-01 seeded block types', () => {
  it('has strategic (180), buffer (30-60, default 30), breakout (max 180)', async () => {
    const types = Object.fromEntries((await app.s.blocks.listBlockTypes()).map((t) => [t.key, t]));
    expect(Object.keys(types).sort()).toEqual(['breakout', 'buffer', 'strategic']);
    expect(types.strategic).toMatchObject({ defaultMinutes: 180, minMinutes: 180, maxMinutes: null, per: 'week', enabled: true });
    expect(types.buffer).toMatchObject({ defaultMinutes: 30, minMinutes: 30, maxMinutes: 60, per: 'day', days: 'workdays' });
    expect(types.breakout).toMatchObject({ defaultMinutes: 180, minMinutes: null, maxMinutes: 180, per: 'week' });
  });

  it('uses the fixed ids so devices converge on merge', async () => {
    const rows = await app.db.select<{ id: string }>('SELECT id FROM block_types ORDER BY id');
    expect(rows.map((r) => r.id)).toEqual(['breakout', 'buffer', 'strategic']);
  });

  it('matches the unit-test fixture', async () => {
    const pick = ({ key, defaultMinutes, minMinutes, maxMinutes, per, days }: (typeof SEED_BLOCK_TYPES)[number]) => ({
      key,
      defaultMinutes,
      minMinutes,
      maxMinutes,
      per,
      days,
    });
    const live = (await app.s.blocks.listBlockTypes()).map(pick).sort((a, b) => a.key.localeCompare(b.key));
    expect(live).toEqual(SEED_BLOCK_TYPES.map(pick).sort((a, b) => a.key.localeCompare(b.key)));
  });
});

describe('warnings never block saving (TC-TB-02 end to end)', () => {
  it('a 2-hour strategic block is saved and reported as STRATEGIC_TOO_SHORT', async () => {
    const { event, warnings } = await app.s.calendar.createEvent({
      title: 'Deep work',
      start: '2027-01-05T09:00',
      end: '2027-01-05T11:00',
      blockType: 'strategic',
    });
    expect(warnings.map((w) => w.code)).toContain('STRATEGIC_TOO_SHORT');
    expect(await count(app, 'FROM events WHERE id = $1', [event.id])).toBe(1);
  });
});

describe('TC-TB-08 limits come from settings', () => {
  it('after lowering the strategic minimum to 120, a 120-minute block has no length warning', async () => {
    await app.s.blocks.updateBlockType('strategic', { minMinutes: 120 });
    const { warnings } = await app.s.calendar.createEvent({
      title: 'Deep work',
      start: '2027-01-05T09:00',
      end: '2027-01-05T11:00',
      blockType: 'strategic',
    });
    expect(warnings.map((w) => w.code)).not.toContain('STRATEGIC_TOO_SHORT');
    expect(warnings.map((w) => w.code)).not.toContain('MISSING_STRATEGIC');
  });
});

describe('TC-TB-09 placing a tactic task in a block', () => {
  it('links the task to the block and it still counts for the score', async () => {
    const c1 = await createC1(app);
    await addGoalWithTactics(app, c1.cycle.id, [{ title: 'Write', weeklyTarget: 2, blockType: 'strategic' }]);
    const [task] = await app.s.plan.generateWeekPlan(c1.week(1).id);
    expect(task.blockEventId).toBeNull(); // no link until the user places it
    const { event } = await app.s.calendar.createEvent({
      title: 'Deep work',
      start: '2027-01-05T09:00',
      end: '2027-01-05T12:00',
      blockType: 'strategic',
    });

    const before = await app.s.scores.weekScore(c1.week(1).id);
    await app.s.blocks.placeTaskInBlock(task.id, event.id);

    const [row] = await app.db.select<{ block_event_id: string }>('SELECT block_event_id FROM tasks WHERE id = $1', [task.id]);
    expect(row.block_event_id).toBe(event.id);
    expect(await app.s.scores.weekScore(c1.week(1).id)).toEqual(before);
  });
});

describe('TC-TB-13 editing block types', () => {
  it('edits persist after restart; a disabled type gives no warning; seeded types cannot be deleted', async () => {
    await app.s.blocks.updateBlockType('buffer', {
      label: 'Admin time',
      color: '#123456',
      minMinutes: 20,
      maxMinutes: 45,
      days: 'any',
    });
    await app.s.blocks.updateBlockType('breakout', { enabled: false });

    app = await app.reopen();

    const types = Object.fromEntries((await app.s.blocks.listBlockTypes()).map((t) => [t.key, t]));
    expect(types.buffer).toMatchObject({ label: 'Admin time', color: '#123456', minMinutes: 20, maxMinutes: 45, days: 'any' });
    expect(types.breakout.enabled).toBe(false);

    const codes = (await app.s.blocks.weekCompliance(C1_W1_RANGE)).map((w) => w.code);
    expect(codes).not.toContain('MISSING_BREAKOUT');
    expect(codes).toContain('MISSING_STRATEGIC');

    for (const key of ['strategic', 'buffer', 'breakout'] as const) {
      await expectAppErrorAsync(app.s.blocks.deleteBlockType(key), 'BLOCK_TYPE_PROTECTED');
    }
    expect(await count(app, 'FROM block_types WHERE deleted_at IS NULL')).toBe(3);
  });
});
