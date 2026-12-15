/**
 * Cases: TC-CY-03..06, TC-RV-11
 * CycleService + MaintenanceService.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   cycles.createCycle({ name, startDate, scoreTarget? }): Promise<Cycle>     (creates 13 weeks too)
 *   cycles.getCycle(id), cycles.listCycles(), cycles.listWeeks(cycleId): Promise<Week[]> (by weekNo)
 *   cycles.createVision(scope, body), cycles.updateVision(id, body), cycles.getVision(scope): Promise<Vision | null>
 *   maintenance.run()
 *   review.closeCycle(cycleId)
 *   Cycle = { id; name; startDate; endDate; status; scoreTarget; closedAt }
 *   Week  = { id; cycleId; weekNo; startDate; endDate; planLockedAt; finalizedAt }
 *   Vision = { id; scope: 'three_year' | 'one_year'; body }
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { count, createC1, createTestApp, type TestApp } from '../support/testApp';
import { C1, C1_WEEKS } from '../support/fixtures';
import { expectAppErrorAsync } from '../support/expectAppError';

let app: TestApp;
beforeEach(async () => {
  app = await createTestApp({ now: '2027-01-03T09:00' });
});
afterEach(() => app?.close());

describe('creating a cycle', () => {
  it('stores C1 as a draft with its 13 weeks', async () => {
    const { cycle, weeks } = await createC1(app);
    expect(cycle).toMatchObject({ name: 'C1', startDate: C1.startDate, endDate: C1.endDate, status: 'draft' });
    expect(weeks.map((w) => [w.weekNo, w.startDate, w.endDate])).toEqual(C1_WEEKS);
    expect(weeks.every((w) => w.planLockedAt === null && w.finalizedAt === null)).toBe(true);
  });

  it('rejects a start that is not a Monday (and writes nothing)', async () => {
    await expectAppErrorAsync(app.s.cycles.createCycle({ name: 'X', startDate: '2027-01-05' }), 'CYCLE_START_INVALID');
    expect(await count(app, 'FROM cycles')).toBe(0);
    expect(await count(app, 'FROM weeks')).toBe(0);
  });
});

describe('TC-CY-03 cycles may not overlap', () => {
  it('rejects a cycle starting 2027-03-29 (inside C1) and accepts 2027-04-05', async () => {
    await createC1(app);
    await expectAppErrorAsync(app.s.cycles.createCycle({ name: 'C2', startDate: '2027-03-29' }), 'CYCLE_OVERLAP');
    const c2 = await app.s.cycles.createCycle({ name: 'C2', startDate: '2027-04-05' });
    expect(c2.startDate).toBe('2027-04-05');
  });

  it('a soft-deleted cycle does not block its dates', async () => {
    const { cycle } = await createC1(app);
    await app.db.execute("UPDATE cycles SET deleted_at = '2027-01-03T09:00:00.000Z' WHERE id = $1", [cycle.id]);
    await expect(app.s.cycles.createCycle({ name: 'again', startDate: C1.startDate })).resolves.toBeTruthy();
  });

  it('the database trigger also refuses an overlapping insert that bypasses the service', async () => {
    await createC1(app);
    await expect(
      app.db.execute(
        `INSERT INTO cycles (id, name, start_date, end_date, status, rev, created_at, updated_at, device_id)
         VALUES ('raw', 'raw', '2027-02-01', '2027-05-02', 'draft', 1, 'x', 'x', 'device-A')`,
      ),
    ).rejects.toThrow(/CYCLE_OVERLAP/);
  });
});

describe('TC-CY-04 status follows the clock', () => {
  it('draft -> active -> review -> closed', async () => {
    const { cycle } = await createC1(app);
    const status = async () => (await app.s.cycles.getCycle(cycle.id)).status;

    app.clock.set('2027-01-03T23:00');
    await app.s.maintenance.run();
    expect(await status()).toBe('draft');

    app.clock.set('2027-01-04T00:05');
    await app.s.maintenance.run();
    expect(await status()).toBe('active');

    app.clock.set('2027-03-29T08:00');
    await app.s.maintenance.run();
    expect(await status()).toBe('review');

    await app.s.review.closeCycle(cycle.id);
    const closed = await app.s.cycles.getCycle(cycle.id);
    expect(closed.status).toBe('closed');
    expect(closed.closedAt).not.toBeNull();
  });

  it('running maintenance twice changes nothing more', async () => {
    const { cycle } = await createC1(app);
    app.clock.set('2027-01-04T08:00');
    await app.s.maintenance.run();
    const [before] = await app.db.select<{ rev: number }>('SELECT rev FROM cycles WHERE id = $1', [cycle.id]);
    await app.s.maintenance.run();
    const [after] = await app.db.select<{ rev: number }>('SELECT rev FROM cycles WHERE id = $1', [cycle.id]);
    expect(after.rev).toBe(before.rev);
  });
});

describe('TC-CY-05 catching up after the app was closed', () => {
  it('jumping from 01-10 to 02-10 finalizes weeks 1-5 with snapshots; week 6 stays open', async () => {
    const { cycle, week } = await createC1(app);
    app.clock.set('2027-01-10T12:00');
    await app.s.maintenance.run();

    app.clock.set('2027-02-10T12:00');
    await app.s.maintenance.run();

    expect((await app.s.cycles.getCycle(cycle.id)).status).toBe('active');
    const weeks = await app.s.cycles.listWeeks(cycle.id);
    for (const n of [1, 2, 3, 4, 5]) {
      expect(weeks.find((w) => w.weekNo === n)!.finalizedAt, `week ${n}`).not.toBeNull();
    }
    expect(weeks.find((w) => w.weekNo === 6)!.finalizedAt).toBeNull();
    expect(await count(app, 'FROM week_scores')).toBe(5);
    expect(await count(app, 'FROM week_scores WHERE week_id = $1', [week(6).id])).toBe(0);
  });
});

describe('TC-CY-06 visions', () => {
  it('saves and edits the 3-year and 1-year vision; a second one_year is rejected', async () => {
    const three = await app.s.cycles.createVision('three_year', 'Three years out');
    const one = await app.s.cycles.createVision('one_year', 'This year');

    await app.s.cycles.updateVision(three.id, 'Three years out, edited');
    await app.s.cycles.updateVision(one.id, 'This year, edited');
    expect((await app.s.cycles.getVision('three_year'))!.body).toBe('Three years out, edited');
    expect((await app.s.cycles.getVision('one_year'))!.body).toBe('This year, edited');

    await expectAppErrorAsync(app.s.cycles.createVision('one_year', 'Another'), 'DUPLICATE');
    expect(await count(app, "FROM visions WHERE scope = 'one_year' AND deleted_at IS NULL")).toBe(1);
  });
});

describe('TC-RV-11 a draft activates on its start day', () => {
  it('a draft starting 2027-04-05 becomes active that day', async () => {
    const c2 = await app.s.cycles.createCycle({ name: 'C2', startDate: '2027-04-05' });
    app.clock.set('2027-04-04T23:59');
    await app.s.maintenance.run();
    expect((await app.s.cycles.getCycle(c2.id)).status).toBe('draft');
    app.clock.set('2027-04-05T00:00');
    await app.s.maintenance.run();
    expect((await app.s.cycles.getCycle(c2.id)).status).toBe('active');
  });
});
