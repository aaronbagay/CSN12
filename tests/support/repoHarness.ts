/**
 * Harness for the Sprint 2 tests: a real in-memory SQLite database with your migrations, a fake clock and
 * predictable ids. Unlike testApp.ts it needs no services, so it works before Sprint 5.
 */
import { bundledMigrations, migrate } from '../../src/data/migrate';
import type { RepoContext } from '../../src/data/repositories/baseRepository';
import { FakeClock } from './fakeClock';
import { openNodeDb, type TestDb } from './nodeDb';
import { SeqIdGen } from './seqIdGen';

export interface Harness extends RepoContext {
  db: TestDb;
  clock: FakeClock;
}

export async function openHarness(path = ':memory:'): Promise<Harness> {
  const db = openNodeDb(path);
  const clock = new FakeClock('2027-01-03T09:00');
  await migrate(db, bundledMigrations(), { clock });
  return { db, clock, ids: new SeqIdGen(), device: { deviceId: 'device-A' } };
}

export const STAMP = '2027-01-01T00:00:00.000Z';

/** Insert a row with plain SQL, adding the standard columns. For tests that shouldn't depend on repositories. */
export async function rawInsert(db: TestDb, table: string, values: Record<string, unknown>): Promise<void> {
  const row: Record<string, unknown> = { rev: 1, created_at: STAMP, updated_at: STAMP, device_id: 'raw', ...values };
  const keys = Object.keys(row);
  await db.execute(
    `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(row),
  );
}

/** One cycle (c1), two weeks (w1, w2), goal (g1), tactic (t1), lag indicator (l1) and tactic task (task1). */
export async function rawCycle(db: TestDb): Promise<void> {
  await rawInsert(db, 'cycles', { id: 'c1', name: 'C1', start_date: '2027-01-04', end_date: '2027-04-04', status: 'active' });
  await rawInsert(db, 'weeks', { id: 'w1', cycle_id: 'c1', week_no: 1, start_date: '2027-01-04', end_date: '2027-01-10' });
  await rawInsert(db, 'weeks', { id: 'w2', cycle_id: 'c1', week_no: 2, start_date: '2027-01-11', end_date: '2027-01-17' });
  await rawInsert(db, 'goals', { id: 'g1', cycle_id: 'c1', title: 'G1' });
  await rawInsert(db, 'tactics', { id: 't1', goal_id: 'g1', title: 'T1', weekly_target: 1 });
  await rawInsert(db, 'lag_indicators', { id: 'l1', goal_id: 'g1', name: 'Weight', baseline: 80, target: 70, direction: 'decrease' });
  await rawInsert(db, 'tasks', { id: 'task1', title: 'Do it', tactic_id: 't1', week_id: 'w1' });
}
