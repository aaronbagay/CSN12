/**
 * Cases: TC-DP-02..04, 07, 08, 10
 * Migrations, transactions, soft delete, rev/change_log stamping, kill test (child process).
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects (src/data/migrate.ts):
 *   interface Migration { version: number; name: string; sql: string }
 *   bundledMigrations(): Migration[]                      the files in src/data/migrations, in order
 *   migrate(db, migrations, opts: { clock: Clock; backup?: () => Promise<void> }): Promise<{ applied: number[] }>
 *       applies only versions newer than schema_migrations; calls backup() once BEFORE the first pending one
 *       (never when nothing is pending); each migration in a transaction; throws AppError MIGRATION_FAILED
 * And: MaintenanceService.purgeTombstones({ olderThanDays }): Promise<number>   (rows removed)
 */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundledMigrations, migrate } from '../../src/data/migrate';
import { openNodeDb } from '../support/nodeDb';
import { cleanupTempDirs, count, createTestApp, type TestApp } from '../support/testApp';
import { C1_W1_RANGE } from '../support/fixtures';
import { expectAppErrorAsync } from '../support/expectAppError';

let app: TestApp;
beforeEach(async () => {
  app = await createTestApp({ now: '2027-01-04T09:00' });
});
afterEach(() => app?.close());
afterAll(() => cleanupTempDirs());

describe('TC-DP-02 multi-row writes are atomic', () => {
  it('if the reminder insert fails while creating an event, no event row remains', async () => {
    app.db.failNextExecute(/INSERT\s+INTO\s+reminders/i);
    await expect(
      app.s.calendar.createEvent({
        title: 'Atomic',
        start: '2027-01-05T09:00',
        end: '2027-01-05T10:00',
        reminders: [10],
      }),
    ).rejects.toThrow();
    expect(await count(app, "FROM events WHERE title = 'Atomic'")).toBe(0);
    expect(await count(app, 'FROM reminders')).toBe(0);
  });
});

describe('TC-DP-03 a new migration', () => {
  const next = () => {
    const bundled = bundledMigrations();
    const version = Math.max(...bundled.map((m) => m.version)) + 1;
    return { bundled, version };
  };

  it('takes a backup first, then applies and records it with a checksum', async () => {
    const { bundled, version } = next();
    const events: string[] = [];
    const result = await migrate(
      app.db,
      [...bundled, { version, name: 'test_extra', sql: 'CREATE TABLE test_extra (x INTEGER);' }],
      {
        clock: app.clock,
        backup: async () => {
          const [{ v }] = await app.db.select<{ v: number }>('SELECT MAX(version) AS v FROM schema_migrations');
          events.push(`backup at v${v}`);
        },
      },
    );
    expect(result.applied).toEqual([version]);
    expect(events).toEqual([`backup at v${version - 1}`]);
    const [row] = await app.db.select<{ name: string; checksum: string; applied_at: string }>(
      'SELECT name, checksum, applied_at FROM schema_migrations WHERE version = $1',
      [version],
    );
    expect(row.name).toBe('test_extra');
    expect(row.checksum.length).toBeGreaterThan(0);
    expect(await count(app, "FROM sqlite_master WHERE name = 'test_extra'")).toBe(1);
  });

  it('does nothing (and takes no backup) when already up to date', async () => {
    let backups = 0;
    const result = await migrate(app.db, bundledMigrations(), {
      clock: app.clock,
      backup: async () => {
        backups++;
      },
    });
    expect(result.applied).toEqual([]);
    expect(backups).toBe(0);
  });
});

describe('TC-DP-04 a failing migration', () => {
  it('is rolled back completely and reported as MIGRATION_FAILED', async () => {
    const bundled = bundledMigrations();
    const version = Math.max(...bundled.map((m) => m.version)) + 1;
    await expectAppErrorAsync(
      migrate(
        app.db,
        [
          ...bundled,
          {
            version,
            name: 'broken',
            sql: 'CREATE TABLE half_done (x INTEGER); INSERT INTO no_such_table VALUES (1);',
          },
        ],
        { clock: app.clock, backup: async () => {} },
      ),
      'MIGRATION_FAILED',
    );
    expect(await count(app, "FROM sqlite_master WHERE name = 'half_done'")).toBe(0);
    expect(await count(app, 'FROM schema_migrations WHERE version = $1', [version])).toBe(0);
  });
});

describe('TC-DP-07 soft delete and purge', () => {
  it('sets deleted_at, hides the row from queries, and purge removes it', async () => {
    const { event } = await app.s.calendar.createEvent({
      title: 'Gone soon',
      start: '2027-01-05T09:00',
      end: '2027-01-05T10:00',
    });
    await app.s.calendar.deleteEvent({ eventId: event.id, originalStart: event.start, scope: 'all' });

    const [row] = await app.db.select<{ deleted_at: string | null }>('SELECT deleted_at FROM events WHERE id = $1', [event.id]);
    expect(row.deleted_at).not.toBeNull();
    expect((await app.s.calendar.getInstances(C1_W1_RANGE)).some((i) => i.eventId === event.id)).toBe(false);

    const purged = await app.s.maintenance.purgeTombstones({ olderThanDays: 0 });
    expect(purged).toBeGreaterThanOrEqual(1);
    expect(await count(app, 'FROM events WHERE id = $1', [event.id])).toBe(0);
  });

  it('purge keeps tombstones younger than the cut-off', async () => {
    const { event } = await app.s.calendar.createEvent({ title: 'Recent', start: '2027-01-05T09:00', end: '2027-01-05T10:00' });
    await app.s.calendar.deleteEvent({ eventId: event.id, originalStart: event.start, scope: 'all' });
    await app.s.maintenance.purgeTombstones({ olderThanDays: 30 });
    expect(await count(app, 'FROM events WHERE id = $1', [event.id])).toBe(1);
  });
});

describe('TC-DP-08 every write is stamped and logged', () => {
  it('insert, update, delete: rev 1 -> 2 -> 3, updated_at and device_id stamped, change_log I, U, D', async () => {
    const read = async (id: string) =>
      (
        await app.db.select<{ rev: number; updated_at: string; device_id: string }>(
          'SELECT rev, updated_at, device_id FROM events WHERE id = $1',
          [id],
        )
      )[0];

    const { event } = await app.s.calendar.createEvent({ title: 'v1', start: '2027-01-05T09:00', end: '2027-01-05T10:00' });
    let row = await read(event.id);
    expect(row.rev).toBe(1);
    expect(row.device_id).toBe('device-A');
    expect(Date.parse(row.updated_at)).toBe(app.clock.now().getTime());
    expect(row.updated_at).toMatch(/Z$/);

    app.clock.advanceMinutes(5);
    await app.s.calendar.editEvent({ eventId: event.id, originalStart: event.start, scope: 'all', patch: { title: 'v2' } });
    row = await read(event.id);
    expect(row.rev).toBe(2);
    expect(Date.parse(row.updated_at)).toBe(app.clock.now().getTime());

    app.clock.advanceMinutes(5);
    await app.s.calendar.deleteEvent({ eventId: event.id, originalStart: event.start, scope: 'all' });
    row = await read(event.id);
    expect(row.rev).toBe(3);

    const log = await app.db.select<{ op: string; rev: number }>(
      "SELECT op, rev FROM change_log WHERE entity = 'events' AND entity_id = $1 ORDER BY seq",
      [event.id],
    );
    expect(log).toEqual([
      { op: 'I', rev: 1 },
      { op: 'U', rev: 2 },
      { op: 'D', rev: 3 },
    ]);
  });
});

describe('TC-DP-10 crash in the middle of a transaction', () => {
  it('reopens cleanly: integrity_check ok, partial transaction absent, earlier data intact', async () => {
    const fileApp = await createTestApp({ file: true });
    const path = fileApp.db.path;
    const settingsBefore = await count(fileApp, 'FROM settings');
    fileApp.close();

    const script = fileURLToPath(new URL('../support/killMidTransaction.mjs', import.meta.url));
    const child = spawn(process.execPath, [script, path], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise<void>((resolve, reject) => {
      child.stdout.on('data', (buf: Buffer) => {
        if (buf.toString().includes('ready')) resolve();
      });
      child.on('exit', (code) => reject(new Error(`child exited early (${code})`)));
    });
    child.kill('SIGKILL');
    await new Promise((r) => child.once('exit', r));

    const db = openNodeDb(path);
    try {
      const [check] = await db.select<{ integrity_check: string }>('PRAGMA integrity_check');
      expect(check.integrity_check).toBe('ok');
      const [{ n }] = await db.select<{ n: number }>("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'kill_test_%'");
      expect(n).toBe(0);
      const [{ total }] = await db.select<{ total: number }>('SELECT COUNT(*) AS total FROM settings');
      expect(total).toBe(settingsBefore);
    } finally {
      db.close();
    }
  }, 20_000);
});
