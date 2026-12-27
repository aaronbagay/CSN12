/** Step 1: src/data/migrate.ts. Cases: TC-DP-03, TC-DP-04. Uses its own tiny migrations, so no SQL files are needed. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundledMigrations, checksum, currentVersion, migrate, parseMigration, type Migration } from '../../../src/data/migrate';
import { expectAppErrorAsync } from '../../support/expectAppError';
import { FakeClock } from '../../support/fakeClock';
import { openNodeDb, type TestDb } from '../../support/nodeDb';

const one: Migration = {
  version: 1,
  name: 'one',
  sql: 'CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT, checksum TEXT); CREATE TABLE a (x);',
};
const two: Migration = { version: 2, name: 'two', sql: 'CREATE TABLE b (x);' };
const broken: Migration = { version: 3, name: 'broken', sql: 'CREATE TABLE half_done (x); INSERT INTO no_such_table VALUES (1);' };

const clock = new FakeClock('2027-01-03T09:00');
let db: TestDb;
beforeEach(() => {
  db = openNodeDb();
});
afterEach(() => db.close());
const hasTable = async (name: string) => (await db.select('SELECT 1 FROM sqlite_master WHERE name = $1', [name])).length === 1;

describe('parseMigration', () => {
  it('reads version and name from the path', () => {
    expect(parseMigration('./migrations/0012_add_things.sql', 'X')).toEqual({ version: 12, name: 'add_things', sql: 'X' });
  });
  it('throws for a badly named file', () => {
    expect(() => parseMigration('./migrations/oops.sql', 'X')).toThrow(/oops/);
  });
});

describe('checksum', () => {
  it('is the same for the same text, and different after an edit', () => {
    expect(checksum('CREATE TABLE a')).toBe(checksum('CREATE TABLE a'));
    expect(checksum('CREATE TABLE a')).not.toBe(checksum('CREATE TABLE b'));
    expect(checksum('x')).toMatch(/^[0-9a-f]+$/);
  });
  it('ignores Windows line endings', () => {
    expect(checksum('a\r\nb')).toBe(checksum('a\nb'));
  });
});

it('bundledMigrations returns the four files in order', () => {
  expect(bundledMigrations().map((m) => [m.version, m.name])).toEqual([
    [1, 'schema'],
    [2, 'triggers'],
    [3, 'search'],
    [4, 'seed'],
  ]);
});

it('currentVersion is 0 for a new database, then the highest applied version', async () => {
  expect(await currentVersion(db)).toBe(0);
  await migrate(db, [one, two], { clock });
  expect(await currentVersion(db)).toBe(2);
});

describe('migrate', () => {
  it('applies everything to a new database and records it', async () => {
    expect(await migrate(db, [one, two], { clock })).toEqual({ applied: [1, 2] });
    expect(await hasTable('b')).toBe(true);
    const rows = await db.select('SELECT version, name, applied_at, checksum FROM schema_migrations ORDER BY version');
    expect(rows[1]).toEqual({ version: 2, name: 'two', applied_at: clock.now().toISOString(), checksum: checksum(two.sql) });
  });

  it('TC-DP-03: applies only what is new, with one backup before the first change', async () => {
    await migrate(db, [one], { clock });
    const seen: boolean[] = [];
    const result = await migrate(db, [one, two, { version: 3, name: 'three', sql: 'CREATE TABLE c (x);' }], {
      clock,
      backup: async () => {
        seen.push(await hasTable('b'));
      },
    });
    expect(result).toEqual({ applied: [2, 3] });
    expect(seen).toEqual([false]);
  });

  it('takes no backup when there is nothing to do', async () => {
    await migrate(db, [one], { clock });
    let backups = 0;
    const backup = async () => {
      backups++;
    };
    expect(await migrate(db, [one], { clock, backup })).toEqual({ applied: [] });
    expect(backups).toBe(0);
  });

  it('changes nothing when the backup fails', async () => {
    await migrate(db, [one], { clock });
    const backup = async () => {
      throw new Error('disk full');
    };
    await expect(migrate(db, [one, two], { clock, backup })).rejects.toThrow('disk full');
    expect(await hasTable('b')).toBe(false);
  });

  it('TC-DP-04: undoes a failing migration completely, keeping the ones before it', async () => {
    await expectAppErrorAsync(migrate(db, [one, two, broken], { clock }), 'MIGRATION_FAILED');
    expect(await hasTable('half_done')).toBe(false);
    expect(await currentVersion(db)).toBe(2);
  });
});
