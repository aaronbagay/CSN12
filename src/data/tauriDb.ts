/**
 * STEP 10 - Db adapter for the real app, over tauri-plugin-sql.
 *
 * Only a skeleton in Sprint 2. The tests use tests/support/nodeDb.ts, and the app starts using this file
 * in Sprint 6. Opening the database (path, WAL) also comes then.
 *
 * WHY transaction() IS NOT YOURS TO WRITE YET. The obvious version is execute('BEGIN'), run the callback,
 * execute('COMMIT'). With this plugin that is unsafe. It keeps a pool of several connections, and each
 * execute() may use a different one, so your writes could happen outside the transaction. It would work
 * most of the time and then lose data. It needs a decision first, probably a small Rust command
 * (ARCHITECTURE AD-02 leaves room for that). Until then it must fail loudly.
 *
 * Spec: ARCHITECTURE AD-02, §6, §10; TDD §7 (DB locked/busy)
 * Test: pnpm vitest run tests/integration/sprint2/10-tauriDb.test.ts
 */

import type Database from '@tauri-apps/plugin-sql';
import type { Db } from './db';
// You will also need:  import { AppError } from '../domain/errors';
import { AppError } from '../domain/errors';

const MAX_ATTEMPTS = 3;

/** Finished helper: `await wait(100)` pauses for 100 ms. */
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run `action`. If SQLite says it is busy (something else is writing), wait and try again, up to 3 times.
 *
 * `action` is a function you pass in, so it can be called more than once:
 *   withBusyRetry(() => database.execute(sql, params))
 *
 * Steps:
 *  1. for (let attempt = 1; ; attempt++) with a try/catch inside
 *  2. try: return await action()       (the `await` matters: without it, catch never sees the error)
 *  3. catch: if String(error) doesn't contain 'database is locked', throw the error unchanged
 *  4. if attempt === MAX_ATTEMPTS, throw new AppError('DB_BUSY')
 *  5. otherwise await pause(attempt * 100), and the loop goes around again
 *
 * `pause` is a parameter only so that tests don't really have to wait.
 */
export async function withBusyRetry<T>(action: () => Promise<T>, pause = wait): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      if (!String(error).includes('database is locked')) throw error;
      if (attempt === MAX_ATTEMPTS) throw new AppError('DB_BUSY');
      await pause(attempt * 100);
    }
  }
}

/** `implements Db` makes TypeScript check that this class has everything the Db interface asks for. */
export class TauriDb implements Db {
  constructor(private readonly database: Pick<Database, 'execute' | 'select'>) {}

  /** Call this.database.execute(sql, params) through withBusyRetry. Return only { rowsAffected }. */
  async execute(sql: string, params: unknown[] = []): Promise<{ rowsAffected: number }> {
    return await withBusyRetry(async () => {
      const { rowsAffected } = await this.database.execute(sql, params);
      return { rowsAffected };
    });
  }

  /** The same for select. The plugin wants the type of the whole result: this.database.select<T[]>(...) */
  async select<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    return await withBusyRetry(() => this.database.select<T[]>(sql, params));
  }

  /** Finished on purpose: see the note at the top of this file. */
  async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    throw new Error(`TauriDb.transaction is not built yet (Sprint 6), so ${fn.name || 'this callback'} was not run`);
  }
}
