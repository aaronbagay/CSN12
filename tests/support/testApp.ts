/**
 * Integration-test harness: a real SQLite database with the real migrations, a fake clock, sequential
 * ids and a fake notifier, wired into the real services.
 *
 *   const app = await createTestApp({ now: '2027-01-03T09:00' });
 *   const { cycle, weeks } = await createC1(app);
 *   app.clock.set('2027-01-04T08:00');
 *   await app.s.maintenance.run();
 *
 * `app.s` is the Services bundle from src/services/context.ts. `app.db` lets a test look at rows
 * directly with SQL when the observable effect is "what got stored" (column names: DATA_MODEL §3).
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeApp, type AppContext, type Services } from '../../src/services/context';
import { createRecurrenceEngine } from '../../src/domain/calendar/recurrenceEngine';
import { FakeClock } from './fakeClock';
import { FakeNotifier } from './fakeNotifier';
import { SeqIdGen } from './seqIdGen';
import { openNodeDb, type TestDb } from './nodeDb';
import { C1 } from './fixtures';

export interface TestApp {
  db: TestDb;
  clock: FakeClock;
  ids: SeqIdGen;
  notifier: FakeNotifier;
  deviceId: string;
  ctx: AppContext;
  s: Services;
  /** Close and open the same database file again with fresh services ("restart the app"). Needs { file: true }. */
  reopen(): Promise<TestApp>;
  close(): void;
}

export interface TestAppOptions {
  now?: string;
  deviceId?: string;
  /** Use a temp file instead of :memory: (needed for reopen() and the kill test). */
  file?: boolean;
  /** Id prefix (8 hex chars) so two simulated devices never generate the same id. */
  idPrefix?: string;
}

const tempDirs: string[] = [];

export async function createTestApp(opts: TestAppOptions = {}): Promise<TestApp> {
  let path = ':memory:';
  if (opts.file) {
    const dir = mkdtempSync(join(tmpdir(), 'csn12-test-'));
    tempDirs.push(dir);
    path = join(dir, 'app.db');
  }
  return boot(path, {
    clock: new FakeClock(opts.now ?? '2027-01-03T09:00'),
    ids: new SeqIdGen(opts.idPrefix ?? '00000000'),
    deviceId: opts.deviceId ?? 'device-A',
  });
}

async function boot(
  path: string,
  shared: { clock: FakeClock; ids: SeqIdGen; deviceId: string },
): Promise<TestApp> {
  const db = openNodeDb(path);
  const notifier = new FakeNotifier();
  const ctx: AppContext = {
    db,
    clock: shared.clock,
    ids: shared.ids,
    device: { deviceId: shared.deviceId },
    notifier,
    engine: createRecurrenceEngine(),
  };
  const s = await initializeApp(ctx);
  const app: TestApp = {
    db,
    clock: shared.clock,
    ids: shared.ids,
    notifier,
    deviceId: shared.deviceId,
    ctx,
    s,
    async reopen() {
      if (path === ':memory:') throw new Error('reopen() needs createTestApp({ file: true })');
      db.close();
      return boot(path, shared);
    },
    close() {
      db.close();
    },
  };
  return app;
}

/** Remove temp DB folders. Call from afterAll in files that use { file: true }. */
export function cleanupTempDirs(): void {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** Create the standard cycle C1 (2027-01-04). The clock should be before Jan 4 so it starts as a draft. */
export async function createC1(app: TestApp, opts: { scoreTarget?: number | null } = {}) {
  const cycle = await app.s.cycles.createCycle({
    name: C1.name,
    startDate: C1.startDate,
    scoreTarget: opts.scoreTarget ?? null,
  });
  const weeks = await app.s.cycles.listWeeks(cycle.id);
  const week = (n: number) => {
    const w = weeks.find((x) => x.weekNo === n);
    if (!w) throw new Error(`C1 has no week ${n}`);
    return w;
  };
  return { cycle, weeks, week };
}

export interface TacticSpec {
  title: string;
  weeklyTarget: number;
  preferredDays?: string | null;
  blockType?: 'strategic' | 'buffer' | 'breakout' | null;
}

/** Add one goal with the given tactics. Returns the goal and the tactics in the same order. */
export async function addGoalWithTactics(
  app: TestApp,
  cycleId: string,
  tactics: TacticSpec[],
  goalTitle = 'G1',
) {
  const { goal } = await app.s.goals.addGoal({ cycleId, title: goalTitle, why: 'because', description: '' });
  const created = [];
  for (const t of tactics) {
    created.push(
      await app.s.goals.addTactic({
        goalId: goal.id,
        title: t.title,
        weeklyTarget: t.weeklyTarget,
        preferredDays: t.preferredDays ?? null,
        blockType: t.blockType ?? null,
      }),
    );
  }
  return { goal, tactics: created };
}

/** Count rows with plain SQL. */
export async function count(app: TestApp, sqlFromWhere: string, params: unknown[] = []): Promise<number> {
  const [row] = await app.db.select<{ n: number }>(`SELECT COUNT(*) AS n ${sqlFromWhere}`, params);
  return Number(row.n);
}
