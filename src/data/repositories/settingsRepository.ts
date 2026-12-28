/**
 * STEP 5a - settings: simple key/value rows.
 *
 * This table has no rev or deleted_at, so it does NOT extend BaseRepository and uses this.ctx.db directly.
 * Values are always text here. Turning '85' into a number is SettingsService's job (Sprint 5).
 *
 * Spec: DATA_MODEL §3.1
 * Test: pnpm vitest run tests/integration/sprint2/05-simpleRepositories.test.ts
 */

import type { RepoContext } from './baseRepository';


export class SettingsRepository {
  constructor(private readonly ctx: Pick<RepoContext, 'db' | 'clock'>) {}

  /**
   * The value stored under this key, or null. SELECT value FROM settings WHERE key = $1
   */
  async get(key: string): Promise<string | null> {
    const row = await this.ctx.db.select<{ value: string }>('SELECT value FROM settings WHERE key = $1', [key]);
    return row.length === 0 ? null : row[0].value;
  }

  /**
   * All settings as one object, e.g. { week_start: '1', score_target: '85' }.
   * Select key and value, then loop over the rows and fill an object: result[row.key] = row.value
   */
  async getAll(): Promise<Record<string, string>> {
    const rows = await this.ctx.db.select<{ key: string; value: string }>('SELECT key, value FROM settings');
    const result: Record<string, string> = {};
    for (const row of rows) {
      result[row.key] = row.value;
    }
    return result;
  }

  /**
   * Create or replace a setting. One statement does both (it is called an "upsert"):
   *   INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)
   *   ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
   * `excluded` is the row you tried to insert. updated_at comes from this.ctx.clock, as in BaseRepository.write.
   */
  async set(key: string, value: string): Promise<void> {
    const now = this.ctx.clock.now().toISOString();
    await this.ctx.db.execute(
      `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, value, now]
    );
  }
}
