/**
 * Node SQLite adapter implementing the Db interface, running the real migrations from src/data/migrations.
 * Used by every integration test. Fresh in-memory or temp-file DB per test.
 * Spec: ARCHITECTURE §3 (Persistence); TEST_PLAN §2 (Integration); TC-NFR-07
 *
 * Uses Node's built-in `node:sqlite` (no native add-on to install). It is synchronous under the hood;
 * the async signatures only exist to match the Db interface used with tauri-plugin-sql.
 *
 * Placeholders: write `$1, $2, ...` (what tauri-plugin-sql expects for SQLite). node:sqlite can't bind
 * those positionally, so they are rewritten to SQLite's numbered form `?1, ?2, ...` here. `?` also works.
 *
 * Note: transactions are tracked with a depth counter, so don't run two transactions at the same time
 * (e.g. Promise.all of two service calls). Services should await one write after another anyway.
 */

import { DatabaseSync } from 'node:sqlite';
import type { Db } from '../../src/data/db';

export interface TestDb extends Db {
  /** ':memory:' or the file path. */
  readonly path: string;
  close(): void;
  /**
   * Fault injection: the next execute() whose SQL matches `pattern` throws instead of running.
   * Used by TC-DP-02 (failing reminder insert) and TC-DP-16 (failure midway through a merge).
   */
  failNextExecute(pattern: RegExp): void;
}

type SqlValue = null | number | bigint | string | Uint8Array;

function toSqlValue(v: unknown): SqlValue {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' || typeof v === 'bigint' || typeof v === 'string') return v;
  if (v instanceof Uint8Array) return v;
  // Objects/arrays are stored as JSON text (e.g. calendars.default_reminders).
  return JSON.stringify(v);
}

/** `$1` -> `?1` (outside quoted strings). */
function numberedPlaceholders(sql: string): string {
  return sql.replace(/('(?:[^']|'')*')|\$(\d+)/g, (m, quoted: string | undefined, n: string | undefined) =>
    quoted !== undefined ? m : `?${n}`,
  );
}

export function openNodeDb(path = ':memory:'): TestDb {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA foreign_keys = ON;');
  if (path !== ':memory:') raw.exec('PRAGMA journal_mode = WAL;');

  let depth = 0;
  let pendingFailure: RegExp | null = null;

  const db: TestDb = {
    path,

    async execute(sql, params = []) {
      if (pendingFailure && pendingFailure.test(sql)) {
        pendingFailure = null;
        throw new Error(`Injected failure for: ${sql.trim().slice(0, 60)}`);
      }
      if (params.length === 0) {
        // May contain several statements (migrations, trigger bodies).
        raw.exec(sql);
        const [row] = raw.prepare('SELECT changes() AS c').all() as Array<{ c: number }>;
        return { rowsAffected: Number(row.c) };
      }
      const result = raw.prepare(numberedPlaceholders(sql)).run(...params.map(toSqlValue));
      return { rowsAffected: Number(result.changes) };
    },

    async select<T>(sql: string, params: unknown[] = []) {
      const rows = raw.prepare(numberedPlaceholders(sql)).all(...params.map(toSqlValue));
      // node:sqlite returns null-prototype objects; copy them so toEqual() compares cleanly.
      return rows.map((r) => ({ ...r })) as T[];
    },

    async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
      const name = `sp_${depth}`;
      raw.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${name}`);
      depth += 1;
      try {
        const result = await fn(db);
        depth -= 1;
        raw.exec(depth === 0 ? 'COMMIT' : `RELEASE ${name}`);
        return result;
      } catch (err) {
        depth -= 1;
        raw.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${name}; RELEASE ${name}`);
        throw err;
      }
    },

    close() {
      raw.close();
    },

    failNextExecute(pattern) {
      pendingFailure = pattern;
    },
  };

  return db;
}
