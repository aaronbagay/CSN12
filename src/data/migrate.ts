/**
 * STEP 1 - Migration runner.
 *
 * A migration is a numbered .sql file that changes the database's structure. This module works out
 * which ones a database hasn't had yet and applies them in order. The database remembers what it has
 * had in its own table, schema_migrations.
 *
 * Forward-only: there is no "undo" migration. If one fails, its changes are rolled back and we throw.
 * (Opening read-only and offering a restore is the app shell's job, in a later sprint.)
 *
 * Spec: DATA_MODEL §6, §3.18; TDD §5.3, §7; SRS FR-DP-03
 * Test: pnpm vitest run tests/integration/sprint2/01-migrate.test.ts
 */

import type { Clock } from '../domain/time/clock';
import type { Db } from './db';
import { AppError } from '../domain/errors';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export interface MigrateOptions {
  clock: Clock;
  /** The `?` means the caller may leave it out. Then there is simply nothing to call. */
  backup?: () => Promise<void>;
}

/**
 * All .sql files in ./migrations, as text. Written for you, because this is a Vite feature and not
 * ordinary JavaScript: Vite replaces import.meta.glob(...) with an object that looks like
 *   { './migrations/0001_schema.sql': '-- file contents...', './migrations/0002_triggers.sql': '...' }
 */
const files = import.meta.glob<string>('./migrations/*.sql', { query: '?raw', import: 'default', eager: true });

/**
 * Turn one file path and its contents into a Migration.
 *
 * Example: parseMigration('./migrations/0001_schema.sql', 'CREATE ...')
 *          returns { version: 1, name: 'schema', sql: 'CREATE ...' }
 *
 * Steps:
 *  1. Match the path against a regular expression with two groups: the 4 digits, and the name between
 *     the underscore and `.sql`. isValidLocalDate in localDateTime.ts uses regex.exec() the same way.
 *  2. exec() returns null when nothing matches. In that case throw new Error(...) naming the path.
 *  3. Group 1 is text ('0001'). Number('0001') gives 1.
 */
export function parseMigration(path: string, sql: string): Migration {
  const match = /^\.\/migrations\/(\d{4})_(.+)\.sql$/.exec(path);
    if (!match) throw new Error(`Invalid migration path: ${path}`);
    return { version: Number(match[1]), name: match[2], sql };
}

/**
 * Every migration that ships with the app, lowest version first.
 *
 * Steps:
 *  1. Object.entries(files) gives an array of [path, sql] pairs.
 *  2. Use .map() to turn each pair into a Migration with parseMigration.
 *  3. Use .sort() so versions go up. For numbers the compare function is (a, b) => a.version - b.version.
 */
export function bundledMigrations(): Migration[] {
  return Object.entries(files).map(([path, sql]) => parseMigration(path, sql)).sort((a, b) => a.version - b.version);
}

/**
 * A short fingerprint of a migration's text, so you can later tell whether an applied file was edited.
 * It detects accidents. It isn't security, so a simple hash is enough.
 *
 * Steps:
 *  1. Replace every '\r\n' with '\n'. Windows and Linux can check out the same file with different line
 *     endings, and they must give the same checksum. (The regular expression /\r\n/g matches them all.)
 *  2. Start with: let hash = 5381
 *  3. For each character: hash = (hash * 33 + text.charCodeAt(i)) >>> 0
 *     (`>>> 0` keeps the number a positive 32-bit integer.)
 *  4. Return it in base 16: hash.toString(16)
 */
export function checksum(sql: string): string {
  const text = sql.replace(/\r\n/g, '\n');
    let hash = 5381;
    for (let i = 0; i < text.length; i++) {
      hash = (hash * 33 + text.charCodeAt(i)) >>> 0;
    }
    return hash.toString(16);
}

/**
 * The highest version recorded in schema_migrations, or 0 for a brand-new database.
 *
 * Steps:
 *  1. A brand-new database doesn't even have the table, and selecting from it would throw. So ask first:
 *       SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'
 *     If that returns no rows, return 0.
 *  2. SELECT MAX(version) AS version FROM schema_migrations
 *  3. MAX of an empty table is NULL. Use `?? 0` to turn null into 0.
 *
 * JavaScript note: select() always returns an array. To take its first row:
 *   const [row] = await db.select<{ version: number | null }>('SELECT ...');
 */
export async function currentVersion(db: Db): Promise<number> {
    const [row] = await db.select<{ name: string | null }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'");
    if (!row) return 0;
    const [versionRow] = await db.select<{ version: number | null }>("SELECT MAX(version) AS version FROM schema_migrations");
    return versionRow.version ?? 0;
}

/**
 * Apply every migration newer than the database, and report which versions were applied.
 *
 * Steps:
 *  1. Get the current version. Keep only the migrations with a higher version (.filter).
 *  2. If none are left, return { applied: [] } straight away, WITHOUT taking a backup.
 *  3. Call the backup once, before the first change. `await opts.backup?.()` calls it only if it exists.
 *     Don't catch its errors: if the backup fails, we must not migrate.
 *  4. For each pending migration, one after another (use for...of with await, not .forEach):
 *     a. Inside db.transaction(async (tx) => { ... }), using `tx` and not `db`:
 *          - run the migration's SQL
 *          - insert its row into schema_migrations (version, name, applied_at, checksum), with
 *            placeholders $1..$4. applied_at is opts.clock.now().toISOString()
 *     b. Wrap that in try/catch. On failure throw
 *          new AppError('MIGRATION_FAILED', { version, name, reason: String(error) })
 *     c. Remember the version in an `applied` array.
 *  5. Run PRAGMA quick_check. It returns one row, { quick_check: 'ok' }, when the file is healthy.
 *     Anything else: throw MIGRATION_FAILED.
 *  6. Return { applied }.
 *
 * Why a transaction: a migration that fails halfway must leave nothing behind. When the callback
 * throws, db.transaction undoes everything it did and passes the error on to you.
 */
export async function migrate(
  db: Db,
  migrations: Migration[],
  opts: MigrateOptions,
): Promise<{ applied: number[] }> {
  const version = await currentVersion(db);
  const pending = migrations.filter((migration) => migration.version > version);
  if (pending.length === 0) return { applied: [] };

  await opts.backup?.();

  const applied: number[] = [];
  for (const migration of pending) {
    try {
      await db.transaction(async (tx) => {
        await tx.execute(migration.sql);
        await tx.execute(
          'INSERT INTO schema_migrations (version, name, applied_at, checksum) VALUES ($1, $2, $3, $4)',
          [migration.version, migration.name, opts.clock.now().toISOString(), checksum(migration.sql)],
        );
      });
    } catch (error) {
      console.error(error);
      throw new AppError('MIGRATION_FAILED', {
        version: migration.version,
        name: migration.name,
        reason: String(error),
      });
    }
    applied.push(migration.version);
  }

  try {
    const [check] = await db.select<{ quick_check: string }>('PRAGMA quick_check');
    if (check?.quick_check !== 'ok') {
      throw new Error(`PRAGMA quick_check returned ${String(check?.quick_check)}`);
    }
  } catch (error) {
    console.error(error);
    throw new AppError('MIGRATION_FAILED', { reason: String(error) });
  }

  return { applied };
}
